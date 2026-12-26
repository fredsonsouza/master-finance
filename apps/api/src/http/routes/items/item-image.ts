import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { parseAndValidateItemImage } from '@/utils/item-image'
import { type Permission, defineAbilityFor } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

export async function itemImageRoutes(app: FastifyInstance) {
  // Upload, replace or remove parent item photo
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/items/:id/image',
      {
        bodyLimit: 1_048_576, // 1 MB JSON payload limit
        schema: {
          tags: ['items'],
          summary: 'Upload, replace or remove a parent item image',
          security: [{ bearerAuth: [] }],
          params: z.object({
            id: z.string().uuid(),
          }),
          body: z.object({
            imageDataUrl: z.string().nullable(),
          }),
          response: {
            200: z.object({
              itemId: z.string().uuid(),
              hasImage: z.boolean(),
              imageUpdatedAt: z.date().nullable(),
              sizeBytes: z.number().int().nullable(),
            }),
          },
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const { id } = request.params
        const { imageDataUrl } = request.body

        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
        })

        if (!requestingUser) {
          throw new UnauthorizedError()
        }

        const ability = defineAbilityFor({
          id: requestingUser.id,
          role: requestingUser.role,
          unitId: requestingUser.unitId ?? undefined,
          permissions: requestingUser.permissions as Permission[],
        })

        if (ability.cannot('update', 'Item')) {
          throw new UnauthorizedError(
            'Você não tem permissão para alterar a foto de itens do catálogo.'
          )
        }

        const existingItem = await prisma.item.findUnique({
          where: { id },
          select: { id: true, name: true },
        })

        if (!existingItem) {
          throw new ResourceNotFoundError('Item não encontrado.')
        }

        const parsed = parseAndValidateItemImage(imageDataUrl)

        if (!parsed) {
          await prisma.itemImage.deleteMany({
            where: { itemId: id },
          })

          await logAction({
            userId: currentUserId,
            action: 'UPDATE',
            resource: 'ITEM',
            resourceId: id,
            details: `Removeu a foto do item "${existingItem.name}"`,
          })

          return reply.status(200).send({
            itemId: id,
            hasImage: false,
            imageUpdatedAt: null,
            sizeBytes: null,
          })
        }

        const saved = await prisma.itemImage.upsert({
          where: { itemId: id },
          create: {
            itemId: id,
            mimeType: parsed.mimeType,
            data: new Uint8Array(parsed.data),
            sizeBytes: parsed.sizeBytes,
          },
          update: {
            mimeType: parsed.mimeType,
            data: new Uint8Array(parsed.data),
            sizeBytes: parsed.sizeBytes,
          },
          select: {
            updatedAt: true,
            sizeBytes: true,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'ITEM',
          resourceId: id,
          details: `Atualizou a foto do item "${existingItem.name}" (${Math.round(parsed.sizeBytes / 1024)} KB)`,
        })

        return reply.status(200).send({
          itemId: id,
          hasImage: true,
          imageUpdatedAt: saved.updatedAt,
          sizeBytes: saved.sizeBytes,
        })
      }
    )

  // Serve raw binary image for authenticated users (cacheable with ?v=timestamp)
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/items/:id/image',
      {
        schema: {
          tags: ['items'],
          summary: 'Get binary image of a parent item',
          security: [{ bearerAuth: [] }],
          params: z.object({
            id: z.string().uuid(),
          }),
          querystring: z.object({
            v: z.string().optional(),
          }),
        },
      },
      async (request, reply) => {
        const currentUserId = await request.getCurrentUserId()
        const { id } = request.params
        const { v } = request.query

        const requestingUser = await prisma.user.findUnique({
          where: { id: currentUserId },
          select: { id: true },
        })

        if (!requestingUser) {
          throw new UnauthorizedError()
        }

        const image = await prisma.itemImage.findUnique({
          where: { itemId: id },
          select: {
            mimeType: true,
            data: true,
            updatedAt: true,
          },
        })

        if (!image) {
          throw new ResourceNotFoundError('Imagem do item não encontrada.')
        }

        const etag = `"${id}-${image.updatedAt.getTime()}"`
        if (request.headers['if-none-match'] === etag) {
          return reply.status(304).send()
        }

        const cacheControl = v
          ? 'private, max-age=31536000, immutable'
          : 'private, max-age=300'

        return reply
          .header('Content-Type', image.mimeType)
          .header('Cache-Control', cacheControl)
          .header('ETag', etag)
          .header('X-Content-Type-Options', 'nosniff')
          .status(200)
          .send(Buffer.from(image.data))
      }
    )
}
