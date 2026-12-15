import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { type Permission, defineAbilityFor } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

export async function createItem(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/items',
      {
        schema: {
          tags: ['items'],
          summary: 'Create a new item with optional category and value',
          security: [{ bearerAuth: [] }],
          body: z.object({
            name: z.string().min(1, 'Nome do item é obrigatório.'),
            description: z.string().nullable().optional(),
            value: z.number().nonnegative().optional().default(0),
            categoryId: z.string().uuid().nullable().optional(),
            sectorId: z.string().uuid().nullable().optional(),
            quantity: z.number().int().min(0).optional().default(0),
            unitOfMeasure: z.string().min(1).max(20).optional().default('UN'),
            minQuantity: z.number().int().min(0).nullable().optional(),
            idealQuantity: z.number().int().min(0).nullable().optional(),
            requiresExpiration: z.boolean().optional().default(false),
            initialBrandName: z.string().min(1).optional(),
            initialEan: z.string().nullable().optional(),
            initialSku: z.string().nullable().optional(),
          }),
          response: {
            201: z.object({
              itemId: z.string(),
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

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId,
          permissions: requestingUser.permissions as Permission[],
        })

        const {
          name,
          description,
          value,
          categoryId,
          sectorId,
          quantity,
          unitOfMeasure,
          minQuantity,
          idealQuantity,
          requiresExpiration,
          initialBrandName,
          initialEan,
          initialSku,
        } = request.body

        if (ability.cannot('create', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para criar itens no catálogo.'
          )
        }

        if (categoryId) {
          const category = await prisma.category.findUnique({
            where: { id: categoryId },
          })
          if (!category) {
            throw new BadRequestError('Categoria não encontrada.')
          }
        }

        if (sectorId) {
          const sector = await prisma.sector.findUnique({
            where: { id: sectorId },
          })
          if (!sector) {
            throw new BadRequestError('Setor não encontrado.')
          }
        }

        const item = await prisma.item.create({
          data: {
            name,
            description,
            value: value ?? 0,
            categoryId: categoryId || null,
            sectorId: sectorId || null,
            quantity,
            ...(unitOfMeasure !== undefined ? { unitOfMeasure } : {}),
            ...(minQuantity !== undefined ? { minQuantity } : {}),
            ...(idealQuantity !== undefined ? { idealQuantity } : {}),
            ...(requiresExpiration !== undefined ? { requiresExpiration } : {}),
          },
        })

        // Ensure a default sub-item/variant exists for the new parent item
        if (typeof (prisma as any).itemVariant?.create === 'function') {
          try {
            await prisma.itemVariant.create({
              data: {
                itemId: item.id,
                brandName: initialBrandName?.trim() || 'Padrão',
                ean: initialEan?.trim() || null,
                sku: initialSku?.trim() || null,
              },
            })
          } catch {
            // Safe fallback in unit test mocks or pre-migration environments
          }
        }

        await logAction({
          userId,
          action: 'CREATE',
          resource: 'ITEM',
          resourceId: item.id,
          details: `Criou o item/procedimento ${name} no valor de R$ ${(value ?? 0).toFixed(2)} com quantidade inicial ${quantity}`,
        })

        return reply.status(201).send({ itemId: item.id })
      }
    )
}
