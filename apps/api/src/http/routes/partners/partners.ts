import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { type Permission, hasAnyPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

const partnerResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  document: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  defaultMarkupPercent: z.number(),
  notes: z.string().nullable(),
  active: z.boolean(),
  movementsCount: z.number().int(),
  createdAt: z.date(),
})

export async function partnersRoutes(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/partners',
      {
        schema: {
          tags: ['partners'],
          summary: 'List active partners/conveniados with default markup %',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            search: z.string().optional(),
          }),
          response: {
            200: z.object({
              partners: z.array(partnerResponseSchema),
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
            ['transactions:manage', 'items:manage', 'reports:view']
          )
        ) {
          throw new UnauthorizedError(
            'Você não tem permissão para consultar conveniados.'
          )
        }

        const term = request.query.search?.trim()

        const partners = await prisma.partner.findMany({
          where: {
            active: true,
            ...(term
              ? {
                  OR: [
                    { name: { contains: term, mode: 'insensitive' } },
                    { document: { contains: term, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          include: {
            _count: { select: { movements: true } },
          },
          orderBy: { name: 'asc' },
        })

        return reply.status(200).send({
          partners: partners.map((p) => ({
            id: p.id,
            name: p.name,
            document: p.document,
            phone: p.phone,
            email: p.email,
            defaultMarkupPercent: p.defaultMarkupPercent,
            notes: p.notes,
            active: p.active,
            movementsCount: p._count.movements,
            createdAt: p.createdAt,
          })),
        })
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/partners',
      {
        schema: {
          tags: ['partners'],
          summary: 'Create a partner/conveniado with default markup percentage',
          security: [{ bearerAuth: [] }],
          body: z.object({
            name: z.string().min(2, 'Informe o nome do conveniado.'),
            document: z.string().nullable().optional(),
            phone: z.string().nullable().optional(),
            email: z.string().nullable().optional(),
            defaultMarkupPercent: z.number().min(0).max(1000).default(0),
            notes: z.string().nullable().optional(),
          }),
          response: {
            201: z.object({
              partner: z.object({
                id: z.string().uuid(),
                name: z.string(),
                document: z.string().nullable(),
                phone: z.string().nullable(),
                email: z.string().nullable(),
                defaultMarkupPercent: z.number(),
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
            'Você não tem permissão para cadastrar conveniados.'
          )
        }

        const partner = await prisma.partner.create({
          data: {
            name: request.body.name.trim(),
            document: request.body.document?.trim() || null,
            phone: request.body.phone?.trim() || null,
            email: request.body.email?.trim() || null,
            defaultMarkupPercent: request.body.defaultMarkupPercent ?? 0,
            notes: request.body.notes?.trim() || null,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'CREATE',
          resource: 'PARTNER',
          resourceId: partner.id,
          details: `Cadastrou conveniado "${partner.name}" (margem padrão: ${partner.defaultMarkupPercent}%)`,
        })

        return reply.status(201).send({ partner })
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .put(
      '/partners/:id',
      {
        schema: {
          tags: ['partners'],
          summary: 'Update a partner/conveniado',
          security: [{ bearerAuth: [] }],
          params: z.object({ id: z.string().uuid() }),
          body: z.object({
            name: z.string().min(2).optional(),
            document: z.string().nullable().optional(),
            phone: z.string().nullable().optional(),
            email: z.string().nullable().optional(),
            defaultMarkupPercent: z.number().min(0).max(1000).optional(),
            notes: z.string().nullable().optional(),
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
            'Você não tem permissão para editar conveniados.'
          )
        }

        const existing = await prisma.partner.findUnique({
          where: { id: request.params.id },
        })
        if (!existing) {
          throw new ResourceNotFoundError('Conveniado não encontrado.')
        }

        await prisma.partner.update({
          where: { id: existing.id },
          data: {
            name: request.body.name?.trim() ?? existing.name,
            document:
              request.body.document !== undefined
                ? request.body.document?.trim() || null
                : existing.document,
            phone:
              request.body.phone !== undefined
                ? request.body.phone?.trim() || null
                : existing.phone,
            email:
              request.body.email !== undefined
                ? request.body.email?.trim() || null
                : existing.email,
            defaultMarkupPercent:
              request.body.defaultMarkupPercent ??
              existing.defaultMarkupPercent,
            notes:
              request.body.notes !== undefined
                ? request.body.notes?.trim() || null
                : existing.notes,
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'UPDATE',
          resource: 'PARTNER',
          resourceId: existing.id,
          details: `Atualizou conveniado "${request.body.name?.trim() ?? existing.name}"`,
        })

        return reply.status(204).send(null)
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .delete(
      '/partners/:id',
      {
        schema: {
          tags: ['partners'],
          summary: 'Deactivate a partner/conveniado',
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
            ['items:manage', 'transactions:manage']
          )
        ) {
          throw new UnauthorizedError()
        }

        const existing = await prisma.partner.findUnique({
          where: { id: request.params.id },
        })
        if (!existing) {
          throw new ResourceNotFoundError('Conveniado não encontrado.')
        }

        await prisma.partner.update({
          where: { id: existing.id },
          data: { active: false },
        })

        await logAction({
          userId: currentUserId,
          action: 'DELETE',
          resource: 'PARTNER',
          resourceId: existing.id,
          details: `Desativou conveniado "${existing.name}"`,
        })

        return reply.status(204).send(null)
      }
    )
}
