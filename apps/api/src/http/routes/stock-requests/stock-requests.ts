import { randomUUID } from 'node:crypto'
import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import {
  formatMovementCode,
  getBatchExpirationInfo,
  sortBatchesFefo,
} from '@/utils/stock-fefo'
import { type Permission, defineAbilityFor, hasPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

const stockRequestResponseSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  status: z.enum(['PENDING', 'DELIVERED', 'RECEIVED', 'REJECTED', 'CANCELLED']),
  unit: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }),
  sector: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }),
  requesterUser: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }),
  reviewedByUser: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
    })
    .nullable(),
  reviewedAt: z.date().nullable(),
  receivedByUser: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
    })
    .nullable(),
  receivedAt: z.date().nullable(),
  movement: z
    .object({
      id: z.string().uuid(),
      code: z.string(),
      receiptStatus: z.enum(['PENDING', 'CONFIRMED']),
    })
    .nullable(),
  notes: z.string().nullable(),
  reviewNotes: z.string().nullable(),
  items: z.array(
    z.object({
      id: z.string().uuid(),
      itemId: z.string().uuid(),
      itemName: z.string(),
      unitOfMeasure: z.string(),
      hasImage: z.boolean().optional().default(false),
      imageUpdatedAt: z.date().nullable().optional(),
      preferredVariantId: z.string().uuid().nullable(),
      preferredBrandName: z.string().nullable(),
      requestedQuantity: z.number().int(),
      approvedQuantity: z.number().int().nullable(),
      notes: z.string().nullable(),
    })
  ),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export async function stockRequestsRoutes(app: FastifyInstance) {
  // Lightweight catalog endpoint accessible to any authenticated employee (hides costs/financials)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock-requests/catalog',
      {
        schema: {
          tags: ['stock-requests'],
          summary:
            'Lightweight catalog of requestable items, sectors and allowed units for employees',
          security: [{ bearerAuth: [] }],
          response: {
            200: z.object({
              items: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
                  unitOfMeasure: z.string(),
                  categoryName: z.string().nullable(),
                  hasImage: z.boolean().optional().default(false),
                  imageUpdatedAt: z.date().nullable().optional(),
                })
              ),
              sectors: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
                  unitIds: z.array(z.string().uuid()),
                })
              ),
              units: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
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
          include: { unit: { select: { id: true, name: true } } },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const hasAllUnits = hasPermission(
          {
            role: requestingUser.role,
            permissions: requestingUser.permissions as Permission[],
          },
          'scope:all_units'
        )

        const [rawItems, sectors, units] = await Promise.all([
          prisma.item.findMany({
            select: {
              id: true,
              name: true,
              unitOfMeasure: true,
              category: { select: { name: true } },
              image: { select: { updatedAt: true } },
            },
            orderBy: { name: 'asc' },
          }),
          prisma.sector.findMany({
            select: {
              id: true,
              name: true,
              unitSectors: { select: { unitId: true } },
            },
            orderBy: { name: 'asc' },
          }),
          hasAllUnits
            ? prisma.unit.findMany({
                select: { id: true, name: true },
                orderBy: { name: 'asc' },
              })
            : Promise.resolve(requestingUser.unit ? [requestingUser.unit] : []),
        ])

        return reply.status(200).send({
          items: rawItems.map((it) => ({
            id: it.id,
            name: it.name,
            unitOfMeasure: it.unitOfMeasure,
            categoryName: it.category?.name ?? null,
            hasImage: Boolean(it.image),
            imageUpdatedAt: it.image?.updatedAt ?? null,
          })),
          sectors: sectors.map((s) => ({
            id: s.id,
            name: s.name,
            unitIds: Array.isArray((s as any).unitSectors)
              ? (s as any).unitSectors.map(
                  (us: { unitId: string }) => us.unitId
                )
              : [],
          })),
          units,
        })
      }
    )

  // List stock requests (own for employees, unit/all for stock managers)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock-requests',
      {
        schema: {
          tags: ['stock-requests'],
          summary:
            'List material requests (own requests for employees; all/unit requests for stock managers)',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            status: z
              .enum([
                'PENDING',
                'DELIVERED',
                'RECEIVED',
                'REJECTED',
                'CANCELLED',
              ])
              .optional(),
            unitId: z.string().uuid().optional(),
            sectorId: z.string().uuid().optional(),
            search: z.string().optional(),
            scope: z.enum(['mine', 'all']).optional(),
            page: z.coerce.number().int().min(1).default(1),
            perPage: z.coerce.number().int().min(1).max(100).default(20),
          }),
          response: {
            200: z.object({
              summary: z.object({
                pendingCount: z.number().int(),
                deliveredCount: z.number().int(),
                receivedCount: z.number().int(),
                rejectedCount: z.number().int(),
              }),
              requests: z.array(stockRequestResponseSchema),
              pagination: z.object({
                page: z.number(),
                perPage: z.number(),
                totalCount: z.number(),
                totalPages: z.number(),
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

        const subject = {
          role: requestingUser.role,
          permissions: requestingUser.permissions as Permission[],
        }
        const canManageStock = hasPermission(subject, 'transactions:manage')
        const hasAllUnits = hasPermission(subject, 'scope:all_units')

        let { unitId } = request.query
        const { status, sectorId, search, scope, page, perPage } = request.query

        const baseWhere: any = {}

        if (!canManageStock || scope === 'mine') {
          baseWhere.requesterUserId = currentUserId
        } else if (!hasAllUnits) {
          if (!requestingUser.unitId) {
            return reply.status(200).send({
              summary: {
                pendingCount: 0,
                deliveredCount: 0,
                receivedCount: 0,
                rejectedCount: 0,
              },
              requests: [],
              pagination: { page, perPage, totalCount: 0, totalPages: 1 },
            })
          }
          unitId = requestingUser.unitId
        }

        if (unitId) baseWhere.unitId = unitId
        if (sectorId) baseWhere.sectorId = sectorId

        const term = search?.trim()
        const filteredWhere: any = {
          ...baseWhere,
          ...(status ? { status } : {}),
          ...(term
            ? {
                OR: [
                  { code: { contains: term, mode: 'insensitive' } },
                  { notes: { contains: term, mode: 'insensitive' } },
                  {
                    requesterUser: {
                      name: { contains: term, mode: 'insensitive' },
                    },
                  },
                  { sector: { name: { contains: term, mode: 'insensitive' } } },
                  {
                    items: {
                      some: {
                        item: {
                          name: { contains: term, mode: 'insensitive' },
                        },
                      },
                    },
                  },
                ],
              }
            : {}),
        }

        const [
          pendingCount,
          deliveredCount,
          receivedCount,
          rejectedCount,
          totalCount,
          rawRequests,
        ] = await Promise.all([
          prisma.stockRequest.count({
            where: { ...baseWhere, status: 'PENDING' },
          }),
          prisma.stockRequest.count({
            where: { ...baseWhere, status: 'DELIVERED' },
          }),
          prisma.stockRequest.count({
            where: { ...baseWhere, status: 'RECEIVED' },
          }),
          prisma.stockRequest.count({
            where: { ...baseWhere, status: { in: ['REJECTED', 'CANCELLED'] } },
          }),
          prisma.stockRequest.count({ where: filteredWhere }),
          prisma.stockRequest.findMany({
            where: filteredWhere,
            skip: (page - 1) * perPage,
            take: perPage,
            orderBy: { createdAt: 'desc' },
            include: {
              unit: { select: { id: true, name: true } },
              sector: { select: { id: true, name: true } },
              requesterUser: { select: { id: true, name: true } },
              reviewedByUser: { select: { id: true, name: true } },
              receivedByUser: { select: { id: true, name: true } },
              movement: {
                select: { id: true, code: true, receiptStatus: true },
              },
              items: {
                orderBy: { createdAt: 'asc' },
                include: {
                  item: {
                    select: {
                      id: true,
                      name: true,
                      unitOfMeasure: true,
                      image: { select: { updatedAt: true } },
                    },
                  },
                  preferredVariant: {
                    select: { id: true, brandName: true },
                  },
                },
              },
            },
          }),
        ])

        return reply.status(200).send({
          summary: {
            pendingCount,
            deliveredCount,
            receivedCount,
            rejectedCount,
          },
          requests: rawRequests.map((r) => ({
            id: r.id,
            code: r.code,
            status: r.status,
            unit: r.unit,
            sector: r.sector,
            requesterUser: r.requesterUser,
            reviewedByUser: r.reviewedByUser,
            reviewedAt: r.reviewedAt,
            receivedByUser: r.receivedByUser,
            receivedAt: r.receivedAt,
            movement: r.movement,
            notes: r.notes,
            reviewNotes: r.reviewNotes,
            items: r.items.map((it) => ({
              id: it.id,
              itemId: it.itemId,
              itemName: it.item.name,
              unitOfMeasure: it.item.unitOfMeasure,
              hasImage: Boolean(it.item.image),
              imageUpdatedAt: it.item.image?.updatedAt ?? null,
              preferredVariantId: it.preferredVariantId,
              preferredBrandName: it.preferredVariant?.brandName ?? null,
              requestedQuantity: it.requestedQuantity,
              approvedQuantity: it.approvedQuantity,
              notes: it.notes,
            })),
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          })),
          pagination: {
            page,
            perPage,
            totalCount,
            totalPages: Math.ceil(totalCount / perPage) || 1,
          },
        })
      }
    )

  // Create a new paperless material request (any authenticated employee)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock-requests',
      {
        schema: {
          tags: ['stock-requests'],
          summary: 'Create a paperless material request for a sector/unit',
          security: [{ bearerAuth: [] }],
          body: z.object({
            unitId: z.string().uuid().optional(),
            sectorId: z.string().uuid(),
            notes: z.string().nullable().optional(),
            items: z
              .array(
                z.object({
                  itemId: z.string().uuid(),
                  preferredVariantId: z.string().uuid().nullable().optional(),
                  requestedQuantity: z.number().int().positive(),
                  notes: z.string().nullable().optional(),
                })
              )
              .min(1, 'Adicione pelo menos um item à solicitação.'),
          }),
          response: {
            201: z.object({
              requestId: z.string().uuid(),
              code: z.string(),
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

        const hasAllUnits = hasPermission(
          {
            role: requestingUser.role,
            permissions: requestingUser.permissions as Permission[],
          },
          'scope:all_units'
        )

        const targetUnitId = hasAllUnits
          ? request.body.unitId || requestingUser.unitId
          : requestingUser.unitId

        if (!targetUnitId) {
          throw new BadRequestError(
            'Seu usuário não possui uma unidade vinculada para solicitar materiais.'
          )
        }

        const [unit, sector] = await Promise.all([
          prisma.unit.findUnique({ where: { id: targetUnitId } }),
          prisma.sector.findUnique({ where: { id: request.body.sectorId } }),
        ])
        if (!unit) throw new BadRequestError('Unidade não encontrada.')
        if (!sector) throw new BadRequestError('Setor não encontrado.')

        const year = new Date().getUTCFullYear()

        const created = await prisma.$transaction(async (tx) => {
          const latest = await tx.stockRequest.findFirst({
            where: { code: { startsWith: `REQ-${year}-` } },
            orderBy: { code: 'desc' },
            select: { code: true },
          })

          let nextSeq = 1
          if (latest?.code) {
            const parsedSeq = Number.parseInt(
              latest.code.split('-')[2] ?? '0',
              10
            )
            if (!Number.isNaN(parsedSeq)) nextSeq = parsedSeq + 1
          }
          const code = formatMovementCode('REQ', year, nextSeq)

          const itemIds = Array.from(
            new Set(request.body.items.map((i) => i.itemId))
          )
          const existingItems = await tx.item.findMany({
            where: { id: { in: itemIds } },
            select: { id: true, name: true },
          })
          if (existingItems.length !== itemIds.length) {
            throw new BadRequestError(
              'Um ou mais itens solicitados não foram encontrados no catálogo.'
            )
          }

          const stockRequest = await tx.stockRequest.create({
            data: {
              code,
              status: 'PENDING',
              unitId: targetUnitId,
              sectorId: sector.id,
              requesterUserId: currentUserId,
              notes: request.body.notes?.trim() || null,
              items: {
                create: request.body.items.map((i) => ({
                  itemId: i.itemId,
                  preferredVariantId: i.preferredVariantId || null,
                  requestedQuantity: i.requestedQuantity,
                  notes: i.notes?.trim() || null,
                })),
              },
            },
          })

          await logAction({
            userId: currentUserId,
            action: 'CREATE',
            resource: 'STOCK_REQUEST',
            resourceId: stockRequest.id,
            details: `Criou solicitação de materiais ${code} (${request.body.items.length} itens) para ${unit.name} / ${sector.name}`,
            tx,
          })

          return { requestId: stockRequest.id, code }
        })

        return reply.status(201).send(created)
      }
    )

  // Stock manager evaluates, adjusts approved quantities, and fulfills -> auto-generates grouped SAI StockMovement via FEFO
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock-requests/:id/fulfill',
      {
        schema: {
          tags: ['stock-requests'],
          summary:
            'Approve/adjust and fulfill a pending stock request, automatically generating a grouped SAI StockMovement via FEFO',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            reviewNotes: z.string().nullable().optional(),
            items: z
              .array(
                z.object({
                  requestItemId: z.string().uuid(),
                  approvedQuantity: z.number().int().min(0),
                  variantId: z.string().uuid().nullable().optional(),
                  stockBatchId: z.string().uuid().nullable().optional(),
                  expiredOverrideConfirmed: z
                    .boolean()
                    .optional()
                    .default(false),
                  expiredOverrideReason: z.string().nullable().optional(),
                })
              )
              .min(1),
          }),
          response: {
            200: z.object({
              requestId: z.string().uuid(),
              requestCode: z.string(),
              movementId: z.string().uuid(),
              movementCode: z.string(),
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

        const stockReq = await prisma.stockRequest.findUnique({
          where: { id: request.params.id },
          include: {
            unit: { select: { id: true, name: true } },
            sector: { select: { id: true, name: true } },
            requesterUser: { select: { id: true, name: true } },
            items: {
              include: {
                item: {
                  include: {
                    variants: {
                      where: { active: true },
                      orderBy: { createdAt: 'asc' },
                    },
                  },
                },
              },
            },
          },
        })

        if (!stockReq) {
          throw new ResourceNotFoundError('Solicitação não encontrada.')
        }

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (
          ability.cannot('create', {
            __typename: 'Transaction',
            unitId: stockReq.unitId,
          } as any)
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para atender solicitações de estoque desta unidade.'
          )
        }

        if (stockReq.status !== 'PENDING') {
          throw new BadRequestError(
            `Esta solicitação já foi processada (status atual: ${stockReq.status}).`
          )
        }

        const totalApproved = request.body.items.reduce(
          (sum, i) => sum + i.approvedQuantity,
          0
        )
        if (totalApproved <= 0) {
          throw new BadRequestError(
            'Aprove pelo menos 1 unidade de algum item ou utilize a opção Recusar Solicitação.'
          )
        }

        const reqItemMap = new Map(stockReq.items.map((i) => [i.id, i]))
        const now = new Date()
        const year = now.getUTCFullYear()
        const monthString = `${year}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
        const batchId = randomUUID()

        const result = await prisma.$transaction(async (tx) => {
          // Next SAI-YYYY-XXXX code
          const latestSai = await tx.stockMovement.findFirst({
            where: { code: { startsWith: `SAI-${year}-` } },
            orderBy: { code: 'desc' },
            select: { code: true },
          })
          let nextSeq = 1
          if (latestSai?.code) {
            const parsed = Number.parseInt(
              latestSai.code.split('-')[2] ?? '0',
              10
            )
            if (!Number.isNaN(parsed)) nextSeq = parsed + 1
          }
          const movementCode = formatMovementCode('SAI', year, nextSeq)

          const movement = await tx.stockMovement.create({
            data: {
              code: movementCode,
              type: 'EXIT',
              operationKind: 'EXIT_INTERNAL',
              date: now,
              month: monthString,
              unitId: stockReq.unitId,
              sectorId: stockReq.sectorId,
              operatorUserId: currentUserId,
              requesterUserId: stockReq.requesterUserId,
              requesterName: stockReq.requesterUser.name,
              receiptStatus: 'PENDING',
              notes:
                request.body.reviewNotes?.trim() ||
                `Atendimento da solicitação ${stockReq.code}`,
            },
          })

          const summaryParts: string[] = []

          for (const inputLine of request.body.items) {
            const reqItem = reqItemMap.get(inputLine.requestItemId)
            if (!reqItem) {
              throw new BadRequestError(
                'Item de solicitação inválido ou não pertencente a este pedido.'
              )
            }

            await tx.stockRequestItem.update({
              where: { id: reqItem.id },
              data: { approvedQuantity: inputLine.approvedQuantity },
            })

            if (inputLine.approvedQuantity <= 0) continue

            const parentItem = reqItem.item
            const targetVariantId =
              inputLine.variantId ||
              reqItem.preferredVariantId ||
              parentItem.variants[0]?.id

            if (inputLine.stockBatchId) {
              const batch = await tx.stockBatch.findFirst({
                where: {
                  id: inputLine.stockBatchId,
                  unitId: stockReq.unitId,
                },
                include: { variant: { select: { id: true, brandName: true } } },
              })
              if (!batch) {
                throw new BadRequestError(
                  `Lote selecionado não encontrado para "${parentItem.name}".`
                )
              }
              if (batch.currentQuantity < inputLine.approvedQuantity) {
                throw new BadRequestError(
                  `Saldo insuficiente no lote ${batch.batchNumber || 'sem lote'} de "${parentItem.name}". Disponível: ${batch.currentQuantity}.`
                )
              }
              const expInfo = getBatchExpirationInfo(batch.expirationDate, now)
              if (
                expInfo.status === 'EXPIRED' &&
                !inputLine.expiredOverrideConfirmed
              ) {
                throw new BadRequestError(
                  `O lote ${batch.batchNumber || 'sem número'} de "${parentItem.name}" está vencido e exige confirmação explícita.`
                )
              }

              await tx.stockBatch.update({
                where: { id: batch.id },
                data: {
                  currentQuantity: { decrement: inputLine.approvedQuantity },
                },
              })

              await tx.transaction.create({
                data: {
                  type: 'EXIT',
                  date: now,
                  month: monthString,
                  value: batch.unitCost,
                  unitCost: batch.unitCost,
                  quantity: inputLine.approvedQuantity,
                  itemId: parentItem.id,
                  unitId: stockReq.unitId,
                  sectorId: stockReq.sectorId,
                  userId: currentUserId,
                  batchId,
                  movementId: movement.id,
                  variantId: batch.variantId,
                  stockBatchId: batch.id,
                  expiredOverrideConfirmed:
                    expInfo.status === 'EXPIRED' &&
                    Boolean(inputLine.expiredOverrideConfirmed),
                  expiredOverrideReason:
                    expInfo.status === 'EXPIRED'
                      ? inputLine.expiredOverrideReason?.trim() || null
                      : null,
                },
              })

              summaryParts.push(
                `${inputLine.approvedQuantity}x ${parentItem.name} (${batch.variant.brandName})`
              )
            } else {
              // Auto-FEFO across batches of chosen variant (or all variants of this item if none forced)
              const rawBatches = await tx.stockBatch.findMany({
                where: {
                  unitId: stockReq.unitId,
                  currentQuantity: { gt: 0 },
                  ...(inputLine.variantId
                    ? { variantId: inputLine.variantId }
                    : { variant: { itemId: parentItem.id, active: true } }),
                },
                include: { variant: { select: { id: true, brandName: true } } },
              })

              const orderedBatches = sortBatchesFefo(rawBatches)
              const eligible = inputLine.expiredOverrideConfirmed
                ? orderedBatches
                : orderedBatches.filter(
                    (b) =>
                      getBatchExpirationInfo(b.expirationDate, now).status !==
                      'EXPIRED'
                  )

              const available = eligible.reduce(
                (sum, b) => sum + b.currentQuantity,
                0
              )
              if (available < inputLine.approvedQuantity) {
                throw new BadRequestError(
                  `Estoque válido insuficiente para "${parentItem.name}". Disponível: ${available}, Aprovado: ${inputLine.approvedQuantity}.`
                )
              }

              let remaining = inputLine.approvedQuantity
              for (const batch of eligible) {
                if (remaining <= 0) break
                const takeQty = Math.min(remaining, batch.currentQuantity)
                const expInfo = getBatchExpirationInfo(
                  batch.expirationDate,
                  now
                )

                await tx.stockBatch.update({
                  where: { id: batch.id },
                  data: { currentQuantity: { decrement: takeQty } },
                })

                await tx.transaction.create({
                  data: {
                    type: 'EXIT',
                    date: now,
                    month: monthString,
                    value: batch.unitCost,
                    unitCost: batch.unitCost,
                    quantity: takeQty,
                    itemId: parentItem.id,
                    unitId: stockReq.unitId,
                    sectorId: stockReq.sectorId,
                    userId: currentUserId,
                    batchId,
                    movementId: movement.id,
                    variantId: batch.variantId || targetVariantId || null,
                    stockBatchId: batch.id,
                    expiredOverrideConfirmed:
                      expInfo.status === 'EXPIRED' &&
                      Boolean(inputLine.expiredOverrideConfirmed),
                    expiredOverrideReason:
                      expInfo.status === 'EXPIRED'
                        ? inputLine.expiredOverrideReason?.trim() || null
                        : null,
                  },
                })

                summaryParts.push(
                  `${takeQty}x ${parentItem.name} (${batch.variant.brandName})`
                )
                remaining -= takeQty
              }
            }
          }

          await tx.stockRequest.update({
            where: { id: stockReq.id },
            data: {
              status: 'DELIVERED',
              movementId: movement.id,
              reviewedByUserId: currentUserId,
              reviewedAt: now,
              reviewNotes: request.body.reviewNotes?.trim() || null,
            },
          })

          await logAction({
            userId: currentUserId,
            action: 'UPDATE',
            resource: 'STOCK_REQUEST',
            resourceId: stockReq.id,
            details: `Atendeu solicitação ${stockReq.code} gerando saída ${movementCode} (${summaryParts.join(', ')})`,
            tx,
          })

          return {
            requestId: stockReq.id,
            requestCode: stockReq.code,
            movementId: movement.id,
            movementCode,
          }
        })

        return reply.status(200).send(result)
      }
    )

  // Reject a PENDING stock request
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/stock-requests/:id/reject',
      {
        schema: {
          tags: ['stock-requests'],
          summary: 'Reject a pending stock request with a reason',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            reviewNotes: z.string().min(3, 'Informe o motivo da recusa.'),
          }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const stockReq = await prisma.stockRequest.findUnique({
          where: { id: request.params.id },
        })
        if (!stockReq) {
          throw new ResourceNotFoundError('Solicitação não encontrada.')
        }

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (
          ability.cannot('create', {
            __typename: 'Transaction',
            unitId: stockReq.unitId,
          } as any)
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para recusar solicitações desta unidade.'
          )
        }

        if (stockReq.status !== 'PENDING') {
          throw new BadRequestError(
            'Apenas solicitações pendentes podem ser recusadas.'
          )
        }

        await prisma.stockRequest.update({
          where: { id: stockReq.id },
          data: {
            status: 'REJECTED',
            reviewedByUserId: currentUserId,
            reviewedAt: new Date(),
            reviewNotes: request.body.reviewNotes.trim(),
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'STOCK_REQUEST',
          resourceId: stockReq.id,
          details: `Recusou solicitação ${stockReq.code}: ${request.body.reviewNotes.trim()}`,
        })

        return reply.status(204).send(null)
      }
    )

  // Cancel own PENDING stock request
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/stock-requests/:id/cancel',
      {
        schema: {
          tags: ['stock-requests'],
          summary: 'Cancel a pending stock request (by requester or manager)',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: { 204: z.null() },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })
        if (!requestingUser) throw new UnauthorizedError()

        const stockReq = await prisma.stockRequest.findUnique({
          where: { id: request.params.id },
        })
        if (!stockReq) {
          throw new ResourceNotFoundError('Solicitação não encontrada.')
        }

        const isOwner = stockReq.requesterUserId === currentUserId
        const isManager = hasPermission(
          {
            role: requestingUser.role,
            permissions: requestingUser.permissions as Permission[],
          },
          'transactions:manage'
        )
        if (!isOwner && !isManager) {
          throw new UnauthorizedError(
            'Você não tem permissão para cancelar esta solicitação.'
          )
        }

        if (stockReq.status !== 'PENDING') {
          throw new BadRequestError(
            'Apenas solicitações pendentes podem ser canceladas.'
          )
        }

        await prisma.stockRequest.update({
          where: { id: stockReq.id },
          data: { status: 'CANCELLED' },
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'STOCK_REQUEST',
          resourceId: stockReq.id,
          details: `Cancelou solicitação de materiais ${stockReq.code}`,
        })

        return reply.status(204).send(null)
      }
    )

  // Requester (or manager) digitally confirms receipt -> syncs StockRequest RECEIVED + StockMovement CONFIRMED
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/stock-requests/:id/confirm-receipt',
      {
        schema: {
          tags: ['stock-requests'],
          summary:
            'Digitally confirm receipt of a delivered stock request and its linked StockMovement',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            200: z.object({
              status: z.literal('RECEIVED'),
              receivedAt: z.date(),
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

        const stockReq = await prisma.stockRequest.findUnique({
          where: { id: request.params.id },
        })
        if (!stockReq) {
          throw new ResourceNotFoundError('Solicitação não encontrada.')
        }

        const isOwner = stockReq.requesterUserId === currentUserId
        const isManager = hasPermission(
          {
            role: requestingUser.role,
            permissions: requestingUser.permissions as Permission[],
          },
          'transactions:manage'
        )
        if (!isOwner && !isManager) {
          throw new UnauthorizedError(
            'Apenas o solicitante ou o gestor do estoque pode confirmar o recebimento.'
          )
        }

        if (stockReq.status !== 'DELIVERED') {
          throw new BadRequestError(
            'Apenas solicitações liberadas pelo estoque podem ter o recebimento confirmado.'
          )
        }

        const receivedAt = new Date()

        await prisma.$transaction(async (tx) => {
          await tx.stockRequest.update({
            where: { id: stockReq.id },
            data: {
              status: 'RECEIVED',
              receivedAt,
              receivedByUserId: currentUserId,
            },
          })

          if (stockReq.movementId) {
            await tx.stockMovement.update({
              where: { id: stockReq.movementId },
              data: {
                receiptStatus: 'CONFIRMED',
                receivedAt,
                receivedByUserId: currentUserId,
              },
            })
          }

          await logAction({
            userId: currentUserId,
            action: 'UPDATE',
            resource: 'STOCK_REQUEST',
            resourceId: stockReq.id,
            details: `Confirmou eletronicamente o recebimento da solicitação ${stockReq.code}`,
            tx,
          })
        })

        return reply.status(200).send({
          status: 'RECEIVED',
          receivedAt,
        })
      }
    )
}
