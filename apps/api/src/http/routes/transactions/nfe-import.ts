import { randomUUID } from 'node:crypto'
import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import {
  calculateConvertedUnitCost,
  normalizeCnpj,
  parseNfeXml,
} from '@/utils/nfe-parser'
import { formatMovementCode } from '@/utils/stock-fefo'
import { type Permission, defineAbilityFor } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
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

interface LotCandidate {
  batchNumber?: string | null
  manufacturedAt?: string | null
  expirationDate?: string | null
}

function pickEarliestLot(lots: LotCandidate[]): LotCandidate | null {
  if (lots.length === 0) return null
  return [...lots].sort((a, b) => {
    const aTime = a.expirationDate
      ? (parseOptionalDate(a.expirationDate)?.getTime() ??
        Number.POSITIVE_INFINITY)
      : Number.POSITIVE_INFINITY
    const bTime = b.expirationDate
      ? (parseOptionalDate(b.expirationDate)?.getTime() ??
        Number.POSITIVE_INFINITY)
      : Number.POSITIVE_INFINITY
    if (aTime !== bTime) return aTime - bTime
    const aBatch = (a.batchNumber ?? '').trim()
    const bBatch = (b.batchNumber ?? '').trim()
    if (aBatch && !bBatch) return -1
    if (!aBatch && bBatch) return 1
    return aBatch.localeCompare(bBatch, 'pt-BR', { numeric: true })
  })[0]
}

