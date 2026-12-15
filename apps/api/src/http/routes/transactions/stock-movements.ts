import { randomUUID } from 'node:crypto'
import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import {
  formatMovementCode,
  getBatchExpirationInfo,
  getMovementCodePrefix,
  sortBatchesFefo,
} from '@/utils/stock-fefo'
import { type Permission, defineAbilityFor, hasPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

function parseOptionalDate(val?: string | null): Date | null {
  if (!val) return null
  const trimmed = val.trim()
  if (!trimmed) return null
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T12:00:00.000Z`
    : trimmed
  const d = new Date(normalized)
  return Number.isNaN(d.getTime()) ? null : d
}

const movementLineResponseSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(['ENTRY', 'EXIT']),
  quantity: z.number().int(),
  value: z.number(),
  totalValue: z.number(),
  expiredOverrideConfirmed: z.boolean(),
  expiredOverrideReason: z.string().nullable(),
  item: z.object({
    id: z.string().uuid(),
    name: z.string(),
    unitOfMeasure: z.string(),
  }),
  variant: z
    .object({
      id: z.string().uuid(),
      brandName: z.string(),
      ean: z.string().nullable(),
    })
    .nullable(),
  stockBatch: z
    .object({
      id: z.string().uuid(),
      batchNumber: z.string().nullable(),
      manufacturedAt: z.date().nullable(),
      expirationDate: z.date().nullable(),
      unitCost: z.number(),
    })
    .nullable(),
})

const movementResponseSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  type: z.enum(['ENTRY', 'EXIT']),
  operationKind: z.enum([
    'ENTRY_MANUAL',
    'ENTRY_XML',
    'EXIT_INTERNAL',
    'EXIT_SALE',
    'TRANSFER',
  ]),
  date: z.date(),
  month: z.string(),
  unit: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }),
  destinationUnit: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
    })
    .nullable(),
  sector: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
    })
    .nullable(),
  operatorUser: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }),
  requesterName: z.string().nullable(),
  requesterUser: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
    })
    .nullable(),
  requesterThirdParty: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      document: z.string().nullable(),
    })
    .nullable(),
  receiptStatus: z.enum(['PENDING', 'CONFIRMED']),
  receivedAt: z.date().nullable(),
  receivedByUser: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
    })
    .nullable(),
  notes: z.string().nullable(),
  itemsCount: z.number().int(),
  totalQuantity: z.number().int(),
  totalValue: z.number(),
  items: z.array(movementLineResponseSchema),
  createdAt: z.date(),
})

export async function stockMovementsRoutes(app: FastifyInstance) {
  // List grouped stock movements
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock-movements',
      {
        schema: {
          tags: ['transactions'],
          summary:
            'List grouped stock movements (unique code + nested items, variants and lots)',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            sectorId: z.string().uuid().optional(),
            type: z.enum(['ENTRY', 'EXIT']).optional(),
            receiptStatus: z.enum(['PENDING', 'CONFIRMED']).optional(),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
            search: z.string().optional(),
            page: z.coerce.number().int().min(1).default(1),
            perPage: z.coerce.number().int().min(1).max(100).default(20),
          }),
          response: {
            200: z.object({
              movements: z.array(movementResponseSchema),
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

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (ability.cannot('get', 'Transaction')) {
          throw new UnauthorizedError(
            'Você não tem permissão para visualizar movimentações de estoque.'
          )
        }

        let { unitId } = request.query
        const {
          sectorId,
          type,
          receiptStatus,
          startDate,
          endDate,
          search,
          page,
          perPage,
        } = request.query

        if (!hasPermission(requestingUser, 'scope:all_units')) {
          if (!requestingUser.unitId) {
            return reply.status(200).send({
              movements: [],
              pagination: { page, perPage, totalCount: 0, totalPages: 1 },
            })
          }
          unitId = requestingUser.unitId
        }

        const where: any = {
          ...(unitId ? { unitId } : {}),
          ...(sectorId ? { sectorId } : {}),
          ...(type ? { type } : {}),
          ...(receiptStatus ? { receiptStatus } : {}),
        }

        if (startDate || endDate) {
          where.date = {}
          if (startDate) {
            const s = new Date(startDate)
            if (!Number.isNaN(s.getTime())) {
              s.setUTCHours(0, 0, 0, 0)
              where.date.gte = s
            }
          }
          if (endDate) {
            const e = new Date(endDate)
            if (!Number.isNaN(e.getTime())) {
              e.setUTCHours(23, 59, 59, 999)
              where.date.lte = e
            }
          }
        }

        if (search?.trim()) {
          const term = search.trim()
          where.OR = [
            { code: { contains: term, mode: 'insensitive' } },
            { requesterName: { contains: term, mode: 'insensitive' } },
            { notes: { contains: term, mode: 'insensitive' } },
            { sector: { name: { contains: term, mode: 'insensitive' } } },
            { unit: { name: { contains: term, mode: 'insensitive' } } },
            {
              transactions: {
                some: {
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
                  ],
                },
              },
            },
          ]
        }

        const [totalCount, rawMovements] = await Promise.all([
          prisma.stockMovement.count({ where }),
          prisma.stockMovement.findMany({
            where,
            skip: (page - 1) * perPage,
            take: perPage,
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
            include: {
              unit: { select: { id: true, name: true } },
              destinationUnit: { select: { id: true, name: true } },
              sector: { select: { id: true, name: true } },
              operatorUser: { select: { id: true, name: true } },
              requesterUser: { select: { id: true, name: true } },
              requesterThirdParty: {
                select: { id: true, name: true, document: true },
              },
              receivedByUser: { select: { id: true, name: true } },
              transactions: {
                orderBy: { createdAt: 'asc' },
                include: {
                  item: {
                    select: { id: true, name: true, unitOfMeasure: true },
                  },
                  variant: {
                    select: { id: true, brandName: true, ean: true },
                  },
                  stockBatch: {
                    select: {
                      id: true,
                      batchNumber: true,
                      manufacturedAt: true,
                      expirationDate: true,
                      unitCost: true,
                    },
                  },
                },
              },
            },
          }),
        ])

        const movements = rawMovements.map((m) => {
          const items = m.transactions.map((tx) => ({
            id: tx.id,
            type: tx.type,
            quantity: tx.quantity,
            value: tx.value,
            totalValue: Number((tx.value * tx.quantity).toFixed(2)),
            expiredOverrideConfirmed: tx.expiredOverrideConfirmed,
            expiredOverrideReason: tx.expiredOverrideReason,
            item: tx.item,
            variant: tx.variant,
            stockBatch: tx.stockBatch,
          }))

          const totalQuantity = items.reduce((s, i) => s + i.quantity, 0)
          const totalValue = Number(
            items.reduce((s, i) => s + i.totalValue, 0).toFixed(2)
          )

          return {
            id: m.id,
            code: m.code,
            type: m.type,
            operationKind: m.operationKind,
            date: m.date,
            month: m.month,
            unit: m.unit,
            destinationUnit: m.destinationUnit,
            sector: m.sector,
            operatorUser: m.operatorUser,
            requesterName:
              m.requesterName ||
              m.requesterUser?.name ||
              m.requesterThirdParty?.name ||
              null,
            requesterUser: m.requesterUser,
            requesterThirdParty: m.requesterThirdParty,
            receiptStatus: m.receiptStatus,
            receivedAt: m.receivedAt,
            receivedByUser: m.receivedByUser,
            notes: m.notes,
            itemsCount: items.length,
            totalQuantity,
            totalValue,
            items,
            createdAt: m.createdAt,
          }
        })

        return reply.status(200).send({
          movements,
          pagination: {
            page,
            perPage,
            totalCount,
            totalPages: Math.ceil(totalCount / perPage) || 1,
          },
        })
      }
    )

  // Create grouped stock movement with lot/FEFO control & expired lot confirmation
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock-movements',
      {
        schema: {
          tags: ['transactions'],
          summary:
            'Create a grouped stock movement (ENTRY or EXIT) with sub-item/lot tracking and FEFO',
          security: [{ bearerAuth: [] }],
          body: z.object({
            type: z.enum(['ENTRY', 'EXIT']),
            operationKind: z
              .enum([
                'ENTRY_MANUAL',
                'ENTRY_XML',
                'EXIT_INTERNAL',
                'EXIT_SALE',
                'TRANSFER',
              ])
              .optional(),
            date: z.coerce.date(),
            unitId: z.string().uuid(),
            destinationUnitId: z.string().uuid().nullable().optional(),
            sectorId: z.string().uuid().nullable().optional(),
            requesterUserId: z.string().uuid().nullable().optional(),
            requesterThirdPartyId: z.string().uuid().nullable().optional(),
            requesterName: z.string().nullable().optional(),
            notes: z.string().nullable().optional(),
            items: z
              .array(
                z.object({
                  itemId: z.string().uuid(),
                  variantId: z.string().uuid().nullable().optional(),
                  stockBatchId: z.string().uuid().nullable().optional(),
                  quantity: z.number().int().positive(),
                  value: z.number().nonnegative(),
                  batchNumber: z.string().nullable().optional(),
                  manufacturedAt: z.string().nullable().optional(),
                  expirationDate: z.string().nullable().optional(),
                  batchNotes: z.string().nullable().optional(),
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
            201: z.object({
              movementId: z.string().uuid(),
              code: z.string(),
              batchId: z.string().uuid(),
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

        const {
          type,
          operationKind,
          date,
          unitId,
          destinationUnitId,
          sectorId,
          requesterUserId,
          requesterThirdPartyId,
          requesterName,
          notes,
          items,
        } = request.body

        if (
          ability.cannot('create', { __typename: 'Transaction', unitId } as any)
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para registrar movimentações nesta unidade.'
          )
        }

        const unit = await prisma.unit.findUnique({ where: { id: unitId } })
        if (!unit) {
          throw new BadRequestError('Unidade não encontrada.')
        }

        const resolvedOperationKind =
          operationKind ?? (type === 'ENTRY' ? 'ENTRY_MANUAL' : 'EXIT_INTERNAL')

        const batchId = randomUUID()
        const year = date.getUTCFullYear()
        const monthString = `${year}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
        const prefix = getMovementCodePrefix(type, resolvedOperationKind)
        const now = new Date()

        const result = await prisma.$transaction(async (tx) => {
          // Resolve sector: ENTRY goes to 'Estoque', EXIT requires sector
          let finalSectorId: string | null = null
          let sectorName = 'Estoque'

          if (type === 'ENTRY') {
            let estoqueSector = await tx.sector.findFirst({
              where: { name: { equals: 'Estoque', mode: 'insensitive' } },
            })
            if (!estoqueSector) {
              estoqueSector = await tx.sector.create({
                data: { name: 'Estoque' },
              })
            }
            finalSectorId = estoqueSector.id
            sectorName = estoqueSector.name
          } else {
            if (!sectorId) {
              throw new BadRequestError(
                'O setor de destino é obrigatório para movimentações de saída.'
              )
            }
            const sector = await tx.sector.findUnique({
              where: { id: sectorId },
            })
            if (!sector) {
              throw new BadRequestError('Setor de destino não encontrado.')
            }
            finalSectorId = sector.id
            sectorName = sector.name
          }

          // Resolve optional requester snapshot name
          let resolvedRequesterName = requesterName?.trim() || null
          if (requesterUserId) {
            const reqUser = await tx.user.findUnique({
              where: { id: requesterUserId },
              select: { name: true },
            })
            if (!reqUser) {
              throw new BadRequestError(
                'Colaborador solicitante não encontrado.'
              )
            }
            resolvedRequesterName = resolvedRequesterName || reqUser.name
          } else if (requesterThirdPartyId) {
            const reqThird = await tx.stockRequester.findUnique({
              where: { id: requesterThirdPartyId },
              select: { name: true },
            })
            if (!reqThird) {
              throw new BadRequestError('Solicitante terceiro não encontrado.')
            }
            resolvedRequesterName = resolvedRequesterName || reqThird.name
          }

          // Generate next sequential code for prefix + year (e.g. SAI-2026-0001)
          const latestSamePrefix = await tx.stockMovement.findFirst({
            where: {
              code: { startsWith: `${prefix}-${year}-` },
            },
            orderBy: { code: 'desc' },
            select: { code: true },
          })

          let nextSeq = 1
          if (latestSamePrefix?.code) {
            const parts = latestSamePrefix.code.split('-')
            const parsedSeq = Number.parseInt(parts[2] ?? '0', 10)
            if (!Number.isNaN(parsedSeq)) {
              nextSeq = parsedSeq + 1
            }
          }
          const code = formatMovementCode(prefix, year, nextSeq)

          // Create movement header
          const movement = await tx.stockMovement.create({
            data: {
              code,
              type,
              operationKind: resolvedOperationKind,
              date,
              month: monthString,
              unitId,
              destinationUnitId: destinationUnitId || null,
              sectorId: finalSectorId,
              operatorUserId: currentUserId,
              requesterUserId: requesterUserId || null,
              requesterThirdPartyId: requesterThirdPartyId || null,
              requesterName: resolvedRequesterName,
              receiptStatus: type === 'ENTRY' ? 'CONFIRMED' : 'PENDING',
              notes: notes?.trim() || null,
            },
          })

          // Process each line item atomically
          const itemIds = Array.from(new Set(items.map((i) => i.itemId)))
          const dbItems = await tx.item.findMany({
            where: { id: { in: itemIds } },
            include: {
              variants: {
                where: { active: true },
                orderBy: { createdAt: 'asc' },
              },
            },
          })
          const dbItemMap = new Map(dbItems.map((i) => [i.id, i]))

          const summaryParts: string[] = []

          for (const line of items) {
            const parentItem = dbItemMap.get(line.itemId)
            if (!parentItem) {
              throw new BadRequestError(
                'Um ou mais itens não foram encontrados.'
              )
            }

            // Ensure variant exists (fallback to default "Padrão")
            let variant = line.variantId
              ? parentItem.variants.find((v) => v.id === line.variantId)
              : parentItem.variants[0]

            if (!variant && !line.variantId) {
              variant = await tx.itemVariant.create({
                data: {
                  itemId: parentItem.id,
                  brandName: 'Padrão',
                },
              })
              parentItem.variants.push(variant)
            }

            if (!variant) {
              throw new BadRequestError(
                `Marca/sub-item não encontrada para o item "${parentItem.name}".`
              )
            }

            if (type === 'ENTRY') {
              const createdBatch = await tx.stockBatch.create({
                data: {
                  variantId: variant.id,
                  unitId,
                  batchNumber: line.batchNumber?.trim() || null,
                  manufacturedAt: parseOptionalDate(line.manufacturedAt),
                  expirationDate: parseOptionalDate(line.expirationDate),
                  unitCost: line.value,
                  initialQuantity: line.quantity,
                  currentQuantity: line.quantity,
                  notes: line.batchNotes?.trim() || null,
                },
              })

              await tx.transaction.create({
                data: {
                  type: 'ENTRY',
                  date,
                  month: monthString,
                  value: line.value,
                  quantity: line.quantity,
                  itemId: parentItem.id,
                  unitId,
                  sectorId: finalSectorId,
                  userId: currentUserId,
                  batchId,
                  movementId: movement.id,
                  variantId: variant.id,
                  stockBatchId: createdBatch.id,
                },
              })

              summaryParts.push(
                `${line.quantity}x ${parentItem.name} (${variant.brandName}${createdBatch.batchNumber ? ` • Lote ${createdBatch.batchNumber}` : ''})`
              )
            } else {
              // EXIT: consume specific lot OR auto-allocate via FEFO (1st Expiration, 2nd Batch)
              if (line.stockBatchId) {
                const batch = await tx.stockBatch.findFirst({
                  where: {
                    id: line.stockBatchId,
                    variantId: variant.id,
                    unitId,
                  },
                })
                if (!batch) {
                  throw new BadRequestError(
                    `Lote selecionado não encontrado para "${parentItem.name} (${variant.brandName})".`
                  )
                }
                if (batch.currentQuantity < line.quantity) {
                  throw new BadRequestError(
                    `Estoque insuficiente no lote ${batch.batchNumber || 'Sem lote'} de "${parentItem.name} (${variant.brandName})". Disponível: ${batch.currentQuantity}, Solicitado: ${line.quantity}.`
                  )
                }

                const expInfo = getBatchExpirationInfo(
                  batch.expirationDate,
                  now
                )
                if (
                  expInfo.status === 'EXPIRED' &&
                  !line.expiredOverrideConfirmed
                ) {
                  throw new BadRequestError(
                    `O lote ${batch.batchNumber || 'sem número'} de "${parentItem.name} (${variant.brandName})" está vencido e exige confirmação explícita para saída.`
                  )
                }

                await tx.stockBatch.update({
                  where: { id: batch.id },
                  data: {
                    currentQuantity: { decrement: line.quantity },
                  },
                })

                const unitCost = line.value > 0 ? line.value : batch.unitCost

                await tx.transaction.create({
                  data: {
                    type: 'EXIT',
                    date,
                    month: monthString,
                    value: unitCost,
                    quantity: line.quantity,
                    itemId: parentItem.id,
                    unitId,
                    sectorId: finalSectorId,
                    userId: currentUserId,
                    batchId,
                    movementId: movement.id,
                    variantId: variant.id,
                    stockBatchId: batch.id,
                    expiredOverrideConfirmed:
                      expInfo.status === 'EXPIRED' &&
                      Boolean(line.expiredOverrideConfirmed),
                    expiredOverrideReason:
                      expInfo.status === 'EXPIRED'
                        ? line.expiredOverrideReason?.trim() || null
                        : null,
                  },
                })

                summaryParts.push(
                  `${line.quantity}x ${parentItem.name} (${variant.brandName}${batch.batchNumber ? ` • Lote ${batch.batchNumber}` : ''}${expInfo.status === 'EXPIRED' ? ' [VENCIDO CONFIRMADO]' : ''})`
                )
              } else {
                // Auto-FEFO allocation across available non-expired (or confirmed expired) lots
                const rawBatches = await tx.stockBatch.findMany({
                  where: {
                    variantId: variant.id,
                    unitId,
                    currentQuantity: { gt: 0 },
                  },
                })
                const orderedBatches = sortBatchesFefo(rawBatches)
                const eligibleBatches = line.expiredOverrideConfirmed
                  ? orderedBatches
                  : orderedBatches.filter(
                      (b) =>
                        getBatchExpirationInfo(b.expirationDate, now).status !==
                        'EXPIRED'
                    )

                const available = eligibleBatches.reduce(
                  (sum, b) => sum + b.currentQuantity,
                  0
                )

                if (available < line.quantity) {
                  const totalIncludingExpired = orderedBatches.reduce(
                    (sum, b) => sum + b.currentQuantity,
                    0
                  )
                  if (
                    totalIncludingExpired >= line.quantity &&
                    !line.expiredOverrideConfirmed
                  ) {
                    throw new BadRequestError(
                      `Saldo válido insuficiente para "${parentItem.name} (${variant.brandName})". Há lotes vencidos que exigem confirmação explícita.`
                    )
                  }
                  throw new BadRequestError(
                    `Estoque insuficiente para "${parentItem.name} (${variant.brandName})". Disponível: ${available}, Solicitado: ${line.quantity}.`
                  )
                }

                let remaining = line.quantity
                for (const batch of eligibleBatches) {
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
                      date,
                      month: monthString,
                      value: line.value > 0 ? line.value : batch.unitCost,
                      quantity: takeQty,
                      itemId: parentItem.id,
                      unitId,
                      sectorId: finalSectorId,
                      userId: currentUserId,
                      batchId,
                      movementId: movement.id,
                      variantId: variant.id,
                      stockBatchId: batch.id,
                      expiredOverrideConfirmed:
                        expInfo.status === 'EXPIRED' &&
                        Boolean(line.expiredOverrideConfirmed),
                      expiredOverrideReason:
                        expInfo.status === 'EXPIRED'
                          ? line.expiredOverrideReason?.trim() || null
                          : null,
                    },
                  })

                  summaryParts.push(
                    `${takeQty}x ${parentItem.name} (${variant.brandName}${batch.batchNumber ? ` • Lote ${batch.batchNumber}` : ''})`
                  )
                  remaining -= takeQty
                }
              }
            }
          }

          await logAction({
            userId: currentUserId,
            action: 'CREATE',
            resource: 'STOCK_MOVEMENT',
            resourceId: movement.id,
            details: `Registrou ${code} (${type === 'ENTRY' ? 'ENTRADA' : 'SAÍDA'}) na unidade ${unit.name} (Setor: ${sectorName}${resolvedRequesterName ? `, Solicitante: ${resolvedRequesterName}` : ''}): ${summaryParts.join(', ')}`,
            tx,
          })

          return { movementId: movement.id, code, batchId }
        })

        return reply.status(201).send(result)
      }
    )

  // Digital receipt confirmation
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/stock-movements/:id/confirm-receipt',
      {
        schema: {
          tags: ['transactions'],
          summary: 'Digitally confirm receipt of a stock movement',
          security: [{ bearerAuth: [] }],
          params: z.object({
            id: z.string().uuid(),
          }),
          response: {
            200: z.object({
              receiptStatus: z.enum(['PENDING', 'CONFIRMED']),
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

        const movement = await prisma.stockMovement.findUnique({
          where: { id: request.params.id },
        })
        if (!movement) {
          throw new ResourceNotFoundError('Movimentação não encontrada.')
        }

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        const isAssignedRequester = movement.requesterUserId === currentUserId
        if (
          !isAssignedRequester &&
          ability.cannot('update', {
            __typename: 'Transaction',
            unitId: movement.unitId,
          } as any)
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para confirmar o recebimento desta movimentação.'
          )
        }

        const receivedAt = new Date()
        await prisma.stockMovement.update({
          where: { id: movement.id },
          data: {
            receiptStatus: 'CONFIRMED',
            receivedAt,
            receivedByUserId: currentUserId,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'STOCK_MOVEMENT',
          resourceId: movement.id,
          details: `Confirmou digitalmente o recebimento da movimentação ${movement.code}`,
        })

        return reply.status(200).send({
          receiptStatus: 'CONFIRMED',
          receivedAt,
        })
      }
    )

  // Delete entire grouped movement and atomically reverse StockBatch balances
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .delete(
      '/stock-movements/:id',
      {
        schema: {
          tags: ['transactions'],
          summary:
            'Delete a grouped stock movement and safely reverse its lot balances',
          security: [{ bearerAuth: [] }],
          params: z.object({
            id: z.string().uuid(),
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

        const movement = await prisma.stockMovement.findUnique({
          where: { id: request.params.id },
          include: {
            unit: { select: { name: true } },
            transactions: {
              include: {
                stockBatch: true,
              },
            },
          },
        })

        if (!movement) {
          throw new ResourceNotFoundError('Movimentação não encontrada.')
        }

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        if (
          ability.cannot('delete', {
            __typename: 'Transaction',
            unitId: movement.unitId,
          } as any)
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para excluir esta movimentação.'
          )
        }

        await prisma.$transaction(async (tx) => {
          for (const line of movement.transactions) {
            if (!line.stockBatchId || !line.stockBatch) continue

            if (line.type === 'ENTRY') {
              if (line.stockBatch.currentQuantity < line.quantity) {
                throw new BadRequestError(
                  `Não é possível estornar ${movement.code}: parte do lote ${line.stockBatch.batchNumber || 'criado'} já foi consumida em saídas posteriores.`
                )
              }
              await tx.stockBatch.update({
                where: { id: line.stockBatchId },
                data: { currentQuantity: { decrement: line.quantity } },
              })
            } else {
              await tx.stockBatch.update({
                where: { id: line.stockBatchId },
                data: { currentQuantity: { increment: line.quantity } },
              })
            }
          }

          await tx.stockMovement.delete({ where: { id: movement.id } })

          await logAction({
            userId: currentUserId,
            action: 'DELETE',
            resource: 'STOCK_MOVEMENT',
            resourceId: movement.id,
            details: `Estornou/excluiu a movimentação ${movement.code} (${movement.transactions.length} itens, Unidade: ${movement.unit.name})`,
            tx,
          })
        })

        return reply.status(204).send(null)
      }
    )
}
