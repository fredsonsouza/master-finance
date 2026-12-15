import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { normalizeCnpj } from '@/utils/nfe-parser'
import { type Permission, hasAnyPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

const supplierSummarySchema = z.object({
  id: z.string().uuid(),
  cnpj: z.string(),
  legalName: z.string(),
  tradeName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  notes: z.string().nullable(),
  active: z.boolean(),
  mappedProductsCount: z.number().int(),
  batchesCount: z.number().int(),
  movementsCount: z.number().int(),
  createdAt: z.date(),
})

export async function suppliersRoutes(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/suppliers',
      {
        schema: {
          tags: ['suppliers'],
          summary: 'List active inventory suppliers with purchase counts',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            search: z.string().optional(),
          }),
          response: {
            200: z.object({
              suppliers: z.array(supplierSummarySchema),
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

        if (
          !hasAnyPermission(
            {
              role: requestingUser.role,
              permissions: requestingUser.permissions as Permission[],
            },
            ['transactions:manage', 'items:manage']
          )
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para visualizar fornecedores.'
          )
        }

        const term = request.query.search?.trim()
        const digits = term ? term.replace(/\D/g, '') : ''

        const suppliers = await prisma.supplier.findMany({
          where: {
            active: true,
            ...(term
              ? {
                  OR: [
                    { legalName: { contains: term, mode: 'insensitive' } },
                    { tradeName: { contains: term, mode: 'insensitive' } },
                    ...(digits ? [{ cnpj: { contains: digits } }] : []),
                  ],
                }
              : {}),
          },
          include: {
            _count: {
              select: {
                productMaps: true,
                batches: true,
                movements: true,
              },
            },
          },
          orderBy: { legalName: 'asc' },
        })

        return reply.status(200).send({
          suppliers: suppliers.map((s) => ({
            id: s.id,
            cnpj: s.cnpj,
            legalName: s.legalName,
            tradeName: s.tradeName,
            phone: s.phone,
            email: s.email,
            city: s.city,
            state: s.state,
            notes: s.notes,
            active: s.active,
            mappedProductsCount: s._count.productMaps,
            batchesCount: s._count.batches,
            movementsCount: s._count.movements,
            createdAt: s.createdAt,
          })),
        })
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/suppliers',
      {
        schema: {
          tags: ['suppliers'],
          summary: 'Create a new supplier (by CNPJ)',
          security: [{ bearerAuth: [] }],
          body: z.object({
            cnpj: z.string().min(11, 'Informe um CNPJ ou CPF válido.'),
            legalName: z.string().min(2, 'Informe a razão social.'),
            tradeName: z.string().nullable().optional(),
            phone: z.string().nullable().optional(),
            email: z.string().nullable().optional(),
            city: z.string().nullable().optional(),
            state: z.string().max(2).nullable().optional(),
            notes: z.string().nullable().optional(),
          }),
          response: {
            201: z.object({
              supplier: z.object({
                id: z.string().uuid(),
                cnpj: z.string(),
                legalName: z.string(),
                tradeName: z.string().nullable(),
                phone: z.string().nullable(),
                email: z.string().nullable(),
                city: z.string().nullable(),
                state: z.string().nullable(),
                notes: z.string().nullable(),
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

        if (
          !hasAnyPermission(
            {
              role: requestingUser.role,
              permissions: requestingUser.permissions as Permission[],
            },
            ['transactions:manage', 'items:manage']
          )
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para cadastrar fornecedores.'
          )
        }

        const cnpj = normalizeCnpj(request.body.cnpj)
        if (cnpj.length !== 14 && cnpj.length !== 11) {
          throw new BadRequestError(
            'CNPJ/CPF inválido. Informe 14 dígitos para CNPJ ou 11 para CPF.'
          )
        }

        const existing = await prisma.supplier.findUnique({ where: { cnpj } })
        if (existing) {
          if (!existing.active) {
            const reactivated = await prisma.supplier.update({
              where: { id: existing.id },
              data: {
                active: true,
                legalName: request.body.legalName.trim(),
                tradeName: request.body.tradeName?.trim() || existing.tradeName,
                phone: request.body.phone?.trim() || existing.phone,
                email: request.body.email?.trim() || existing.email,
                city: request.body.city?.trim() || existing.city,
                state:
                  request.body.state?.trim().toUpperCase() || existing.state,
                notes: request.body.notes?.trim() || existing.notes,
              },
            })
            return reply.status(201).send({ supplier: reactivated })
          }
          throw new BadRequestError(
            `Já existe um fornecedor cadastrado com o documento ${cnpj}.`
          )
        }

        const supplier = await prisma.supplier.create({
          data: {
            cnpj,
            legalName: request.body.legalName.trim(),
            tradeName: request.body.tradeName?.trim() || null,
            phone: request.body.phone?.trim() || null,
            email: request.body.email?.trim() || null,
            city: request.body.city?.trim() || null,
            state: request.body.state?.trim().toUpperCase() || null,
            notes: request.body.notes?.trim() || null,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'CREATE',
          resource: 'SUPPLIER',
          resourceId: supplier.id,
          details: `Cadastrou fornecedor "${supplier.legalName}" (CNPJ: ${supplier.cnpj})`,
        })

        return reply.status(201).send({ supplier })
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .put(
      '/suppliers/:id',
      {
        schema: {
          tags: ['suppliers'],
          summary: 'Update supplier details',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            legalName: z.string().min(2).optional(),
            tradeName: z.string().nullable().optional(),
            phone: z.string().nullable().optional(),
            email: z.string().nullable().optional(),
            city: z.string().nullable().optional(),
            state: z.string().max(2).nullable().optional(),
            notes: z.string().nullable().optional(),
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

        if (
          !hasAnyPermission(
            {
              role: requestingUser.role,
              permissions: requestingUser.permissions as Permission[],
            },
            ['transactions:manage', 'items:manage']
          )
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para editar fornecedores.'
          )
        }

        const existing = await prisma.supplier.findUnique({
          where: { id: request.params.id },
        })
        if (!existing) {
          throw new ResourceNotFoundError('Fornecedor não encontrado.')
        }

        await prisma.supplier.update({
          where: { id: existing.id },
          data: {
            legalName: request.body.legalName?.trim() ?? existing.legalName,
            tradeName:
              request.body.tradeName !== undefined
                ? request.body.tradeName?.trim() || null
                : existing.tradeName,
            phone:
              request.body.phone !== undefined
                ? request.body.phone?.trim() || null
                : existing.phone,
            email:
              request.body.email !== undefined
                ? request.body.email?.trim() || null
                : existing.email,
            city:
              request.body.city !== undefined
                ? request.body.city?.trim() || null
                : existing.city,
            state:
              request.body.state !== undefined
                ? request.body.state?.trim().toUpperCase() || null
                : existing.state,
            notes:
              request.body.notes !== undefined
                ? request.body.notes?.trim() || null
                : existing.notes,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'SUPPLIER',
          resourceId: existing.id,
          details: `Atualizou fornecedor "${request.body.legalName?.trim() ?? existing.legalName}"`,
        })

        return reply.status(204).send(null)
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .delete(
      '/suppliers/:id',
      {
        schema: {
          tags: ['suppliers'],
          summary: 'Deactivate a supplier',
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

        if (
          !hasAnyPermission(
            {
              role: requestingUser.role,
              permissions: requestingUser.permissions as Permission[],
            },
            ['items:manage']
          )
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para remover fornecedores.'
          )
        }

        const existing = await prisma.supplier.findUnique({
          where: { id: request.params.id },
        })
        if (!existing) {
          throw new ResourceNotFoundError('Fornecedor não encontrado.')
        }

        await prisma.supplier.update({
          where: { id: existing.id },
          data: { active: false },
        })

        await logAction({
          userId: currentUserId,
          action: 'DELETE',
          resource: 'SUPPLIER',
          resourceId: existing.id,
          details: `Desativou fornecedor "${existing.legalName}"`,
        })

        return reply.status(204).send(null)
      }
    )

  // Items supplied by a supplier (CNPJ) + purchase & cost history
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/suppliers/:id/items',
      {
        schema: {
          tags: ['suppliers'],
          summary:
            'List memorized product mappings and purchase/cost history for a supplier',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          response: {
            200: z.object({
              supplier: z.object({
                id: z.string().uuid(),
                cnpj: z.string(),
                legalName: z.string(),
                tradeName: z.string().nullable(),
                phone: z.string().nullable(),
                email: z.string().nullable(),
                city: z.string().nullable(),
                state: z.string().nullable(),
              }),
              mappedProducts: z.array(
                z.object({
                  id: z.string().uuid(),
                  supplierProductCode: z.string(),
                  supplierProductName: z.string().nullable(),
                  supplierUnit: z.string().nullable(),
                  conversionFactor: z.number(),
                  variantId: z.string().uuid(),
                  brandName: z.string(),
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  unitOfMeasure: z.string(),
                  updatedAt: z.date(),
                })
              ),
              purchaseHistory: z.array(
                z.object({
                  batchId: z.string().uuid(),
                  itemId: z.string().uuid(),
                  itemName: z.string(),
                  unitOfMeasure: z.string(),
                  brandName: z.string(),
                  unitName: z.string(),
                  batchNumber: z.string().nullable(),
                  expirationDate: z.date().nullable(),
                  initialQuantity: z.number().int(),
                  currentQuantity: z.number().int(),
                  unitCost: z.number(),
                  totalCost: z.number(),
                  nfeAccessKey: z.string().nullable(),
                  createdAt: z.date(),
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

        if (
          !hasAnyPermission(
            {
              role: requestingUser.role,
              permissions: requestingUser.permissions as Permission[],
            },
            ['transactions:manage', 'items:manage']
          )
        ) {
          throw new UnauthorizedError()
        }

        const supplier = await prisma.supplier.findUnique({
          where: { id: request.params.id },
          include: {
            productMaps: {
              orderBy: { updatedAt: 'desc' },
              include: {
                variant: {
                  include: {
                    item: {
                      select: { id: true, name: true, unitOfMeasure: true },
                    },
                  },
                },
              },
            },
            batches: {
              orderBy: { createdAt: 'desc' },
              take: 100,
              include: {
                unit: { select: { name: true } },
                variant: {
                  include: {
                    item: {
                      select: { id: true, name: true, unitOfMeasure: true },
                    },
                  },
                },
              },
            },
          },
        })

        if (!supplier) {
          throw new ResourceNotFoundError('Fornecedor não encontrado.')
        }

        return reply.status(200).send({
          supplier: {
            id: supplier.id,
            cnpj: supplier.cnpj,
            legalName: supplier.legalName,
            tradeName: supplier.tradeName,
            phone: supplier.phone,
            email: supplier.email,
            city: supplier.city,
            state: supplier.state,
          },
          mappedProducts: supplier.productMaps.map((m) => ({
            id: m.id,
            supplierProductCode: m.supplierProductCode,
            supplierProductName: m.supplierProductName,
            supplierUnit: m.supplierUnit,
            conversionFactor: m.conversionFactor,
            variantId: m.variantId,
            brandName: m.variant.brandName,
            itemId: m.variant.item.id,
            itemName: m.variant.item.name,
            unitOfMeasure: m.variant.item.unitOfMeasure,
            updatedAt: m.updatedAt,
          })),
          purchaseHistory: supplier.batches.map((b) => ({
            batchId: b.id,
            itemId: b.variant.item.id,
            itemName: b.variant.item.name,
            unitOfMeasure: b.variant.item.unitOfMeasure,
            brandName: b.variant.brandName,
            unitName: b.unit.name,
            batchNumber: b.batchNumber,
            expirationDate: b.expirationDate,
            initialQuantity: b.initialQuantity,
            currentQuantity: b.currentQuantity,
            unitCost: b.unitCost,
            totalCost: Number((b.unitCost * b.initialQuantity).toFixed(2)),
            nfeAccessKey: b.nfeAccessKey,
            createdAt: b.createdAt,
          })),
        })
      }
    )
}
