import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { getBatchExpirationInfo, sortBatchesFefo } from '@/utils/stock-fefo'
import { type Permission, defineAbilityFor, hasPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

const batchResponseSchema = z.object({
  id: z.string().uuid(),
  variantId: z.string().uuid(),
  unitId: z.string().uuid(),
  unitName: z.string(),
  batchNumber: z.string().nullable(),
  manufacturedAt: z.date().nullable(),
  expirationDate: z.date().nullable(),
  unitCost: z.number(),
  initialQuantity: z.number().int(),
  currentQuantity: z.number().int(),
  notes: z.string().nullable(),
  expirationStatus: z.enum(['NO_EXPIRATION', 'EXPIRED', 'EXPIRING_SOON', 'OK']),
  daysUntilExpiration: z.number().int().nullable(),
  createdAt: z.date(),
})

export async function itemVariantsRoutes(app: FastifyInstance) {
  // List variants & FEFO-ordered lots for an item
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/items/:itemId/batches',
      {
        schema: {
          tags: ['items'],
          summary:
            'List item sub-items (variants) and their stock batches sorted by FEFO (1st Expiration, 2nd Batch)',
          security: [{ bearerAuth: [] }],
          params: z.object({
            itemId: z.string().uuid(),
          }),
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            includeEmpty: z.enum(['true', 'false']).default('false'),
          }),
          response: {
            200: z.object({
              item: z.object({
                id: z.string().uuid(),
                name: z.string(),
                unitOfMeasure: z.string(),
                minQuantity: z.number().int().nullable(),
                idealQuantity: z.number().int().nullable(),
                requiresExpiration: z.boolean(),
              }),
              variants: z.array(
                z.object({
                  id: z.string().uuid(),
                  brandName: z.string(),
                  sku: z.string().nullable(),
                  ean: z.string().nullable(),
                  ncm: z.string().nullable(),
                  active: z.boolean(),
                  totalStock: z.number().int(),
                  batches: z.array(batchResponseSchema),
                })
              ),
              totalStock: z.number().int(),
            }),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })

        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (ability.cannot('get', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para consultar itens e lotes.'
          )
        }

        const { itemId } = request.params
        let { unitId } = request.query
        const includeEmpty = request.query.includeEmpty === 'true'

        if (!hasPermission(requestingUser, 'scope:all_units')) {
          unitId = requestingUser.unitId ?? undefined
        }

        const item = await prisma.item.findUnique({
          where: { id: itemId },
          include: {
            variants: {
              where: { active: true },
              orderBy: { brandName: 'asc' },
              include: {
                batches: {
                  where: {
                    ...(unitId ? { unitId } : {}),
                    ...(includeEmpty ? {} : { currentQuantity: { gt: 0 } }),
                  },
                  include: {
                    unit: { select: { name: true } },
                  },
                },
              },
            },
          },
        })

        if (!item) {
          throw new ResourceNotFoundError('Item não encontrado.')
        }

        const now = new Date()
        let grandTotal = 0

        const variants = item.variants.map((variant) => {
          const sortedBatches = sortBatchesFefo(variant.batches).map((b) => {
            const expInfo = getBatchExpirationInfo(b.expirationDate, now, 30)
            return {
              id: b.id,
              variantId: b.variantId,
              unitId: b.unitId,
              unitName: b.unit.name,
              batchNumber: b.batchNumber,
              manufacturedAt: b.manufacturedAt,
              expirationDate: b.expirationDate,
              unitCost: b.unitCost,
              initialQuantity: b.initialQuantity,
              currentQuantity: b.currentQuantity,
              notes: b.notes,
              expirationStatus: expInfo.status,
              daysUntilExpiration: expInfo.daysUntilExpiration,
              createdAt: b.createdAt,
            }
          })

          const variantTotal = sortedBatches.reduce(
            (sum, b) => sum + b.currentQuantity,
            0
          )
          grandTotal += variantTotal

          return {
            id: variant.id,
            brandName: variant.brandName,
            sku: variant.sku,
            ean: variant.ean,
            ncm: variant.ncm,
            active: variant.active,
            totalStock: variantTotal,
            batches: sortedBatches,
          }
        })

        return reply.status(200).send({
          item: {
            id: item.id,
            name: item.name,
            unitOfMeasure: item.unitOfMeasure,
            minQuantity: item.minQuantity,
            idealQuantity: item.idealQuantity,
            requiresExpiration: item.requiresExpiration,
          },
          variants,
          totalStock: grandTotal,
        })
      }
    )

  // Barcode / EAN lookup for fast inline entry/exit
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock/lookup-barcode',
      {
        schema: {
          tags: ['items'],
          summary: 'Lookup item and variant by EAN/barcode or SKU',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            code: z.string().min(2),
          }),
          response: {
            200: z.object({
              match: z
                .object({
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  variantId: z.string().uuid(),
                  brandName: z.string(),
                  ean: z.string().nullable(),
                  sku: z.string().nullable(),
                })
                .nullable(),
            }),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (ability.cannot('get', 'Item')) {
          throw new UnauthorizedError()
        }

        const cleanCode = request.query.code.trim()
        const variant = await prisma.itemVariant.findFirst({
          where: {
            active: true,
            OR: [
              { ean: { equals: cleanCode, mode: 'insensitive' } },
              { sku: { equals: cleanCode, mode: 'insensitive' } },
            ],
          },
          include: {
            item: { select: { id: true, name: true } },
          },
        })

        if (!variant) {
          return reply.status(200).send({ match: null })
        }

        return reply.status(200).send({
          match: {
            itemId: variant.item.id,
            itemName: variant.item.name,
            variantId: variant.id,
            brandName: variant.brandName,
            ean: variant.ean,
            sku: variant.sku,
          },
        })
      }
    )

  // Create sub-item / brand variant under a parent item
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/items/:itemId/variants',
      {
        schema: {
          tags: ['items'],
          summary: 'Create a sub-item/brand variant under a parent item',
          security: [{ bearerAuth: [] }],
          params: z.object({
            itemId: z.string().uuid(),
          }),
          body: z.object({
            brandName: z
              .string()
              .min(1, 'Nome da marca/sub-item é obrigatório.'),
            sku: z.string().nullable().optional(),
            ean: z.string().nullable().optional(),
            ncm: z.string().nullable().optional(),
          }),
          response: {
            201: z.object({
              variant: z.object({
                id: z.string().uuid(),
                itemId: z.string().uuid(),
                brandName: z.string(),
                sku: z.string().nullable(),
                ean: z.string().nullable(),
                ncm: z.string().nullable(),
                active: z.boolean(),
              }),
            }),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (ability.cannot('update', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para cadastrar marcas/sub-itens.'
          )
        }

        const { itemId } = request.params
        const item = await prisma.item.findUnique({ where: { id: itemId } })
        if (!item) {
          throw new ResourceNotFoundError('Item pai não encontrado.')
        }

        const brandName = request.body.brandName.trim()
        const existing = await prisma.itemVariant.findFirst({
          where: {
            itemId,
            brandName: { equals: brandName, mode: 'insensitive' },
          },
        })

        if (existing) {
          if (!existing.active) {
            const reactivated = await prisma.itemVariant.update({
              where: { id: existing.id },
              data: {
                active: true,
                sku: request.body.sku?.trim() || existing.sku,
                ean: request.body.ean?.trim() || existing.ean,
                ncm: request.body.ncm?.trim() || existing.ncm,
              },
            })
            return reply.status(201).send({ variant: reactivated })
          }
          throw new BadRequestError(
            `A marca/sub-item "${brandName}" já existe neste produto.`
          )
        }

        const variant = await prisma.itemVariant.create({
          data: {
            itemId,
            brandName,
            sku: request.body.sku?.trim() || null,
            ean: request.body.ean?.trim() || null,
            ncm: request.body.ncm?.trim() || null,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'CREATE',
          resource: 'ITEM',
          resourceId: itemId,
          details: `Cadastrou sub-item/marca "${brandName}" no produto ${item.name}`,
        })

        return reply.status(201).send({ variant })
      }
    )

  // Update sub-item / brand variant
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .put(
      '/items/:itemId/variants/:variantId',
      {
        schema: {
          tags: ['items'],
          summary: 'Update a sub-item/brand variant',
          security: [{ bearerAuth: [] }],
          params: z.object({
            itemId: z.string().uuid(),
            variantId: z.string().uuid(),
          }),
          body: z.object({
            brandName: z.string().min(1).optional(),
            sku: z.string().nullable().optional(),
            ean: z.string().nullable().optional(),
            ncm: z.string().nullable().optional(),
            active: z.boolean().optional(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (ability.cannot('update', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para editar marcas/sub-itens.'
          )
        }

        const { itemId, variantId } = request.params
        const existing = await prisma.itemVariant.findFirst({
          where: { id: variantId, itemId },
          include: { item: { select: { name: true } } },
        })

        if (!existing) {
          throw new ResourceNotFoundError('Sub-item não encontrado.')
        }

        const nextBrand = request.body.brandName?.trim()
        if (
          nextBrand &&
          nextBrand.toLowerCase() !== existing.brandName.toLowerCase()
        ) {
          const duplicate = await prisma.itemVariant.findFirst({
            where: {
              itemId,
              id: { not: variantId },
              brandName: { equals: nextBrand, mode: 'insensitive' },
            },
          })
          if (duplicate) {
            throw new BadRequestError(
              `Já existe outra marca/sub-item "${nextBrand}" neste produto.`
            )
          }
        }

        await prisma.itemVariant.update({
          where: { id: variantId },
          data: {
            brandName: nextBrand ?? existing.brandName,
            sku:
              request.body.sku !== undefined
                ? request.body.sku?.trim() || null
                : existing.sku,
            ean:
              request.body.ean !== undefined
                ? request.body.ean?.trim() || null
                : existing.ean,
            ncm:
              request.body.ncm !== undefined
                ? request.body.ncm?.trim() || null
                : existing.ncm,
            active: request.body.active ?? existing.active,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'ITEM',
          resourceId: itemId,
          details: `Atualizou sub-item "${nextBrand ?? existing.brandName}" no produto ${existing.item.name}`,
        })

        return reply.status(204).send(null)
      }
    )

  // Deactivate/delete sub-item variant
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .delete(
      '/items/:itemId/variants/:variantId',
      {
        schema: {
          tags: ['items'],
          summary: 'Delete or deactivate a sub-item/brand variant',
          security: [{ bearerAuth: [] }],
          params: z.object({
            itemId: z.string().uuid(),
            variantId: z.string().uuid(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (ability.cannot('delete', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para remover marcas/sub-itens.'
          )
        }

        const { itemId, variantId } = request.params
        const existing = await prisma.itemVariant.findFirst({
          where: { id: variantId, itemId },
          include: {
            item: { select: { name: true } },
            batches: {
              where: { currentQuantity: { gt: 0 } },
              select: { id: true },
            },
            transactions: { take: 1, select: { id: true } },
          },
        })

        if (!existing) {
          throw new ResourceNotFoundError('Sub-item não encontrado.')
        }

        if (existing.batches.length > 0) {
          throw new BadRequestError(
            'Não é possível remover um sub-item que ainda possui lotes com saldo em estoque.'
          )
        }

        const activeCount = await prisma.itemVariant.count({
          where: { itemId, active: true },
        })
        if (activeCount <= 1) {
          throw new BadRequestError(
            'O produto precisa manter pelo menos 1 marca/sub-item ativo.'
          )
        }

        if (existing.transactions.length > 0) {
          await prisma.itemVariant.update({
            where: { id: variantId },
            data: { active: false },
          })
        } else {
          await prisma.itemVariant.delete({
            where: { id: variantId },
          })
        }

        await logAction({
          userId: currentUserId,
          action: 'DELETE',
          resource: 'ITEM',
          resourceId: itemId,
          details: `Removeu/desativou sub-item "${existing.brandName}" do produto ${existing.item.name}`,
        })

        return reply.status(204).send(null)
      }
    )

  // Parent Item Transaction & Adjustment History (Kardex / Ficha do Item)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/items/:itemId/history',
      {
        schema: {
          tags: ['items'],
          summary:
            'List full transaction and manual adjustment history for a parent item',
          security: [{ bearerAuth: [] }],
          params: z.object({
            itemId: z.string().uuid(),
          }),
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            includeAdjustments: z.enum(['true', 'false']).default('true'),
            nature: z
              .enum([
                'ALL',
                'ENTRY',
                'EXIT_INTERNAL',
                'EXIT_SALE',
                'TRANSFER',
                'DISCARD',
                'ADJUSTMENT',
              ])
              .default('ALL'),
          }),
          response: {
            200: z.object({
              summary: z.object({
                totalEntriesQty: z.number().int(),
                totalExitsQty: z.number().int(),
                totalDiscardQty: z.number().int(),
                totalValue: z.number(),
                eventsCount: z.number().int(),
              }),
              events: z.array(
                z.object({
                  id: z.string().uuid(),
                  source: z.enum(['TRANSACTION', 'ADJUSTMENT']),
                  movementId: z.string().uuid().nullable(),
                  code: z.string().nullable(),
                  date: z.date(),
                  nature: z.string(),
                  discardReason: z.string().nullable(),
                  brandName: z.string().nullable(),
                  batchNumber: z.string().nullable(),
                  unitName: z.string().nullable(),
                  sectorOrCounterparty: z.string().nullable(),
                  quantity: z.number().int().nullable(),
                  unitCost: z.number().nullable(),
                  unitValue: z.number().nullable(),
                  totalValue: z.number().nullable(),
                  operatorName: z.string().nullable(),
                  notes: z.string().nullable(),
                })
              ),
            }),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })
        if (ability.cannot('get', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para consultar o histórico deste item.'
          )
        }

        const { itemId } = request.params
        let { unitId } = request.query
        const { startDate, endDate, includeAdjustments, nature } = request.query

        if (
          !hasPermission(
            {
              role: requestingUser.role,
              permissions: requestingUser.permissions as Permission[],
            },
            'scope:all_units'
          )
        ) {
          unitId = requestingUser.unitId ?? undefined
        }

        const item = await prisma.item.findUnique({
          where: { id: itemId },
          select: { id: true },
        })
        if (!item) {
          throw new ResourceNotFoundError('Item não encontrado.')
        }

        const dateRange: { gte?: Date; lte?: Date } = {}
        if (startDate) {
          const s = new Date(startDate)
          if (!Number.isNaN(s.getTime())) {
            s.setUTCHours(0, 0, 0, 0)
            dateRange.gte = s
          }
        }
        if (endDate) {
          const e = new Date(endDate)
          if (!Number.isNaN(e.getTime())) {
            e.setUTCHours(23, 59, 59, 999)
            dateRange.lte = e
          }
        }
        const hasDateRange = Object.keys(dateRange).length > 0

        const wantTransactions = nature !== 'ADJUSTMENT'
        const wantAdjustments =
          includeAdjustments === 'true' &&
          (nature === 'ALL' || nature === 'ADJUSTMENT')

        const [txRows, adjRows] = await Promise.all([
          wantTransactions
            ? prisma.transaction.findMany({
                where: {
                  itemId,
                  ...(unitId ? { unitId } : {}),
                  ...(hasDateRange ? { date: dateRange } : {}),
                  ...(nature === 'ENTRY'
                    ? { type: 'ENTRY' }
                    : nature === 'EXIT_INTERNAL' ||
                        nature === 'EXIT_SALE' ||
                        nature === 'TRANSFER' ||
                        nature === 'DISCARD'
                      ? { movement: { operationKind: nature } }
                      : {}),
                },
                include: {
                  unit: { select: { name: true } },
                  sector: { select: { name: true } },
                  user: { select: { name: true } },
                  variant: { select: { brandName: true } },
                  stockBatch: {
                    select: { batchNumber: true, unitCost: true },
                  },
                  movement: {
                    select: {
                      id: true,
                      code: true,
                      operationKind: true,
                      discardReason: true,
                      notes: true,
                      requesterName: true,
                      partner: { select: { name: true } },
                      supplier: {
                        select: { tradeName: true, legalName: true },
                      },
                      destinationUnit: { select: { name: true } },
                      operatorUser: { select: { name: true } },
                      requesterUser: { select: { name: true } },
                      requesterThirdParty: { select: { name: true } },
                    },
                  },
                },
                orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
                take: 1000,
              })
            : Promise.resolve([]),
          wantAdjustments
            ? prisma.itemHistoryEvent.findMany({
                where: {
                  itemId,
                  ...(hasDateRange ? { createdAt: dateRange } : {}),
                },
                include: {
                  user: { select: { name: true } },
                },
                orderBy: { createdAt: 'desc' },
                take: 500,
              })
            : Promise.resolve([]),
        ])

        let totalEntriesQty = 0
        let totalExitsQty = 0
        let totalDiscardQty = 0
        let totalValue = 0

        const events: {
          id: string
          source: 'TRANSACTION' | 'ADJUSTMENT'
          movementId: string | null
          code: string | null
          date: Date
          nature: string
          discardReason: string | null
          brandName: string | null
          batchNumber: string | null
          unitName: string | null
          sectorOrCounterparty: string | null
          quantity: number | null
          unitCost: number | null
          unitValue: number | null
          totalValue: number | null
          operatorName: string | null
          notes: string | null
        }[] = []

        for (const tx of txRows) {
          const opKind =
            tx.movement?.operationKind ??
            (tx.type === 'ENTRY' ? 'ENTRY_MANUAL' : 'EXIT_INTERNAL')
          const unitCostVal =
            tx.unitCost ?? tx.stockBatch?.unitCost ?? tx.value ?? 0
          const lineTotal = Number((tx.value * tx.quantity).toFixed(2))

          if (tx.type === 'ENTRY') {
            totalEntriesQty += tx.quantity
          } else if (opKind === 'DISCARD') {
            totalDiscardQty += tx.quantity
          } else {
            totalExitsQty += tx.quantity
          }
          totalValue += lineTotal

          let counterparty = tx.sector?.name || null
          if (tx.movement?.partner?.name) {
            counterparty = `Conveniado: ${tx.movement.partner.name}`
          } else if (tx.movement?.supplier) {
            counterparty = `Fornecedor: ${tx.movement.supplier.tradeName || tx.movement.supplier.legalName}`
          } else if (tx.movement?.destinationUnit?.name) {
            counterparty = `Para: ${tx.movement.destinationUnit.name}`
          } else if (tx.movement?.requesterName) {
            counterparty = `${tx.sector?.name || 'Setor'} (${tx.movement.requesterName})`
          } else if (tx.movement?.requesterUser?.name) {
            counterparty = `${tx.sector?.name || 'Setor'} (${tx.movement.requesterUser.name})`
          } else if (tx.movement?.requesterThirdParty?.name) {
            counterparty = `${tx.sector?.name || 'Setor'} (${tx.movement.requesterThirdParty.name})`
          }

          events.push({
            id: tx.id,
            source: 'TRANSACTION',
            movementId: tx.movement?.id ?? null,
            code: tx.movement?.code ?? null,
            date: tx.date,
            nature: opKind,
            discardReason: tx.movement?.discardReason ?? null,
            brandName: tx.variant?.brandName ?? 'Padrão',
            batchNumber: tx.stockBatch?.batchNumber ?? null,
            unitName: tx.unit.name,
            sectorOrCounterparty: counterparty,
            quantity: tx.quantity,
            unitCost: unitCostVal,
            unitValue: tx.value,
            totalValue: lineTotal,
            operatorName:
              tx.movement?.operatorUser?.name ?? tx.user?.name ?? null,
            notes: tx.movement?.notes ?? null,
          })
        }

        for (const ev of adjRows) {
          events.push({
            id: ev.id,
            source: 'ADJUSTMENT',
            movementId: null,
            code: 'AJUSTE',
            date: ev.createdAt,
            nature: ev.eventType,
            discardReason: null,
            brandName: null,
            batchNumber: null,
            unitName: null,
            sectorOrCounterparty:
              ev.eventType === 'COST_ADJUSTMENT'
                ? 'Cadastro (Custo)'
                : ev.eventType === 'STOCK_ADJUSTMENT'
                  ? 'Cadastro (Estoque)'
                  : 'Cadastro (Status)',
            quantity:
              ev.eventType === 'STOCK_ADJUSTMENT'
                ? (ev.newQty ?? 0) - (ev.previousQty ?? 0)
                : null,
            unitCost:
              ev.eventType === 'COST_ADJUSTMENT' ? (ev.newValue ?? null) : null,
            unitValue:
              ev.eventType === 'COST_ADJUSTMENT' ? (ev.newValue ?? null) : null,
            totalValue: null,
            operatorName: ev.user?.name ?? null,
            notes: ev.notes ?? null,
          })
        }

        events.sort((a, b) => b.date.getTime() - a.date.getTime())

        return reply.status(200).send({
          summary: {
            totalEntriesQty,
            totalExitsQty,
            totalDiscardQty,
            totalValue: Number(totalValue.toFixed(2)),
            eventsCount: events.length,
          },
          events,
        })
      }
    )

  // Kit / Combo: Get composition
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/items/:itemId/kit',
      {
        schema: {
          tags: ['items'],
          summary: 'Get Kit / Combo component composition for an item',
          security: [{ bearerAuth: [] }],
          params: z.object({
            itemId: z.string().uuid(),
          }),
          response: {
            200: z.object({
              itemId: z.string().uuid(),
              isKit: z.boolean(),
              components: z.array(
                z.object({
                  id: z.string().uuid(),
                  componentItemId: z.string().uuid(),
                  componentItemName: z.string(),
                  unitOfMeasure: z.string(),
                  quantity: z.number().int(),
                  unitCost: z.number(),
                })
              ),
              estimatedKitCost: z.number(),
            }),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })
        if (ability.cannot('get', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para consultar kits.'
          )
        }

        const { itemId } = request.params
        const item = await prisma.item.findUnique({
          where: { id: itemId },
          include: {
            kitComponents: {
              include: {
                componentItem: {
                  select: {
                    id: true,
                    name: true,
                    unitOfMeasure: true,
                    value: true,
                  },
                },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
        })

        if (!item) {
          throw new ResourceNotFoundError('Item não encontrado.')
        }

        const components = item.kitComponents.map((kc) => ({
          id: kc.id,
          componentItemId: kc.componentItemId,
          componentItemName: kc.componentItem.name,
          unitOfMeasure: kc.componentItem.unitOfMeasure,
          quantity: kc.quantity,
          unitCost: kc.componentItem.value,
        }))

        const estimatedKitCost = Number(
          components
            .reduce((sum, c) => sum + c.unitCost * c.quantity, 0)
            .toFixed(2)
        )

        return reply.status(200).send({
          itemId: item.id,
          isKit: item.isKit,
          components,
          estimatedKitCost,
        })
      }
    )

  // Kit / Combo: Save composition
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .put(
      '/items/:itemId/kit',
      {
        schema: {
          tags: ['items'],
          summary: 'Update Kit / Combo flag and component list for an item',
          security: [{ bearerAuth: [] }],
          params: z.object({
            itemId: z.string().uuid(),
          }),
          body: z.object({
            isKit: z.boolean(),
            components: z
              .array(
                z.object({
                  componentItemId: z.string().uuid(),
                  quantity: z.number().int().min(1).max(10000),
                })
              )
              .default([]),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })
        if (ability.cannot('update', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para editar kits.'
          )
        }

        const { itemId } = request.params
        const { isKit, components } = request.body

        const parent = await prisma.item.findUnique({
          where: { id: itemId },
          select: { id: true, name: true },
        })
        if (!parent) {
          throw new ResourceNotFoundError('Item não encontrado.')
        }

        // Deduplicate by componentItemId
        const dedupMap = new Map<string, number>()
        for (const c of components) {
          if (c.componentItemId === itemId) {
            throw new BadRequestError(
              'Um kit não pode conter ele mesmo como componente.'
            )
          }
          dedupMap.set(c.componentItemId, c.quantity)
        }

        const componentIds = Array.from(dedupMap.keys())
        if (isKit && componentIds.length > 0) {
          const dbComponents = await prisma.item.findMany({
            where: { id: { in: componentIds } },
            select: { id: true, name: true, isKit: true },
          })
          if (dbComponents.length !== componentIds.length) {
            throw new BadRequestError(
              'Um ou mais itens componentes não foram encontrados.'
            )
          }
          const nestedKit = dbComponents.find((dc) => dc.isKit)
          if (nestedKit) {
            throw new BadRequestError(
              `O item "${nestedKit.name}" já é um Kit/Combo e não pode ser aninhado dentro de outro kit.`
            )
          }
        }

        await prisma.$transaction(async (tx) => {
          await tx.item.update({
            where: { id: itemId },
            data: { isKit },
          })

          await tx.itemKitComponent.deleteMany({
            where: { kitItemId: itemId },
          })

          if (isKit && componentIds.length > 0) {
            await tx.itemKitComponent.createMany({
              data: componentIds.map((cid) => ({
                kitItemId: itemId,
                componentItemId: cid,
                quantity: dedupMap.get(cid) ?? 1,
              })),
            })
          }
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'ITEM',
          resourceId: itemId,
          details: isKit
            ? `Configurou "${parent.name}" como Kit/Combo com ${componentIds.length} componente(s).`
            : `Removeu configuração de Kit/Combo de "${parent.name}".`,
        })

        return reply.status(204).send(null)
      }
    )
}
