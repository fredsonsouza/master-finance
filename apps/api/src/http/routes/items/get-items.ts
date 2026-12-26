import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { UnauthorizedError } from '../_errors/unauthorized-error'

export async function getItems(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/items',
      {
        schema: {
          tags: ['items'],
          summary: 'Get all items with search, filtering and pagination',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            search: z.string().optional(),
            categoryId: z.string().uuid().optional(),
            sectorId: z.string().uuid().optional(),
            active: z.enum(['true', 'false', 'all']).default('all'),
            page: z.coerce.number().int().min(1).default(1),
            perPage: z.coerce.number().int().min(1).max(5000).default(20),
          }),
          response: {
            200: z.object({
              items: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
                  description: z.string().nullable(),
                  value: z.number().default(0),
                  quantity: z.number().int(),
                  unitOfMeasure: z.string().optional().default('UN'),
                  minQuantity: z.number().int().nullable().optional(),
                  idealQuantity: z.number().int().nullable().optional(),
                  requiresExpiration: z.boolean().optional().default(false),
                  active: z.boolean().optional().default(true),
                  isKit: z.boolean().optional().default(false),
                  hasImage: z.boolean().optional().default(false),
                  imageUpdatedAt: z.date().nullable().optional(),
                  categoryId: z.string().uuid().nullable().optional(),
                  sectorId: z.string().uuid().nullable().optional(),
                  createdAt: z.date(),
                  updatedAt: z.date(),
                  variants: z
                    .array(
                      z.object({
                        id: z.string().uuid(),
                        brandName: z.string(),
                        sku: z.string().nullable(),
                        ean: z.string().nullable(),
                        ncm: z.string().nullable(),
                        active: z.boolean(),
                      })
                    )
                    .optional(),
                  category: z
                    .object({
                      id: z.string().uuid(),
                      name: z.string(),
                    })
                    .nullable()
                    .optional(),
                  sector: z
                    .object({
                      id: z.string().uuid(),
                      name: z.string(),
                    })
                    .nullable()
                    .optional(),
                })
              ),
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
        const userId = await request.getCurrentUserId()
        const requestingUser = await prisma.user.findUnique({
          where: { id: userId },
        })

        if (!requestingUser) {
          throw new UnauthorizedError()
        }

        const { search, categoryId, sectorId, active, page, perPage } =
          request.query

        let items: any[] = []
        let totalCount = 0
        let totalPages = 1

        const where = {
          categoryId: categoryId || undefined,
          sectorId: sectorId || undefined,
          ...(active === 'true'
            ? { active: true }
            : active === 'false'
              ? { active: false }
              : {}),
          OR: search?.trim()
            ? [
                {
                  name: {
                    contains: search.trim(),
                    mode: 'insensitive' as const,
                  },
                },
                {
                  description: {
                    contains: search.trim(),
                    mode: 'insensitive' as const,
                  },
                },
                {
                  variants: {
                    some: {
                      active: true,
                      OR: [
                        {
                          brandName: {
                            contains: search.trim(),
                            mode: 'insensitive' as const,
                          },
                        },
                        {
                          ean: {
                            contains: search.trim(),
                            mode: 'insensitive' as const,
                          },
                        },
                        {
                          sku: {
                            contains: search.trim(),
                            mode: 'insensitive' as const,
                          },
                        },
                      ],
                    },
                  },
                },
              ]
            : undefined,
        }

        try {
          totalCount = await prisma.item.count({ where })
          totalPages = Math.ceil(totalCount / perPage) || 1

          items = await prisma.item.findMany({
            where,
            skip: (page - 1) * perPage,
            take: perPage,
            include: {
              category: true,
              sector: true,
              image: {
                select: {
                  updatedAt: true,
                },
              },
              variants: {
                where: { active: true },
                orderBy: { brandName: 'asc' },
                select: {
                  id: true,
                  brandName: true,
                  sku: true,
                  ean: true,
                  ncm: true,
                  active: true,
                },
              },
            },
            orderBy: {
              createdAt: 'desc',
            },
          })

          items = items.map((item) => {
            const { image, ...rest } = item
            return {
              ...rest,
              hasImage: Boolean(image),
              imageUpdatedAt: image?.updatedAt ?? null,
            }
          })
        } catch (dbError) {
          // Fallback if category table/column is not yet migrated in database
          const fallbackWhere = {
            sectorId: sectorId || undefined,
            OR: search?.trim()
              ? [
                  {
                    name: {
                      contains: search.trim(),
                      mode: 'insensitive' as const,
                    },
                  },
                  {
                    description: {
                      contains: search.trim(),
                      mode: 'insensitive' as const,
                    },
                  },
                ]
              : undefined,
          }
          totalCount = await prisma.item.count({ where: fallbackWhere })
          totalPages = Math.ceil(totalCount / perPage) || 1

          const rawItems = await prisma.item.findMany({
            where: fallbackWhere,
            skip: (page - 1) * perPage,
            take: perPage,
            include: {
              sector: true,
            },
            orderBy: {
              createdAt: 'desc',
            },
          })

          items = rawItems.map((item) => ({
            ...item,
            value: (item as any).value ?? 0,
            categoryId: null,
            category: null,
          }))
        }

        return reply.status(200).send({
          items,
          pagination: {
            page,
            perPage,
            totalCount,
            totalPages,
          },
        })
      }
    )
}