export async function enrichParsedNfeForImport(xmlContent: string) {
  let parsed: ReturnType<typeof parseNfeXml>
  try {
    parsed = parseNfeXml(xmlContent)
  } catch (err) {
    throw new BadRequestError(
      err instanceof Error
        ? err.message
        : 'Erro ao interpretar arquivo XML da NF-e.'
    )
  }

  // Duplicate NF-e check
  const existingMovement = await prisma.stockMovement.findUnique({
    where: { nfeAccessKey: parsed.accessKey },
    select: { id: true, code: true, date: true },
  })

  // Existing supplier + memorized product maps
  const existingSupplier = await prisma.supplier.findUnique({
    where: { cnpj: parsed.supplier.cnpj },
    include: {
      productMaps: {
        include: {
          variant: {
            include: {
              item: {
                select: { id: true, name: true, unitOfMeasure: true },
              },
            },
          },
          splits: {
            include: {
              variant: {
                include: {
                  item: {
                    select: { id: true, name: true, unitOfMeasure: true },
                  },
                },
              },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
      },
    },
  })

  const mapByCProd = new Map(
    (existingSupplier?.productMaps || []).map((m) => [m.supplierProductCode, m])
  )

  // Fallback lookup by EAN across all active variants
  const eans = parsed.items
    .map((i) => i.cEAN)
    .filter((e): e is string => Boolean(e))
  const eanVariants =
    eans.length > 0
      ? await prisma.itemVariant.findMany({
          where: { active: true, ean: { in: eans } },
          include: {
            item: {
              select: { id: true, name: true, unitOfMeasure: true },
            },
          },
        })
      : []
  const variantByEan = new Map(
    eanVariants.filter((v) => v.ean).map((v) => [v.ean as string, v])
  )

  const enrichedItems = parsed.items.map((item) => {
    const memorized = mapByCProd.get(item.cProd)
    const activeSplits = (memorized?.splits ?? []).filter(
      (s) => s.variant.active
    )
    if (memorized?.isSplit && activeSplits.length > 0) {
      return {
        ...item,
        suggestedMapping: null,
        suggestedSplits: activeSplits.map((s) => ({
          itemId: s.variant.item.id,
          itemName: s.variant.item.name,
          unitOfMeasure: s.variant.item.unitOfMeasure,
          variantId: s.variant.id,
          brandName: s.variant.brandName,
          quantityPerPack: s.quantityPerPack,
          costSharePercent: s.costSharePercent,
        })),
      }
    }

    if (memorized?.variant.active) {
      return {
        ...item,
        suggestedMapping: {
          source: 'supplier_map' as const,
          itemId: memorized.variant.item.id,
          itemName: memorized.variant.item.name,
          unitOfMeasure: memorized.variant.item.unitOfMeasure,
          variantId: memorized.variant.id,
          brandName: memorized.variant.brandName,
          conversionFactor: memorized.conversionFactor,
        },
        suggestedSplits: [],
      }
    }

    if (item.cEAN && variantByEan.has(item.cEAN)) {
      const v = variantByEan.get(item.cEAN)!
      return {
        ...item,
        suggestedMapping: {
          source: 'ean' as const,
          itemId: v.item.id,
          itemName: v.item.name,
          unitOfMeasure: v.item.unitOfMeasure,
          variantId: v.id,
          brandName: v.brandName,
          conversionFactor: 1,
        },
        suggestedSplits: [],
      }
    }

    return {
      ...item,
      suggestedMapping: null,
      suggestedSplits: [],
    }
  })

  return {
    alreadyImported: Boolean(existingMovement),
    existingMovement,
    existingSupplier: existingSupplier
      ? {
          id: existingSupplier.id,
          cnpj: existingSupplier.cnpj,
          legalName: existingSupplier.legalName,
          tradeName: existingSupplier.tradeName,
        }
      : null,
    parsed: {
      ...parsed,
      items: enrichedItems,
    },
  }
}

export async function nfeImportRoutes(app: FastifyInstance) {
  // Step 1: Parse NF-e XML and return memorized supplier mappings + duplicate check
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock-movements/parse-nfe',
      {
        schema: {
          tags: ['transactions'],
          summary:
            'Parse an NF-e 4.0 XML, detect duplicates by chNFe, and resolve memorized supplier product mappings',
          security: [{ bearerAuth: [] }],
          body: z.object({
            xmlContent: z.string().min(50, 'Conteúdo XML inválido.'),
          }),
          response: {
            200: z.object({
              alreadyImported: z.boolean(),
              existingMovement: z
                .object({
                  id: z.string().uuid(),
                  code: z.string(),
                  date: z.date(),
                })
                .nullable(),
              existingSupplier: z
                .object({
                  id: z.string().uuid(),
                  cnpj: z.string(),
                  legalName: z.string(),
                  tradeName: z.string().nullable(),
                })
                .nullable(),
              parsed: z.object({
                accessKey: z.string(),
                invoiceNumber: z.string(),
                series: z.string().nullable(),
                issuedAt: z.string(),
                supplier: z.object({
                  cnpj: z.string(),
                  legalName: z.string(),
                  tradeName: z.string().nullable(),
                  phone: z.string().nullable(),
                  city: z.string().nullable(),
                  state: z.string().nullable(),
                }),
                totals: z.object({
                  totalProducts: z.number(),
                  totalDiscount: z.number(),
                  totalFreight: z.number(),
                  totalInvoice: z.number(),
                }),
                items: z.array(
                  z.object({
                    nItem: z.number().int(),
                    cProd: z.string(),
                    cEAN: z.string().nullable(),
                    xProd: z.string(),
                    ncm: z.string().nullable(),
                    cfop: z.string().nullable(),
                    uCom: z.string(),
                    qCom: z.number(),
                    vUnCom: z.number(),
                    vProd: z.number(),
                    vDesc: z.number(),
                    vFrete: z.number(),
                    vIpi: z.number(),
                    vOutro: z.number(),
                    vItemNet: z.number(),
                    netUnitCost: z.number(),
                    infAdProd: z.string().nullable(),
                    lots: z.array(
                      z.object({
                        batchNumber: z.string().nullable(),
                        quantity: z.number(),
                        manufacturedAt: z.string().nullable(),
                        expirationDate: z.string().nullable(),
                        source: z.enum(['rastro', 'regex']),
                      })
                    ),
                    suggestedMapping: z
                      .object({
                        source: z.enum(['supplier_map', 'ean']),
                        itemId: z.string().uuid(),
                        itemName: z.string(),
                        unitOfMeasure: z.string(),
                        variantId: z.string().uuid(),
                        brandName: z.string(),
                        conversionFactor: z.number(),
                      })
                      .nullable(),
                    suggestedSplits: z
                      .array(
                        z.object({
                          itemId: z.string().uuid(),
                          itemName: z.string(),
                          unitOfMeasure: z.string(),
                          variantId: z.string().uuid(),
                          brandName: z.string(),
                          quantityPerPack: z.number(),
                          costSharePercent: z.number(),
                        })
                      )
                      .default([]),
                  })
                ),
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
            'Você não tem permissão para importar NF-e no estoque.'
          )
        }

        const enriched = await enrichParsedNfeForImport(request.body.xmlContent)
        return reply.status(200).send(enriched)
      }
    )

  // Step 2: Confirm and persist NF-e XML import atomically
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock-movements/import-nfe',
      {
        schema: {
          tags: ['transactions'],
          summary:
            'Confirm NF-e XML import, creating Supplier, memorized product maps, StockBatches and grouped ENT movement',
          security: [{ bearerAuth: [] }],
          body: z.object({
            nfeAccessKey: z.string().length(44),
            invoiceNumber: z.string().min(1),
            date: z.coerce.date(),
            unitId: z.string().uuid(),
            notes: z.string().nullable().optional(),
            supplier: z.object({
              cnpj: z.string().min(11),
              legalName: z.string().min(2),
              tradeName: z.string().nullable().optional(),
              phone: z.string().nullable().optional(),
              city: z.string().nullable().optional(),
              state: z.string().max(2).nullable().optional(),
            }),
            items: z
              .array(
                z.object({
                  cProd: z.string().min(1),
                  xProd: z.string().min(1),
                  uCom: z.string().min(1),
                  qCom: z.number().positive(),
                  vItemNet: z.number().nonnegative(),
                  ean: z.string().nullable().optional(),
                  ncm: z.string().nullable().optional(),
                  conversionFactor: z.number().positive().default(1),
                  saveMapping: z.boolean().default(true),
                  // Mode 1: link to existing variant
                  variantId: z.string().uuid().nullable().optional(),
                  // Mode 2: create new variant under existing item
                  existingItemId: z.string().uuid().nullable().optional(),
                  newBrandName: z.string().nullable().optional(),
                  // Mode 3: create brand-new parent Item + Variant
                  createNewItem: z
                    .object({
                      name: z.string().min(1),
                      unitOfMeasure: z.string().min(1).default('UN'),
                      categoryId: z.string().uuid().nullable().optional(),
                      requiresExpiration: z.boolean().default(false),
                      brandName: z.string().min(1).default('Padrão'),
                    })
                    .nullable()
                    .optional(),
                  // Optional grouping key for N->1 consolidation into a single batch
                  groupKey: z.string().nullable().optional(),
                  // Optional splits for 1->N kit segregation
                  splits: z
                    .array(
                      z.object({
                        variantId: z.string().uuid().nullable().optional(),
                        existingItemId: z.string().uuid().nullable().optional(),
                        newBrandName: z.string().nullable().optional(),
                        createNewItem: z
                          .object({
                            name: z.string().min(1),
                            unitOfMeasure: z.string().min(1).default('UN'),
                            categoryId: z.string().uuid().nullable().optional(),
                            requiresExpiration: z.boolean().default(false),
                            brandName: z.string().min(1).default('Padrão'),
                          })
                          .nullable()
                          .optional(),
                        quantityPerPack: z.number().positive(),
                        costSharePercent: z.number().min(0).max(100),
                        batchNumber: z.string().nullable().optional(),
                        manufacturedAt: z.string().nullable().optional(),
                        expirationDate: z.string().nullable().optional(),
                      })
                    )
                    .optional(),
                  // Optional lots (empty for non-expiring items)
                  lots: z
                    .array(
                      z.object({
                        batchNumber: z.string().nullable().optional(),
                        quantity: z.number().positive(),
                        manufacturedAt: z.string().nullable().optional(),
                        expirationDate: z.string().nullable().optional(),
                      })
                    )
                    .default([]),
                })
              )
              .min(1),
          }),
          response: {
            201: z.object({
              movementId: z.string().uuid(),
              code: z.string(),
              supplierId: z.string().uuid(),
              batchesCreated: z.number().int(),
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
          nfeAccessKey,
          invoiceNumber,
          date,
          unitId,
          notes,
          supplier: supplierInput,
          items,
        } = request.body

        if (
          ability.cannot('create', { __typename: 'Transaction', unitId } as any)
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para registrar entradas de NF-e nesta unidade.'
          )
        }

        const unit = await prisma.unit.findUnique({ where: { id: unitId } })
        if (!unit) {
          throw new BadRequestError('Unidade não encontrada.')
        }

        const alreadyExists = await prisma.stockMovement.findUnique({
          where: { nfeAccessKey },
          select: { code: true },
        })
        if (alreadyExists) {
          throw new BadRequestError(
            `Esta NF-e já foi importada anteriormente na movimentação ${alreadyExists.code}.`
          )
        }

        const cnpj = normalizeCnpj(supplierInput.cnpj)
        const batchId = randomUUID()
        const year = date.getUTCFullYear()
        const monthString = `${year}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`

        const result = await prisma.$transaction(async (tx) => {
          // 1. Upsert Supplier by CNPJ
          const supplier = await tx.supplier.upsert({
            where: { cnpj },
            update: {
              active: true,
              legalName: supplierInput.legalName.trim(),
              ...(supplierInput.tradeName
                ? { tradeName: supplierInput.tradeName.trim() }
                : {}),
              ...(supplierInput.phone
                ? { phone: supplierInput.phone.trim() }
                : {}),
              ...(supplierInput.city
                ? { city: supplierInput.city.trim() }
                : {}),
              ...(supplierInput.state
                ? { state: supplierInput.state.trim().toUpperCase() }
                : {}),
            },
            create: {
              cnpj,
              legalName: supplierInput.legalName.trim(),
              tradeName: supplierInput.tradeName?.trim() || null,
              phone: supplierInput.phone?.trim() || null,
              city: supplierInput.city?.trim() || null,
              state: supplierInput.state?.trim().toUpperCase() || null,
            },
          })

          // 2. Ensure Estoque sector
          let estoqueSector = await tx.sector.findFirst({
            where: { name: { equals: 'Estoque', mode: 'insensitive' } },
          })
          if (!estoqueSector) {
            estoqueSector = await tx.sector.create({
              data: { name: 'Estoque' },
            })
          }

          // 3. Generate sequential ENT-YYYY-XXXX code
          const latestSamePrefix = await tx.stockMovement.findFirst({
            where: { code: { startsWith: `ENT-${year}-` } },
            orderBy: { code: 'desc' },
            select: { code: true },
          })
          let nextSeq = 1
          if (latestSamePrefix?.code) {
            const parts = latestSamePrefix.code.split('-')
            const parsedSeq = Number.parseInt(parts[2] ?? '0', 10)
            if (!Number.isNaN(parsedSeq)) nextSeq = parsedSeq + 1
          }
          const code = formatMovementCode('ENT', year, nextSeq)

          // 4. Create StockMovement header
          const movement = await tx.stockMovement.create({
            data: {
              code,
              type: 'ENTRY',
              operationKind: 'ENTRY_XML',
              date,
              month: monthString,
              unitId,
              sectorId: estoqueSector.id,
              supplierId: supplier.id,
              invoiceNumber: invoiceNumber.trim(),
              nfeAccessKey,
              operatorUserId: currentUserId,
              receiptStatus: 'CONFIRMED',
              notes:
                notes?.trim() ||
                `Importação NF-e nº ${invoiceNumber.trim()} (${supplier.tradeName || supplier.legalName})`,
            },
          })

          let batchesCreated = 0
          const summaryParts: string[] = []

          // Helper to resolve/create Item + Variant for standard lines or split targets
          async function resolveTarget(target: {
            variantId?: string | null
            existingItemId?: string | null
            newBrandName?: string | null
            createNewItem?: {
              name: string
              unitOfMeasure: string
              categoryId?: string | null
              requiresExpiration: boolean
              brandName: string
            } | null
            xProd: string
            cProd: string
            ean?: string | null
            ncm?: string | null
            fallbackUnitCost: number
            hasAnyExpiry: boolean
          }) {
            if (target.variantId) {
              const existingVariant = await tx.itemVariant.findUnique({
                where: { id: target.variantId },
                include: { item: { select: { id: true, name: true } } },
              })
              if (!existingVariant) {
                throw new BadRequestError(
                  `Sub-item selecionado não encontrado para "${target.xProd}".`
                )
              }
              if (
                (!existingVariant.ean && target.ean) ||
                (!existingVariant.ncm && target.ncm)
              ) {
                await tx.itemVariant.update({
                  where: { id: existingVariant.id },
                  data: {
                    ean: existingVariant.ean || target.ean || null,
                    ncm: existingVariant.ncm || target.ncm || null,
                  },
                })
              }
              return {
                itemId: existingVariant.item.id,
                itemName: existingVariant.item.name,
                variantId: existingVariant.id,
                brandName: existingVariant.brandName,
              }
            }
            if (target.existingItemId) {
              const parentItem = await tx.item.findUnique({
                where: { id: target.existingItemId },
              })
              if (!parentItem) {
                throw new BadRequestError(
                  `Item pai selecionado não encontrado para "${target.xProd}".`
                )
              }
              const brandToUse =
                target.newBrandName?.trim() || supplier.tradeName || 'Padrão'
              const existingSameBrand = await tx.itemVariant.findFirst({
                where: {
                  itemId: parentItem.id,
                  brandName: { equals: brandToUse, mode: 'insensitive' },
                },
              })
              if (existingSameBrand) {
                if (!existingSameBrand.active) {
                  await tx.itemVariant.update({
                    where: { id: existingSameBrand.id },
                    data: { active: true },
                  })
                }
                return {
                  itemId: parentItem.id,
                  itemName: parentItem.name,
                  variantId: existingSameBrand.id,
                  brandName: existingSameBrand.brandName,
                }
              }
              const createdVariant = await tx.itemVariant.create({
                data: {
                  itemId: parentItem.id,
                  brandName: brandToUse,
                  ean: target.ean?.trim() || null,
                  ncm: target.ncm?.trim() || null,
                  sku: target.cProd.trim(),
                },
              })
              return {
                itemId: parentItem.id,
                itemName: parentItem.name,
                variantId: createdVariant.id,
                brandName: createdVariant.brandName,
              }
            }
            if (target.createNewItem) {
              const createdItem = await tx.item.create({
                data: {
                  name: target.createNewItem.name.trim(),
                  unitOfMeasure:
                    target.createNewItem.unitOfMeasure.trim().toUpperCase() ||
                    'UN',
                  categoryId: target.createNewItem.categoryId || null,
                  requiresExpiration:
                    target.createNewItem.requiresExpiration ||
                    target.hasAnyExpiry,
                  value: Number(target.fallbackUnitCost.toFixed(2)),
                  quantity: 0,
                },
              })
              const createdVariant = await tx.itemVariant.create({
                data: {
                  itemId: createdItem.id,
                  brandName:
                    target.createNewItem.brandName.trim() ||
                    supplier.tradeName ||
                    'Padrão',
                  ean: target.ean?.trim() || null,
                  ncm: target.ncm?.trim() || null,
                  sku: target.cProd.trim(),
                },
              })
              return {
                itemId: createdItem.id,
                itemName: createdItem.name,
                variantId: createdVariant.id,
                brandName: createdVariant.brandName,
              }
            }
            throw new BadRequestError(
              `Defina o vínculo ou cadastro para "${target.xProd}" antes de confirmar a importação.`
            )
          }

          interface GroupedEntry {
            resolvedItemId: string
            resolvedItemName: string
            resolvedVariantId: string
            resolvedBrandName: string
            totalConvertedQty: number
            totalNetCost: number
            lots: LotCandidate[]
            cProds: string[]
          }
          const groupedByKey = new Map<string, GroupedEntry>()

          // 5. Process each XML item
          for (const line of items) {
            // --- Mode A: 1->N Kit Segregation ---
            if (line.splits && line.splits.length > 0) {
              const totalPct = line.splits.reduce(
                (s, sp) => s + sp.costSharePercent,
                0
              )
              if (Math.abs(totalPct - 100) > 0.15) {
                throw new BadRequestError(
                  `O rateio de custo da segregação do item "${line.xProd}" deve somar 100% (atual: ${totalPct.toFixed(1)}%).`
                )
              }

              const inheritedLot = pickEarliestLot(line.lots)
              const resolvedSplits: {
                itemId: string
                itemName: string
                variantId: string
                brandName: string
                quantityPerPack: number
                costSharePercent: number
                convertedQty: number
                unitCost: number
                batchNumber: string | null
                manufacturedAt: Date | null
                expirationDate: Date | null
              }[] = []

              for (const sp of line.splits) {
                const splitQty = Math.max(
                  1,
                  Math.round(line.qCom * sp.quantityPerPack)
                )
                const allocatedTotal =
                  line.vItemNet * (sp.costSharePercent / 100)
                const splitUnitCost = Number(
                  (allocatedTotal / splitQty).toFixed(4)
                )
                const effExp =
                  sp.expirationDate || inheritedLot?.expirationDate || null
                const effMfg =
                  sp.manufacturedAt || inheritedLot?.manufacturedAt || null
                const effBatch =
                  sp.batchNumber?.trim() ||
                  inheritedLot?.batchNumber?.trim() ||
                  null

                const target = await resolveTarget({
                  variantId: sp.variantId,
                  existingItemId: sp.existingItemId,
                  newBrandName: sp.newBrandName,
                  createNewItem: sp.createNewItem,
                  xProd: line.xProd,
                  cProd: line.cProd,
                  ean: null,
                  ncm: line.ncm,
                  fallbackUnitCost: splitUnitCost,
                  hasAnyExpiry: Boolean(effExp),
                })

                resolvedSplits.push({
                  ...target,
                  quantityPerPack: sp.quantityPerPack,
                  costSharePercent: sp.costSharePercent,
                  convertedQty: splitQty,
                  unitCost: splitUnitCost,
                  batchNumber: effBatch,
                  manufacturedAt: parseOptionalDate(effMfg),
                  expirationDate: parseOptionalDate(effExp),
                })
              }

              // Memorize 1->N split rule per (supplierId, cProd)
              if (line.saveMapping && resolvedSplits.length > 0) {
                const savedMap = await tx.supplierProductMap.upsert({
                  where: {
                    supplierId_supplierProductCode: {
                      supplierId: supplier.id,
                      supplierProductCode: line.cProd.trim(),
                    },
                  },
                  update: {
                    variantId: resolvedSplits[0].variantId,
                    conversionFactor: 1,
                    isSplit: true,
                    supplierProductName: line.xProd.trim(),
                    supplierUnit: line.uCom.trim().toUpperCase(),
                  },
                  create: {
                    supplierId: supplier.id,
                    supplierProductCode: line.cProd.trim(),
                    supplierProductName: line.xProd.trim(),
                    supplierUnit: line.uCom.trim().toUpperCase(),
                    variantId: resolvedSplits[0].variantId,
                    conversionFactor: 1,
                    isSplit: true,
                  },
                })
                if (
                  savedMap?.id &&
                  typeof (tx as any).supplierProductSplit?.deleteMany ===
                    'function'
                ) {
                  await tx.supplierProductSplit.deleteMany({
                    where: { productMapId: savedMap.id },
                  })
                  await tx.supplierProductSplit.createMany({
                    data: resolvedSplits.map((rs) => ({
                      productMapId: savedMap.id,
                      variantId: rs.variantId,
                      quantityPerPack: rs.quantityPerPack,
                      costSharePercent: rs.costSharePercent,
                    })),
                  })
                }
              }

              for (const rs of resolvedSplits) {
                const createdBatch = await tx.stockBatch.create({
                  data: {
                    variantId: rs.variantId,
                    unitId,
                    supplierId: supplier.id,
                    nfeAccessKey,
                    batchNumber: rs.batchNumber,
                    manufacturedAt: rs.manufacturedAt,
                    expirationDate: rs.expirationDate,
                    unitCost: rs.unitCost,
                    initialQuantity: rs.convertedQty,
                    currentQuantity: rs.convertedQty,
                    notes: `NF-e ${invoiceNumber.trim()} (Kit: ${line.xProd.trim()} • ${rs.costSharePercent}% do custo)`,
                  },
                })
                batchesCreated++

                await tx.transaction.create({
                  data: {
                    type: 'ENTRY',
                    date,
                    month: monthString,
                    value: rs.unitCost,
                    unitCost: rs.unitCost,
                    quantity: rs.convertedQty,
                    itemId: rs.itemId,
                    unitId,
                    sectorId: estoqueSector.id,
                    userId: currentUserId,
                    batchId,
                    movementId: movement.id,
                    variantId: rs.variantId,
                    stockBatchId: createdBatch.id,
                  },
                })

                summaryParts.push(
                  `${rs.convertedQty}x ${rs.itemName} (${rs.brandName}${rs.batchNumber ? ` • Lote ${rs.batchNumber}` : ''}) [Kit]`
                )
              }
              continue
            }

            // --- Mode B & C: Standard 1:1 or N->1 Grouped ---
            const { convertedQuantity, netUnitCost } =
              calculateConvertedUnitCost(
                line.vItemNet,
                line.qCom,
                line.conversionFactor
              )

            const resolvedTarget = await resolveTarget({
              variantId: line.variantId,
              existingItemId: line.existingItemId,
              newBrandName: line.newBrandName,
              createNewItem: line.createNewItem,
              xProd: line.xProd,
              cProd: line.cProd,
              ean: line.ean,
              ncm: line.ncm,
              fallbackUnitCost: netUnitCost,
              hasAnyExpiry: line.lots.some((l) => Boolean(l.expirationDate)),
            })
            const resolvedItemId = resolvedTarget.itemId
            const resolvedItemName = resolvedTarget.itemName
            const resolvedVariantId = resolvedTarget.variantId
            const resolvedBrandName = resolvedTarget.brandName

            // Save/update memorized Supplier -> Product mapping
            if (line.saveMapping) {
              const savedMap = await tx.supplierProductMap.upsert({
                where: {
                  supplierId_supplierProductCode: {
                    supplierId: supplier.id,
                    supplierProductCode: line.cProd.trim(),
                  },
                },
                update: {
                  variantId: resolvedVariantId,
                  conversionFactor: line.conversionFactor,
                  isSplit: false,
                  supplierProductName: line.xProd.trim(),
                  supplierUnit: line.uCom.trim().toUpperCase(),
                },
                create: {
                  supplierId: supplier.id,
                  supplierProductCode: line.cProd.trim(),
                  supplierProductName: line.xProd.trim(),
                  supplierUnit: line.uCom.trim().toUpperCase(),
                  variantId: resolvedVariantId,
                  conversionFactor: line.conversionFactor,
                  isSplit: false,
                },
              })
              if (
                savedMap?.id &&
                typeof (tx as any).supplierProductSplit?.deleteMany ===
                  'function'
              ) {
                await tx.supplierProductSplit.deleteMany({
                  where: { productMapId: savedMap.id },
                })
              }
            }

            // Defer creation if grouped (N->1)
            const trimmedGroupKey = line.groupKey?.trim()
            if (trimmedGroupKey) {
              const existingGroup = groupedByKey.get(trimmedGroupKey)
              if (existingGroup) {
                existingGroup.totalConvertedQty += convertedQuantity
                existingGroup.totalNetCost += line.vItemNet
                existingGroup.lots.push(...line.lots)
                existingGroup.cProds.push(line.cProd.trim())
              } else {
                groupedByKey.set(trimmedGroupKey, {
                  resolvedItemId,
                  resolvedItemName,
                  resolvedVariantId,
                  resolvedBrandName,
                  totalConvertedQty: convertedQuantity,
                  totalNetCost: line.vItemNet,
                  lots: [...line.lots],
                  cProds: [line.cProd.trim()],
                })
              }
              continue
            }

            // Create StockBatch(es) & Transaction(s)
            if (line.lots.length > 0) {
              let remainingQty = convertedQuantity
              const totalLotRawQty = line.lots.reduce(
                (s, l) => s + l.quantity,
                0
              )

              for (let idx = 0; idx < line.lots.length; idx++) {
                const lot = line.lots[idx]
                const isLast = idx === line.lots.length - 1
                const lotConvertedQty = isLast
                  ? Math.max(1, remainingQty)
                  : Math.max(
                      1,
                      Math.round(
                        totalLotRawQty > 0
                          ? (lot.quantity / totalLotRawQty) * convertedQuantity
                          : lot.quantity * line.conversionFactor
                      )
                    )
                remainingQty = Math.max(0, remainingQty - lotConvertedQty)

                const createdBatch = await tx.stockBatch.create({
                  data: {
                    variantId: resolvedVariantId,
                    unitId,
                    supplierId: supplier.id,
                    nfeAccessKey,
                    batchNumber: lot.batchNumber?.trim() || null,
                    manufacturedAt: parseOptionalDate(lot.manufacturedAt),
                    expirationDate: parseOptionalDate(lot.expirationDate),
                    unitCost: Number(netUnitCost.toFixed(4)),
                    initialQuantity: lotConvertedQty,
                    currentQuantity: lotConvertedQty,
                    notes: `NF-e ${invoiceNumber.trim()}`,
                  },
                })
                batchesCreated++

                await tx.transaction.create({
                  data: {
                    type: 'ENTRY',
                    date,
                    month: monthString,
                    value: Number(netUnitCost.toFixed(4)),
                    unitCost: Number(netUnitCost.toFixed(4)),
                    quantity: lotConvertedQty,
                    itemId: resolvedItemId,
                    unitId,
                    sectorId: estoqueSector.id,
                    userId: currentUserId,
                    batchId,
                    movementId: movement.id,
                    variantId: resolvedVariantId,
                    stockBatchId: createdBatch.id,
                  },
                })

                summaryParts.push(
                  `${lotConvertedQty}x ${resolvedItemName} (${resolvedBrandName}${createdBatch.batchNumber ? ` • Lote ${createdBatch.batchNumber}` : ''})`
                )
              }
            } else {
              const createdBatch = await tx.stockBatch.create({
                data: {
                  variantId: resolvedVariantId,
                  unitId,
                  supplierId: supplier.id,
                  nfeAccessKey,
                  batchNumber: null,
                  manufacturedAt: null,
                  expirationDate: null,
                  unitCost: Number(netUnitCost.toFixed(4)),
                  initialQuantity: convertedQuantity,
                  currentQuantity: convertedQuantity,
                  notes: `NF-e ${invoiceNumber.trim()}`,
                },
              })
              batchesCreated++

              await tx.transaction.create({
                data: {
                  type: 'ENTRY',
                  date,
                  month: monthString,
                  value: Number(netUnitCost.toFixed(4)),
                  unitCost: Number(netUnitCost.toFixed(4)),
                  quantity: convertedQuantity,
                  itemId: resolvedItemId,
                  unitId,
                  sectorId: estoqueSector.id,
                  userId: currentUserId,
                  batchId,
                  movementId: movement.id,
                  variantId: resolvedVariantId,
                  stockBatchId: createdBatch.id,
                },
              })

              summaryParts.push(
                `${convertedQuantity}x ${resolvedItemName} (${resolvedBrandName})`
              )
            }
          }

          // Finalize N->1 grouped batches (earliest expiration/lot + weighted avg unit cost)
          for (const [groupKey, grp] of groupedByKey.entries()) {
            const earliest = pickEarliestLot(grp.lots)
            const avgUnitCost = Number(
              (grp.totalNetCost / Math.max(1, grp.totalConvertedQty)).toFixed(4)
            )
            const createdBatch = await tx.stockBatch.create({
              data: {
                variantId: grp.resolvedVariantId,
                unitId,
                supplierId: supplier.id,
                nfeAccessKey,
                batchNumber: earliest?.batchNumber?.trim() || null,
                manufacturedAt: parseOptionalDate(earliest?.manufacturedAt),
                expirationDate: parseOptionalDate(earliest?.expirationDate),
                unitCost: avgUnitCost,
                initialQuantity: grp.totalConvertedQty,
                currentQuantity: grp.totalConvertedQty,
                notes: `NF-e ${invoiceNumber.trim()} (Agrupado ${groupKey}: ${grp.cProds.join(', ')})`,
              },
            })
            batchesCreated++

            await tx.transaction.create({
              data: {
                type: 'ENTRY',
                date,
                month: monthString,
                value: avgUnitCost,
                unitCost: avgUnitCost,
                quantity: grp.totalConvertedQty,
                itemId: grp.resolvedItemId,
                unitId,
                sectorId: estoqueSector.id,
                userId: currentUserId,
                batchId,
                movementId: movement.id,
                variantId: grp.resolvedVariantId,
                stockBatchId: createdBatch.id,
              },
            })

            summaryParts.push(
              `${grp.totalConvertedQty}x ${grp.resolvedItemName} (${grp.resolvedBrandName}${createdBatch.batchNumber ? ` • Lote ${createdBatch.batchNumber}` : ''}) [Agrupado]`
            )
          }

          // Link matching SEFAZ Inbox document (if present) as IMPORTED automatically
          if (
            typeof (tx as any).sefazInboxDocument?.updateMany === 'function'
          ) {
            await tx.sefazInboxDocument.updateMany({
              where: { accessKey: nfeAccessKey },
              data: {
                inboxStatus: 'IMPORTED',
                importedMovementId: movement.id,
              },
            })
          }

          await logAction({
            userId: currentUserId,
            action: 'CREATE',
            resource: 'STOCK_MOVEMENT',
            resourceId: movement.id,
            details: `Importou XML NF-e ${invoiceNumber.trim()} (${code}) do fornecedor ${supplier.tradeName || supplier.legalName} na unidade ${unit.name}: ${summaryParts.join(', ')}`,
            tx,
          })

          return {
            movementId: movement.id,
            code,
            supplierId: supplier.id,
            batchesCreated,
          }
        })

        return reply.status(201).send(result)
      }
    )
}
