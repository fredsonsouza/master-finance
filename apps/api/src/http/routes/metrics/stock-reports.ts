import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import { getBatchExpirationInfo, sortBatchesFefo } from '@/utils/stock-fefo'
import { type Permission, hasAnyPermission, hasPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { UnauthorizedError } from '../_errors/unauthorized-error'

function parseDateRange(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return undefined
  const range: { gte?: Date; lte?: Date } = {}
  if (startDate) {
    const s = new Date(startDate)
    if (!Number.isNaN(s.getTime())) {
      s.setUTCHours(0, 0, 0, 0)
      range.gte = s
    }
  }
  if (endDate) {
    const e = new Date(endDate)
    if (!Number.isNaN(e.getTime())) {
      e.setUTCHours(23, 59, 59, 999)
      range.lte = e
    }
  }
  return Object.keys(range).length > 0 ? range : undefined
}

async function resolveAuthorizedStockUser(
  getCurrentUserId: () => Promise<string>
) {
  const userId = await getCurrentUserId()
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new UnauthorizedError()

  const subject = {
    role: user.role,
    permissions: user.permissions as Permission[],
  }

  if (
    !hasAnyPermission(subject, [
      'transactions:manage',
      'items:manage',
      'reports:view',
    ])
  ) {
    throw new UnauthorizedError(
      'Você não tem permissão para acessar relatórios e conferências do estoque.'
    )
  }

  const hasAllUnits = hasPermission(subject, 'scope:all_units')
  return { user, hasAllUnits }
}

export async function stockReportsRoutes(app: FastifyInstance) {
  // 1. Lightweight Header / Dashboard Alerts Summary
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock/alerts/summary',
      {
        schema: {
          tags: ['metrics', 'items'],
          summary:
            'Get stock expiration (expired / <= 30d) and low-stock alert summary for header bell',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            warningDays: z.coerce.number().int().min(1).max(180).default(30),
          }),
          response: {
            200: z.object({
              expiredBatchesCount: z.number().int(),
              expiringSoonCount: z.number().int(),
              lowStockItemsCount: z.number().int(),
              pendingRequestsCount: z.number().int(),
              sefazReadyToImportCount: z.number().int(),
              expiringCertificatesCount: z.number().int(),
              totalAlertsCount: z.number().int(),
              unreadAlertsCount: z.number().int(),
              readAlertsCount: z.number().int(),
              unreadExpiredBatchesCount: z.number().int(),
              unreadExpiringSoonCount: z.number().int(),
              allAlertKeys: z.array(z.string()),
              pendingRequestsAlert: z.object({
                alertKey: z.string().nullable(),
                isRead: z.boolean(),
              }),
              sefazReadyToImportAlert: z.object({
                alertKey: z.string().nullable(),
                isRead: z.boolean(),
              }),
              expiringCertificatesAlert: z.object({
                alertKey: z.string().nullable(),
                isRead: z.boolean(),
              }),
              urgentBatches: z.array(
                z.object({
                  batchId: z.string().uuid(),
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  brandName: z.string(),
                  unitName: z.string(),
                  batchNumber: z.string().nullable(),
                  expirationDate: z.date().nullable(),
                  currentQuantity: z.number().int(),
                  unitOfMeasure: z.string(),
                  expirationStatus: z.enum(['EXPIRED', 'EXPIRING_SOON']),
                  daysUntilExpiration: z.number().int().nullable(),
                  alertKey: z.string(),
                  isRead: z.boolean(),
                })
              ),
              lowStockItems: z.array(
                z.object({
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  unitOfMeasure: z.string(),
                  currentStock: z.number().int(),
                  minQuantity: z.number().int(),
                  idealQuantity: z.number().int().nullable(),
                  alertKey: z.string(),
                  isRead: z.boolean(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user, hasAllUnits } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )

        let { unitId } = request.query
        const { warningDays } = request.query
        if (!hasAllUnits) {
          unitId = user.unitId ?? undefined
        }

        const now = new Date()
        const certWarnThreshold = new Date(
          now.getTime() + 30 * 24 * 60 * 60 * 1000
        )

        const [
          activeBatches,
          itemsWithMin,
          pendingRequestsCount,
          sefazReadyToImportCount,
          expiringCertificatesCount,
          readAlertRows,
        ] = await Promise.all([
          prisma.stockBatch.findMany({
            where: {
              currentQuantity: { gt: 0 },
              variant: { item: { active: true } },
              ...(unitId ? { unitId } : {}),
            },
            include: {
              unit: { select: { name: true } },
              variant: {
                include: {
                  item: {
                    select: {
                      id: true,
                      name: true,
                      unitOfMeasure: true,
                    },
                  },
                },
              },
            },
          }),
          prisma.item.findMany({
            where: {
              active: true,
              minQuantity: { not: null },
            },
            select: {
              id: true,
              name: true,
              unitOfMeasure: true,
              minQuantity: true,
              idealQuantity: true,
            },
          }),
          typeof (prisma as any).stockRequest?.count === 'function'
            ? prisma.stockRequest.count({
                where: {
                  status: 'PENDING',
                  ...(unitId ? { unitId } : {}),
                },
              })
            : Promise.resolve(0),
          typeof (prisma as any).sefazInboxDocument?.count === 'function'
            ? prisma.sefazInboxDocument.count({
                where: {
                  inboxStatus: 'READY_TO_IMPORT',
                },
              })
            : Promise.resolve(0),
          typeof (prisma as any).fiscalCertificate?.count === 'function'
            ? prisma.fiscalCertificate.count({
                where: {
                  active: true,
                  validUntil: { lte: certWarnThreshold },
                },
              })
            : Promise.resolve(0),
          typeof (prisma as any).stockAlertRead?.findMany === 'function'
            ? prisma.stockAlertRead.findMany({
                where: { userId: user.id },
                select: { alertKey: true },
              })
            : Promise.resolve([] as { alertKey: string }[]),
        ])

        const readKeys = new Set(readAlertRows.map((r) => r.alertKey))
        const allAlertKeys: string[] = []

        // Expiration alerts
        const sortedBatches = sortBatchesFefo(activeBatches)
        let expiredBatchesCount = 0
        let expiringSoonCount = 0
        let unreadExpiredBatchesCount = 0
        let unreadExpiringSoonCount = 0
        const urgentBatches: {
          batchId: string
          itemId: string
          itemName: string
          brandName: string
          unitName: string
          batchNumber: string | null
          expirationDate: Date | null
          currentQuantity: number
          unitOfMeasure: string
          expirationStatus: 'EXPIRED' | 'EXPIRING_SOON'
          daysUntilExpiration: number | null
          alertKey: string
          isRead: boolean
        }[] = []

        const stockByItem = new Map<string, number>()

        for (const b of sortedBatches) {
          const parentItemId = b.variant.item.id
          stockByItem.set(
            parentItemId,
            (stockByItem.get(parentItemId) || 0) + b.currentQuantity
          )

          const exp = getBatchExpirationInfo(b.expirationDate, now, warningDays)
          if (exp.status === 'EXPIRED' || exp.status === 'EXPIRING_SOON') {
            const alertKey = `batch:${b.id}:${exp.status}`
            const isRead = readKeys.has(alertKey)
            allAlertKeys.push(alertKey)

            if (exp.status === 'EXPIRED') {
              expiredBatchesCount++
              if (!isRead) unreadExpiredBatchesCount++
            } else {
              expiringSoonCount++
              if (!isRead) unreadExpiringSoonCount++
            }

            if (urgentBatches.length < 10) {
              urgentBatches.push({
                batchId: b.id,
                itemId: parentItemId,
                itemName: b.variant.item.name,
                brandName: b.variant.brandName,
                unitName: b.unit.name,
                batchNumber: b.batchNumber,
                expirationDate: b.expirationDate,
                currentQuantity: b.currentQuantity,
                unitOfMeasure: b.variant.item.unitOfMeasure,
                expirationStatus: exp.status,
                daysUntilExpiration: exp.daysUntilExpiration,
                alertKey,
                isRead,
              })
            }
          }
        }

        // Low-stock alerts
        let unreadLowStockCount = 0
        const lowStockAll = itemsWithMin
          .map((it) => {
            const currentStock = stockByItem.get(it.id) || 0
            const alertKey = `low:${it.id}:${currentStock}`
            const isRead = readKeys.has(alertKey)
            return {
              itemId: it.id,
              itemName: it.name,
              unitOfMeasure: it.unitOfMeasure,
              currentStock,
              minQuantity: it.minQuantity as number,
              idealQuantity: it.idealQuantity,
              alertKey,
              isRead,
            }
          })
          .filter((it) => it.currentStock < it.minQuantity)
          .sort(
            (a, b) =>
              a.currentStock - a.minQuantity - (b.currentStock - b.minQuantity)
          )

        for (const it of lowStockAll) {
          allAlertKeys.push(it.alertKey)
          if (!it.isRead) unreadLowStockCount++
        }

        // Summary pending/informational alerts
        const pendingRequestsKey =
          pendingRequestsCount > 0 ? `requests:${pendingRequestsCount}` : null
        const pendingRequestsIsRead = pendingRequestsKey
          ? readKeys.has(pendingRequestsKey)
          : false
        if (pendingRequestsKey) allAlertKeys.push(pendingRequestsKey)

        const sefazReadyKey =
          sefazReadyToImportCount > 0
            ? `sefaz:${sefazReadyToImportCount}`
            : null
        const sefazReadyIsRead = sefazReadyKey
          ? readKeys.has(sefazReadyKey)
          : false
        if (sefazReadyKey) allAlertKeys.push(sefazReadyKey)

        const expiringCertsKey =
          expiringCertificatesCount > 0
            ? `cert:${expiringCertificatesCount}`
            : null
        const expiringCertsIsRead = expiringCertsKey
          ? readKeys.has(expiringCertsKey)
          : false
        if (expiringCertsKey) allAlertKeys.push(expiringCertsKey)

        const totalAlertsCount =
          expiredBatchesCount +
          expiringSoonCount +
          lowStockAll.length +
          pendingRequestsCount +
          sefazReadyToImportCount +
          expiringCertificatesCount

        const unreadAlertsCount =
          unreadExpiredBatchesCount +
          unreadExpiringSoonCount +
          unreadLowStockCount +
          (pendingRequestsIsRead ? 0 : pendingRequestsCount) +
          (sefazReadyIsRead ? 0 : sefazReadyToImportCount) +
          (expiringCertsIsRead ? 0 : expiringCertificatesCount)

        return reply.status(200).send({
          expiredBatchesCount,
          expiringSoonCount,
          lowStockItemsCount: lowStockAll.length,
          pendingRequestsCount,
          sefazReadyToImportCount,
          expiringCertificatesCount,
          totalAlertsCount,
          unreadAlertsCount,
          readAlertsCount: Math.max(0, totalAlertsCount - unreadAlertsCount),
          unreadExpiredBatchesCount,
          unreadExpiringSoonCount,
          allAlertKeys,
          pendingRequestsAlert: {
            alertKey: pendingRequestsKey,
            isRead: pendingRequestsIsRead,
          },
          sefazReadyToImportAlert: {
            alertKey: sefazReadyKey,
            isRead: sefazReadyIsRead,
          },
          expiringCertificatesAlert: {
            alertKey: expiringCertsKey,
            isRead: expiringCertsIsRead,
          },
          urgentBatches,
          lowStockItems: lowStockAll.slice(0, 10),
        })
      }
    )

  // 1b. Mark stock alert notifications as read for current user
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock/alerts/read',
      {
        schema: {
          tags: ['metrics', 'items'],
          summary: 'Mark one or more stock alert notifications as read',
          security: [{ bearerAuth: [] }],
          body: z.object({
            keys: z.array(z.string().min(1).max(200)).min(1).max(500),
          }),
          response: {
            200: z.object({
              markedCount: z.number().int(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )
        const uniqueKeys = Array.from(new Set(request.body.keys))

        const result = await prisma.stockAlertRead.createMany({
          data: uniqueKeys.map((alertKey) => ({
            userId: user.id,
            alertKey,
          })),
          skipDuplicates: true,
        })

        return reply.status(200).send({
          markedCount: result.count,
        })
      }
    )

  // 1c. Unmark stock alert notifications (restore as unread) for current user
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock/alerts/unread',
      {
        schema: {
          tags: ['metrics', 'items'],
          summary: 'Mark one or more stock alert notifications as unread',
          security: [{ bearerAuth: [] }],
          body: z.object({
            keys: z
              .array(z.string().min(1).max(200))
              .min(1)
              .max(500)
              .optional(),
            all: z.boolean().optional(),
          }),
          response: {
            200: z.object({
              unmarkedCount: z.number().int(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )
        const { keys, all } = request.body

        if (all) {
          const result = await prisma.stockAlertRead.deleteMany({
            where: { userId: user.id },
          })
          return reply.status(200).send({ unmarkedCount: result.count })
        }

        if (!keys || keys.length === 0) {
          return reply.status(200).send({ unmarkedCount: 0 })
        }

        const uniqueKeys = Array.from(new Set(keys))
        const result = await prisma.stockAlertRead.deleteMany({
          where: {
            userId: user.id,
            alertKey: { in: uniqueKeys },
          },
        })

        return reply.status(200).send({ unmarkedCount: result.count })
      }
    )

  // 2. Expiration & Batch Audit (Conferência de Validades & Lotes)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock/audit/expirations',
      {
        schema: {
          tags: ['metrics', 'items'],
          summary:
            'Audit stock batches by expiration status (EXPIRED, <=30d, 31-60d, OK, NO_EXPIRATION)',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            categoryId: z.string().uuid().optional(),
            itemId: z.string().uuid().optional(),
            status: z
              .enum([
                'ALL',
                'EXPIRED',
                'EXPIRING_30',
                'EXPIRING_60',
                'OK',
                'NO_EXPIRATION',
              ])
              .default('ALL'),
            search: z.string().optional(),
            includeEmpty: z.enum(['true', 'false']).default('false'),
          }),
          response: {
            200: z.object({
              summary: z.object({
                expiredCount: z.number().int(),
                expiring30Count: z.number().int(),
                expiring60Count: z.number().int(),
                okCount: z.number().int(),
                noExpirationCount: z.number().int(),
                totalQuantity: z.number().int(),
                totalValue: z.number(),
                atRiskValue: z.number(),
              }),
              batches: z.array(
                z.object({
                  batchId: z.string().uuid(),
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  unitOfMeasure: z.string(),
                  categoryName: z.string().nullable(),
                  variantId: z.string().uuid(),
                  brandName: z.string(),
                  unitId: z.string().uuid(),
                  unitName: z.string(),
                  supplierName: z.string().nullable(),
                  batchNumber: z.string().nullable(),
                  manufacturedAt: z.date().nullable(),
                  expirationDate: z.date().nullable(),
                  currentQuantity: z.number().int(),
                  unitCost: z.number(),
                  totalValue: z.number(),
                  expirationBucket: z.enum([
                    'EXPIRED',
                    'EXPIRING_30',
                    'EXPIRING_60',
                    'OK',
                    'NO_EXPIRATION',
                  ]),
                  daysUntilExpiration: z.number().int().nullable(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user, hasAllUnits } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )

        let { unitId } = request.query
        const { categoryId, itemId, status, search, includeEmpty } =
          request.query

        if (!hasAllUnits) {
          unitId = user.unitId ?? undefined
        }

        const term = search?.trim()

        const rawBatches = await prisma.stockBatch.findMany({
          where: {
            ...(includeEmpty === 'true' ? {} : { currentQuantity: { gt: 0 } }),
            ...(unitId ? { unitId } : {}),
            variant: {
              active: true,
              ...(itemId ? { itemId } : {}),
              item: {
                ...(categoryId ? { categoryId } : {}),
              },
            },
            ...(term
              ? {
                  OR: [
                    { batchNumber: { contains: term, mode: 'insensitive' } },
                    {
                      variant: {
                        brandName: { contains: term, mode: 'insensitive' },
                      },
                    },
                    {
                      variant: {
                        item: { name: { contains: term, mode: 'insensitive' } },
                      },
                    },
                  ],
                }
              : {}),
          },
          include: {
            unit: { select: { id: true, name: true } },
            supplier: { select: { legalName: true, tradeName: true } },
            variant: {
              include: {
                item: {
                  include: {
                    category: { select: { name: true } },
                  },
                },
              },
            },
          },
        })

        const now = new Date()
        const sorted = sortBatchesFefo(rawBatches)

        let expiredCount = 0
        let expiring30Count = 0
        let expiring60Count = 0
        let okCount = 0
        let noExpirationCount = 0
        let totalQuantity = 0
        let totalValue = 0
        let atRiskValue = 0

        const mapped = sorted.map((b) => {
          const exp = getBatchExpirationInfo(b.expirationDate, now, 30)
          let bucket:
            | 'EXPIRED'
            | 'EXPIRING_30'
            | 'EXPIRING_60'
            | 'OK'
            | 'NO_EXPIRATION' = 'NO_EXPIRATION'

          if (exp.status === 'EXPIRED') {
            bucket = 'EXPIRED'
            expiredCount++
          } else if (exp.status === 'EXPIRING_SOON') {
            bucket = 'EXPIRING_30'
            expiring30Count++
          } else if (
            exp.daysUntilExpiration !== null &&
            exp.daysUntilExpiration <= 60
          ) {
            bucket = 'EXPIRING_60'
            expiring60Count++
          } else if (exp.status === 'OK') {
            bucket = 'OK'
            okCount++
          } else {
            bucket = 'NO_EXPIRATION'
            noExpirationCount++
          }

          const lineVal = Number((b.unitCost * b.currentQuantity).toFixed(2))
          totalQuantity += b.currentQuantity
          totalValue += lineVal
          if (bucket === 'EXPIRED' || bucket === 'EXPIRING_30') {
            atRiskValue += lineVal
          }

          return {
            batchId: b.id,
            itemId: b.variant.item.id,
            itemName: b.variant.item.name,
            unitOfMeasure: b.variant.item.unitOfMeasure,
            categoryName: b.variant.item.category?.name ?? null,
            variantId: b.variant.id,
            brandName: b.variant.brandName,
            unitId: b.unit.id,
            unitName: b.unit.name,
            supplierName:
              b.supplier?.tradeName || b.supplier?.legalName || null,
            batchNumber: b.batchNumber,
            manufacturedAt: b.manufacturedAt,
            expirationDate: b.expirationDate,
            currentQuantity: b.currentQuantity,
            unitCost: b.unitCost,
            totalValue: lineVal,
            expirationBucket: bucket,
            daysUntilExpiration: exp.daysUntilExpiration,
          }
        })

        const filtered =
          status === 'ALL'
            ? mapped
            : mapped.filter((m) => m.expirationBucket === status)

        return reply.status(200).send({
          summary: {
            expiredCount,
            expiring30Count,
            expiring60Count,
            okCount,
            noExpirationCount,
            totalQuantity,
            totalValue: Number(totalValue.toFixed(2)),
            atRiskValue: Number(atRiskValue.toFixed(2)),
          },
          batches: filtered,
        })
      }
    )

  // 3. Stock Levels Audit (Estoque Mínimo & Ideal)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock/audit/levels',
      {
        schema: {
          tags: ['metrics', 'items'],
          summary:
            'Audit item stock levels against minQuantity and idealQuantity',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            categoryId: z.string().uuid().optional(),
            levelStatus: z
              .enum(['ALL', 'BELOW_MIN', 'BELOW_IDEAL', 'OK', 'UNCONFIGURED'])
              .default('ALL'),
            includeInactive: z.enum(['true', 'false']).default('false'),
            search: z.string().optional(),
          }),
          response: {
            200: z.object({
              summary: z.object({
                belowMinCount: z.number().int(),
                belowIdealCount: z.number().int(),
                okCount: z.number().int(),
                unconfiguredCount: z.number().int(),
              }),
              items: z.array(
                z.object({
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  unitOfMeasure: z.string(),
                  categoryName: z.string().nullable(),
                  currentStock: z.number().int(),
                  minQuantity: z.number().int().nullable(),
                  idealQuantity: z.number().int().nullable(),
                  suggestedOrderQty: z.number().int(),
                  levelStatus: z.enum([
                    'BELOW_MIN',
                    'BELOW_IDEAL',
                    'OK',
                    'UNCONFIGURED',
                  ]),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user, hasAllUnits } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )

        let { unitId } = request.query
        const { categoryId, levelStatus, includeInactive, search } =
          request.query
        if (!hasAllUnits) {
          unitId = user.unitId ?? undefined
        }

        const term = search?.trim()

        const items = await prisma.item.findMany({
          where: {
            ...(includeInactive === 'true' ? {} : { active: true }),
            ...(categoryId ? { categoryId } : {}),
            ...(term ? { name: { contains: term, mode: 'insensitive' } } : {}),
          },
          include: {
            category: { select: { name: true } },
            variants: {
              where: { active: true },
              include: {
                batches: {
                  where: {
                    currentQuantity: { gt: 0 },
                    ...(unitId ? { unitId } : {}),
                  },
                  select: { currentQuantity: true },
                },
              },
            },
          },
          orderBy: { name: 'asc' },
        })

        let belowMinCount = 0
        let belowIdealCount = 0
        let okCount = 0
        let unconfiguredCount = 0

        const evaluated = items.map((it) => {
          const currentStock = it.variants.reduce(
            (sum, v) =>
              sum + v.batches.reduce((s, b) => s + b.currentQuantity, 0),
            0
          )

          let status: 'BELOW_MIN' | 'BELOW_IDEAL' | 'OK' | 'UNCONFIGURED' =
            'UNCONFIGURED'
          if (it.minQuantity === null && it.idealQuantity === null) {
            status = 'UNCONFIGURED'
            unconfiguredCount++
          } else if (it.minQuantity !== null && currentStock < it.minQuantity) {
            status = 'BELOW_MIN'
            belowMinCount++
          } else if (
            it.idealQuantity !== null &&
            currentStock < it.idealQuantity
          ) {
            status = 'BELOW_IDEAL'
            belowIdealCount++
          } else {
            status = 'OK'
            okCount++
          }

          const target = it.idealQuantity ?? it.minQuantity ?? 0
          const suggestedOrderQty =
            status === 'BELOW_MIN' || status === 'BELOW_IDEAL'
              ? Math.max(0, target - currentStock)
              : 0

          return {
            itemId: it.id,
            itemName: it.name,
            unitOfMeasure: it.unitOfMeasure,
            categoryName: it.category?.name ?? null,
            currentStock,
            minQuantity: it.minQuantity,
            idealQuantity: it.idealQuantity,
            suggestedOrderQty,
            levelStatus: status,
          }
        })

        const priorityOrder = {
          BELOW_MIN: 0,
          BELOW_IDEAL: 1,
          OK: 2,
          UNCONFIGURED: 3,
        }

        const filtered = (
          levelStatus === 'ALL'
            ? evaluated
            : evaluated.filter((e) => e.levelStatus === levelStatus)
        ).sort(
          (a, b) =>
            priorityOrder[a.levelStatus] - priorityOrder[b.levelStatus] ||
            a.itemName.localeCompare(b.itemName)
        )

        return reply.status(200).send({
          summary: {
            belowMinCount,
            belowIdealCount,
            okCount,
            unconfiguredCount,
          },
          items: filtered,
        })
      }
    )

  // 4. Complete Stock Usage Report (Relatório de Uso Completo)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock/reports/usage',
      {
        schema: {
          tags: ['metrics', 'reports'],
          summary:
            'Detailed stock usage report with date range, real exit sector, category, item and operation kind filters',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            unitId: z.string().uuid().optional(),
            sectorId: z.string().uuid().optional(),
            categoryId: z.string().uuid().optional(),
            itemId: z.string().uuid().optional(),
            partnerId: z.string().uuid().optional(),
            operationKind: z
              .enum([
                'ALL',
                'EXIT_INTERNAL',
                'EXIT_SALE',
                'TRANSFER',
                'DISCARD',
              ])
              .default('ALL'),
            includeInactive: z.enum(['true', 'false']).default('false'),
            search: z.string().optional(),
          }),
          response: {
            200: z.object({
              summary: z.object({
                totalLines: z.number().int(),
                totalQuantity: z.number().int(),
                totalCost: z.number(),
                totalValue: z.number(),
              }),
              discardSummary: z.object({
                totalLines: z.number().int(),
                totalQuantity: z.number().int(),
                totalCost: z.number(),
                byReason: z.array(
                  z.object({
                    reason: z.string(),
                    quantity: z.number().int(),
                    totalCost: z.number(),
                  })
                ),
              }),
              bySector: z.array(
                z.object({
                  name: z.string(),
                  quantity: z.number().int(),
                  totalValue: z.number(),
                })
              ),
              byCategory: z.array(
                z.object({
                  name: z.string(),
                  quantity: z.number().int(),
                  totalValue: z.number(),
                })
              ),
              lines: z.array(
                z.object({
                  id: z.string().uuid(),
                  date: z.date(),
                  movementCode: z.string().nullable(),
                  operationKind: z.string(),
                  discardReason: z.string().nullable(),
                  unitName: z.string(),
                  destinationUnitName: z.string().nullable(),
                  sectorName: z.string(),
                  partnerName: z.string().nullable(),
                  requesterName: z.string().nullable(),
                  itemName: z.string(),
                  unitOfMeasure: z.string(),
                  categoryName: z.string().nullable(),
                  brandName: z.string(),
                  batchNumber: z.string().nullable(),
                  expirationDate: z.date().nullable(),
                  quantity: z.number().int(),
                  unitCost: z.number(),
                  markupPercent: z.number().nullable(),
                  unitValue: z.number(),
                  totalCost: z.number(),
                  totalValue: z.number(),
                  expiredOverrideConfirmed: z.boolean(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user, hasAllUnits } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )

        let { unitId } = request.query
        const {
          startDate,
          endDate,
          sectorId,
          categoryId,
          itemId,
          partnerId,
          operationKind,
          includeInactive,
          search,
        } = request.query

        if (!hasAllUnits) {
          unitId = user.unitId ?? undefined
        }

        const dateRange = parseDateRange(startDate, endDate)
        const term = search?.trim()
        const showInactive = includeInactive === 'true'

        const transactions = await prisma.transaction.findMany({
          where: {
            type: 'EXIT',
            ...(dateRange ? { date: dateRange } : {}),
            ...(unitId ? { unitId } : {}),
            ...(sectorId ? { sectorId } : {}),
            ...(itemId ? { itemId } : {}),
            ...(categoryId || !showInactive
              ? {
                  item: {
                    ...(categoryId ? { categoryId } : {}),
                    ...(showInactive ? {} : { active: true }),
                  },
                }
              : {}),
            ...(operationKind !== 'ALL' && operationKind !== 'DISCARD'
              ? { movement: { operationKind } }
              : {}),
            ...(partnerId ? { movement: { partnerId } } : {}),
            ...(term
              ? {
                  OR: [
                    { item: { name: { contains: term, mode: 'insensitive' } } },
                    {
                      variant: {
                        brandName: { contains: term, mode: 'insensitive' },
                      },
                    },
                    {
                      stockBatch: {
                        batchNumber: { contains: term, mode: 'insensitive' },
                      },
                    },
                    {
                      movement: {
                        code: { contains: term, mode: 'insensitive' },
                      },
                    },
                    {
                      movement: {
                        requesterName: { contains: term, mode: 'insensitive' },
                      },
                    },
                  ],
                }
              : {}),
          },
          include: {
            unit: { select: { name: true } },
            sector: { select: { name: true } },
            item: {
              include: { category: { select: { name: true } } },
            },
            variant: { select: { brandName: true } },
            stockBatch: {
              select: {
                batchNumber: true,
                expirationDate: true,
                unitCost: true,
              },
            },
            movement: {
              include: {
                destinationUnit: { select: { name: true } },
                partner: { select: { name: true } },
                requesterUser: { select: { name: true } },
                requesterThirdParty: { select: { name: true } },
              },
            },
          },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          take: 2000,
        })

        let totalQuantity = 0
        let totalCost = 0
        let totalValue = 0

        let discardLinesCount = 0
        let discardQuantity = 0
        let discardCost = 0
        const discardByReasonAgg = new Map<
          string,
          { reason: string; quantity: number; totalCost: number }
        >()

        const sectorAgg = new Map<
          string,
          { name: string; quantity: number; totalValue: number }
        >()
        const catAgg = new Map<
          string,
          { name: string; quantity: number; totalValue: number }
        >()

        const lines: {
          id: string
          date: Date
          movementCode: string | null
          operationKind: string
          discardReason: string | null
          unitName: string
          destinationUnitName: string | null
          sectorName: string
          partnerName: string | null
          requesterName: string | null
          itemName: string
          unitOfMeasure: string
          categoryName: string | null
          brandName: string
          batchNumber: string | null
          expirationDate: Date | null
          quantity: number
          unitCost: number
          markupPercent: number | null
          unitValue: number
          totalCost: number
          totalValue: number
          expiredOverrideConfirmed: boolean
        }[] = []

        for (const tx of transactions) {
          const opKind = tx.movement?.operationKind ?? 'EXIT_INTERNAL'
          const isDiscardTx = opKind === 'DISCARD'
          const sectorName = tx.sector?.name || 'Sem Setor'
          const categoryName = tx.item.category?.name || null
          const baseUnitCost =
            tx.unitCost ?? tx.stockBatch?.unitCost ?? tx.value
          const lineCost = Number((baseUnitCost * tx.quantity).toFixed(2))
          const lineValue = Number((tx.value * tx.quantity).toFixed(2))

          if (isDiscardTx) {
            discardLinesCount++
            discardQuantity += tx.quantity
            discardCost += lineCost
            const reasonKey = tx.movement?.discardReason ?? 'OTHER'
            const rEntry = discardByReasonAgg.get(reasonKey) || {
              reason: reasonKey,
              quantity: 0,
              totalCost: 0,
            }
            rEntry.quantity += tx.quantity
            rEntry.totalCost = Number((rEntry.totalCost + lineCost).toFixed(2))
            discardByReasonAgg.set(reasonKey, rEntry)

            if (operationKind !== 'DISCARD') {
              continue
            }
          }

          if (!isDiscardTx && operationKind === 'DISCARD') {
            continue
          }

          totalQuantity += tx.quantity
          totalCost += lineCost
          totalValue += lineValue

          const sEntry = sectorAgg.get(sectorName) || {
            name: sectorName,
            quantity: 0,
            totalValue: 0,
          }
          sEntry.quantity += tx.quantity
          sEntry.totalValue = Number((sEntry.totalValue + lineValue).toFixed(2))
          sectorAgg.set(sectorName, sEntry)

          const catKey = categoryName || 'Sem Categoria'
          const cEntry = catAgg.get(catKey) || {
            name: catKey,
            quantity: 0,
            totalValue: 0,
          }
          cEntry.quantity += tx.quantity
          cEntry.totalValue = Number((cEntry.totalValue + lineValue).toFixed(2))
          catAgg.set(catKey, cEntry)

          lines.push({
            id: tx.id,
            date: tx.date,
            movementCode: tx.movement?.code ?? null,
            operationKind: opKind,
            discardReason: tx.movement?.discardReason ?? null,
            unitName: tx.unit.name,
            destinationUnitName: tx.movement?.destinationUnit?.name ?? null,
            sectorName,
            partnerName: tx.movement?.partner?.name ?? null,
            requesterName:
              tx.movement?.requesterName ||
              tx.movement?.requesterUser?.name ||
              tx.movement?.requesterThirdParty?.name ||
              null,
            itemName: tx.item.name,
            unitOfMeasure: tx.item.unitOfMeasure,
            categoryName,
            brandName: tx.variant?.brandName || 'Padrão',
            batchNumber: tx.stockBatch?.batchNumber ?? null,
            expirationDate: tx.stockBatch?.expirationDate ?? null,
            quantity: tx.quantity,
            unitCost: baseUnitCost,
            markupPercent: tx.markupPercent ?? null,
            unitValue: tx.value,
            totalCost: lineCost,
            totalValue: lineValue,
            expiredOverrideConfirmed: tx.expiredOverrideConfirmed,
          })
        }

        return reply.status(200).send({
          summary: {
            totalLines: lines.length,
            totalQuantity,
            totalCost: Number(totalCost.toFixed(2)),
            totalValue: Number(totalValue.toFixed(2)),
          },
          discardSummary: {
            totalLines: discardLinesCount,
            totalQuantity: discardQuantity,
            totalCost: Number(discardCost.toFixed(2)),
            byReason: Array.from(discardByReasonAgg.values()).sort(
              (a, b) => b.totalCost - a.totalCost
            ),
          },
          bySector: Array.from(sectorAgg.values()).sort(
            (a, b) => b.totalValue - a.totalValue
          ),
          byCategory: Array.from(catAgg.values()).sort(
            (a, b) => b.totalValue - a.totalValue
          ),
          lines,
        })
      }
    )

  // 5. Partner Financial Statement (Extrato de Repasses a Conveniados)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock/reports/partner-statement',
      {
        schema: {
          tags: ['metrics', 'reports'],
          summary:
            'Financial billing statement of stock sales/transfers to partners by date range',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            partnerId: z.string().uuid().optional(),
            unitId: z.string().uuid().optional(),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
          }),
          response: {
            200: z.object({
              summary: z.object({
                movementsCount: z.number().int(),
                linesCount: z.number().int(),
                totalQuantity: z.number().int(),
                totalCost: z.number(),
                totalCharged: z.number(),
                totalMargin: z.number(),
              }),
              byPartner: z.array(
                z.object({
                  partnerId: z.string().uuid(),
                  partnerName: z.string(),
                  partnerDocument: z.string().nullable(),
                  movementsCount: z.number().int(),
                  totalQuantity: z.number().int(),
                  totalCost: z.number(),
                  totalCharged: z.number(),
                  totalMargin: z.number(),
                })
              ),
              lines: z.array(
                z.object({
                  id: z.string().uuid(),
                  date: z.date(),
                  movementCode: z.string(),
                  partnerId: z.string().uuid(),
                  partnerName: z.string(),
                  unitName: z.string(),
                  requesterName: z.string().nullable(),
                  itemName: z.string(),
                  unitOfMeasure: z.string(),
                  brandName: z.string(),
                  batchNumber: z.string().nullable(),
                  expirationDate: z.date().nullable(),
                  quantity: z.number().int(),
                  unitCost: z.number(),
                  markupPercent: z.number(),
                  saleUnitPrice: z.number(),
                  totalCost: z.number(),
                  totalCharged: z.number(),
                  marginValue: z.number(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user, hasAllUnits } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )

        let { unitId } = request.query
        const { partnerId, startDate, endDate } = request.query

        if (!hasAllUnits) {
          unitId = user.unitId ?? undefined
        }

        const dateRange = parseDateRange(startDate, endDate)

        const movements = await prisma.stockMovement.findMany({
          where: {
            operationKind: 'EXIT_SALE',
            partnerId: partnerId ? partnerId : { not: null },
            ...(unitId ? { unitId } : {}),
            ...(dateRange ? { date: dateRange } : {}),
          },
          include: {
            unit: { select: { name: true } },
            partner: {
              select: {
                id: true,
                name: true,
                document: true,
                defaultMarkupPercent: true,
              },
            },
            requesterUser: { select: { name: true } },
            requesterThirdParty: { select: { name: true } },
            transactions: {
              orderBy: { createdAt: 'asc' },
              include: {
                item: { select: { name: true, unitOfMeasure: true } },
                variant: { select: { brandName: true } },
                stockBatch: {
                  select: {
                    batchNumber: true,
                    expirationDate: true,
                    unitCost: true,
                  },
                },
              },
            },
          },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        })

        let totalQuantity = 0
        let totalCost = 0
        let totalCharged = 0

        const partnerMap = new Map<
          string,
          {
            partnerId: string
            partnerName: string
            partnerDocument: string | null
            movementsCount: number
            totalQuantity: number
            totalCost: number
            totalCharged: number
            totalMargin: number
          }
        >()

        const lines: {
          id: string
          date: Date
          movementCode: string
          partnerId: string
          partnerName: string
          unitName: string
          requesterName: string | null
          itemName: string
          unitOfMeasure: string
          brandName: string
          batchNumber: string | null
          expirationDate: Date | null
          quantity: number
          unitCost: number
          markupPercent: number
          saleUnitPrice: number
          totalCost: number
          totalCharged: number
          marginValue: number
        }[] = []

        for (const mov of movements) {
          if (!mov.partner) continue

          const pAgg = partnerMap.get(mov.partner.id) || {
            partnerId: mov.partner.id,
            partnerName: mov.partner.name,
            partnerDocument: mov.partner.document,
            movementsCount: 0,
            totalQuantity: 0,
            totalCost: 0,
            totalCharged: 0,
            totalMargin: 0,
          }
          pAgg.movementsCount++

          const requesterName =
            mov.requesterName ||
            mov.requesterUser?.name ||
            mov.requesterThirdParty?.name ||
            null

          for (const tx of mov.transactions) {
            const unitCostVal =
              tx.unitCost ?? tx.stockBatch?.unitCost ?? tx.value
            const salePriceVal = tx.saleUnitPrice ?? tx.value
            const markupVal =
              tx.markupPercent ?? mov.partner.defaultMarkupPercent ?? 0

            const lineCost = Number((unitCostVal * tx.quantity).toFixed(2))
            const lineCharged = Number((salePriceVal * tx.quantity).toFixed(2))
            const lineMargin = Number((lineCharged - lineCost).toFixed(2))

            totalQuantity += tx.quantity
            totalCost += lineCost
            totalCharged += lineCharged

            pAgg.totalQuantity += tx.quantity
            pAgg.totalCost = Number((pAgg.totalCost + lineCost).toFixed(2))
            pAgg.totalCharged = Number(
              (pAgg.totalCharged + lineCharged).toFixed(2)
            )
            pAgg.totalMargin = Number(
              (pAgg.totalCharged - pAgg.totalCost).toFixed(2)
            )

            lines.push({
              id: tx.id,
              date: mov.date,
              movementCode: mov.code,
              partnerId: mov.partner.id,
              partnerName: mov.partner.name,
              unitName: mov.unit.name,
              requesterName,
              itemName: tx.item.name,
              unitOfMeasure: tx.item.unitOfMeasure,
              brandName: tx.variant?.brandName || 'Padrão',
              batchNumber: tx.stockBatch?.batchNumber ?? null,
              expirationDate: tx.stockBatch?.expirationDate ?? null,
              quantity: tx.quantity,
              unitCost: unitCostVal,
              markupPercent: markupVal,
              saleUnitPrice: salePriceVal,
              totalCost: lineCost,
              totalCharged: lineCharged,
              marginValue: lineMargin,
            })
          }

          partnerMap.set(mov.partner.id, pAgg)
        }

        const finalCost = Number(totalCost.toFixed(2))
        const finalCharged = Number(totalCharged.toFixed(2))

        return reply.status(200).send({
          summary: {
            movementsCount: movements.length,
            linesCount: lines.length,
            totalQuantity,
            totalCost: finalCost,
            totalCharged: finalCharged,
            totalMargin: Number((finalCharged - finalCost).toFixed(2)),
          },
          byPartner: Array.from(partnerMap.values()).sort(
            (a, b) => b.totalCharged - a.totalCharged
          ),
          lines,
        })
      }
    )

  // 6. Purchase Suggestions / Budget List (Sugestão de Compra & Orçamento)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock/reports/purchase-suggestions',
      {
        schema: {
          tags: ['metrics', 'reports'],
          summary:
            'Calculate purchase suggestions based on real demand (excluding discards) with free date range or 30/60/90d presets',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            periodDays: z.coerce.number().int().min(1).max(365).default(30),
            unitId: z.string().uuid().optional(),
            categoryId: z.string().uuid().optional(),
            search: z.string().optional(),
            includeInactive: z.enum(['true', 'false']).default('false'),
            onlySuggested: z.enum(['true', 'false']).default('false'),
          }),
          response: {
            200: z.object({
              period: z.object({
                startDate: z.date(),
                endDate: z.date(),
                days: z.number().int(),
              }),
              summary: z.object({
                totalItems: z.number().int(),
                suggestedItemsCount: z.number().int(),
                totalSuggestedQuantity: z.number().int(),
                estimatedTotalCost: z.number(),
                totalDiscardedInPeriod: z.number().int(),
              }),
              items: z.array(
                z.object({
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  active: z.boolean(),
                  unitOfMeasure: z.string(),
                  categoryName: z.string().nullable(),
                  currentStock: z.number().int(),
                  minQuantity: z.number().int().nullable(),
                  idealQuantity: z.number().int().nullable(),
                  demandQuantity: z.number().int(),
                  avgDailyDemand: z.number(),
                  discardedQuantity: z.number().int(),
                  discardedCost: z.number(),
                  suggestedQuantity: z.number().int(),
                  lastUnitCost: z.number(),
                  estimatedTotalCost: z.number(),
                  lastSupplierName: z.string().nullable(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const { user, hasAllUnits } = await resolveAuthorizedStockUser(
          request.getCurrentUserId
        )

        let { unitId } = request.query
        const {
          startDate,
          endDate,
          periodDays,
          categoryId,
          search,
          includeInactive,
          onlySuggested,
        } = request.query

        if (!hasAllUnits) {
          unitId = user.unitId ?? undefined
        }

        const now = new Date()
        let rangeStart = new Date(now.getTime() - periodDays * 86_400_000)
        rangeStart.setUTCHours(0, 0, 0, 0)
        let rangeEnd = new Date(now)
        rangeEnd.setUTCHours(23, 59, 59, 999)

        if (startDate) {
          const s = new Date(startDate)
          if (!Number.isNaN(s.getTime())) {
            s.setUTCHours(0, 0, 0, 0)
            rangeStart = s
          }
        }
        if (endDate) {
          const e = new Date(endDate)
          if (!Number.isNaN(e.getTime())) {
            e.setUTCHours(23, 59, 59, 999)
            rangeEnd = e
          }
        }
        if (rangeEnd < rangeStart) {
          const tmp = rangeStart
          rangeStart = rangeEnd
          rangeEnd = tmp
        }

        const computedDays = Math.max(
          1,
          Math.round((rangeEnd.getTime() - rangeStart.getTime()) / 86_400_000) +
            1
        )
        const term = search?.trim()
        const showInactive = includeInactive === 'true'

        const [items, exitTransactions] = await Promise.all([
          prisma.item.findMany({
            where: {
              ...(showInactive ? {} : { active: true }),
              ...(categoryId ? { categoryId } : {}),
              ...(term
                ? { name: { contains: term, mode: 'insensitive' } }
                : {}),
            },
            include: {
              category: { select: { name: true } },
              variants: {
                where: { active: true },
                include: {
                  batches: {
                    where: {
                      ...(unitId ? { unitId } : {}),
                    },
                    include: {
                      supplier: {
                        select: { tradeName: true, legalName: true },
                      },
                    },
                    orderBy: { createdAt: 'desc' },
                  },
                },
              },
            },
            orderBy: { name: 'asc' },
          }),
          prisma.transaction.findMany({
            where: {
              type: 'EXIT',
              date: { gte: rangeStart, lte: rangeEnd },
              ...(unitId ? { unitId } : {}),
              ...(categoryId || !showInactive
                ? {
                    item: {
                      ...(categoryId ? { categoryId } : {}),
                      ...(showInactive ? {} : { active: true }),
                    },
                  }
                : {}),
            },
            select: {
              itemId: true,
              quantity: true,
              unitCost: true,
              value: true,
              movement: {
                select: { operationKind: true },
              },
              stockBatch: {
                select: { unitCost: true },
              },
            },
          }),
        ])

        const demandMap = new Map<string, number>()
        const discardQtyMap = new Map<string, number>()
        const discardCostMap = new Map<string, number>()

        for (const tx of exitTransactions) {
          const opKind = tx.movement?.operationKind ?? 'EXIT_INTERNAL'
          if (opKind === 'DISCARD') {
            discardQtyMap.set(
              tx.itemId,
              (discardQtyMap.get(tx.itemId) || 0) + tx.quantity
            )
            const cost = tx.unitCost ?? tx.stockBatch?.unitCost ?? tx.value ?? 0
            discardCostMap.set(
              tx.itemId,
              (discardCostMap.get(tx.itemId) || 0) + cost * tx.quantity
            )
          } else if (opKind === 'EXIT_INTERNAL' || opKind === 'EXIT_SALE') {
            demandMap.set(
              tx.itemId,
              (demandMap.get(tx.itemId) || 0) + tx.quantity
            )
          }
        }

        let suggestedItemsCount = 0
        let totalSuggestedQuantity = 0
        let estimatedTotalCost = 0
        let totalDiscardedInPeriod = 0

        const resultItems = items
          .map((it) => {
            const allBatches = it.variants
              .flatMap((v) => v.batches)
              .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

            const currentStock = allBatches.reduce(
              (sum, b) => sum + (b.currentQuantity > 0 ? b.currentQuantity : 0),
              0
            )
            const latestPricedBatch = allBatches.find((b) => b.unitCost > 0)
            const lastUnitCost =
              latestPricedBatch?.unitCost ?? (it.value > 0 ? it.value : 0)
            const lastSupplier =
              allBatches.find((b) => b.supplier)?.supplier ?? null

            const demandQuantity = demandMap.get(it.id) || 0
            const discardedQuantity = discardQtyMap.get(it.id) || 0
            const discardedCost = Number(
              (discardCostMap.get(it.id) || 0).toFixed(2)
            )
            const avgDailyDemand = Number(
              (demandQuantity / computedDays).toFixed(2)
            )

            const targetStock = Math.max(
              demandQuantity,
              it.idealQuantity ?? it.minQuantity ?? 0
            )
            const suggestedQuantity = Math.max(0, targetStock - currentStock)
            const itemEstimatedCost = Number(
              (suggestedQuantity * lastUnitCost).toFixed(2)
            )

            totalDiscardedInPeriod += discardedQuantity
            if (suggestedQuantity > 0) {
              suggestedItemsCount++
              totalSuggestedQuantity += suggestedQuantity
              estimatedTotalCost += itemEstimatedCost
            }

            return {
              itemId: it.id,
              itemName: it.name,
              active: it.active !== false,
              unitOfMeasure: it.unitOfMeasure,
              categoryName: it.category?.name ?? null,
              currentStock,
              minQuantity: it.minQuantity,
              idealQuantity: it.idealQuantity,
              demandQuantity,
              avgDailyDemand,
              discardedQuantity,
              discardedCost,
              suggestedQuantity,
              lastUnitCost: Number(lastUnitCost.toFixed(4)),
              estimatedTotalCost: itemEstimatedCost,
              lastSupplierName:
                lastSupplier?.tradeName || lastSupplier?.legalName || null,
            }
          })
          .filter((row) =>
            onlySuggested === 'true' ? row.suggestedQuantity > 0 : true
          )
          .sort((a, b) => {
            if (b.suggestedQuantity !== a.suggestedQuantity) {
              return b.suggestedQuantity - a.suggestedQuantity
            }
            return a.itemName.localeCompare(b.itemName, 'pt-BR')
          })

        return reply.status(200).send({
          period: {
            startDate: rangeStart,
            endDate: rangeEnd,
            days: computedDays,
          },
          summary: {
            totalItems: resultItems.length,
            suggestedItemsCount,
            totalSuggestedQuantity,
            estimatedTotalCost: Number(estimatedTotalCost.toFixed(2)),
            totalDiscardedInPeriod,
          },
          items: resultItems,
        })
      }
    )
}
