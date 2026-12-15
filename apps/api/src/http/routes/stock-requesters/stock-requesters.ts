import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { type Permission, hasAnyPermission, hasPermission } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

export async function stockRequestersRoutes(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/stock-requesters',
      {
        schema: {
          tags: ['transactions'],
          summary:
            'List third-party stock requesters and internal unit users for exit attribution',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            unitId: z.string().uuid().optional(),
            search: z.string().optional(),
          }),
          response: {
            200: z.object({
              thirdParties: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
                  document: z.string().nullable(),
                  phone: z.string().nullable(),
                  notes: z.string().nullable(),
                  unitId: z.string().uuid().nullable(),
                  unit: z
                    .object({
                      id: z.string().uuid(),
                      name: z.string(),
                    })
                    .nullable(),
                })
              ),
              internalUsers: z.array(
                z.object({
                  id: z.string().uuid(),
                  name: z.string(),
                  unitId: z.string().uuid().nullable(),
                  unitName: z.string().nullable(),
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
          throw new UnauthorizedError(
            'Você não tem permissão para consultar solicitantes do estoque.'
          )
        }

        let { unitId } = request.query
        const search = request.query.search?.trim()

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

        const [thirdParties, rawUsers] = await Promise.all([
          prisma.stockRequester.findMany({
            where: {
              active: true,
              ...(unitId ? { OR: [{ unitId }, { unitId: null }] } : {}),
              ...(search
                ? { name: { contains: search, mode: 'insensitive' } }
                : {}),
            },
            include: {
              unit: { select: { id: true, name: true } },
            },
            orderBy: { name: 'asc' },
          }),
          prisma.user.findMany({
            where: {
              ...(unitId ? { unitId } : {}),
              ...(search
                ? { name: { contains: search, mode: 'insensitive' } }
                : {}),
              NOT: {
                employee: { is: { status: 'INACTIVE' } },
              },
            },
            select: {
              id: true,
              name: true,
              unitId: true,
              unit: { select: { name: true } },
            },
            orderBy: { name: 'asc' },
            take: 200,
          }),
        ])

        return reply.status(200).send({
          thirdParties,
          internalUsers: rawUsers.map((u) => ({
            id: u.id,
            name: u.name,
            unitId: u.unitId,
            unitName: u.unit?.name ?? null,
          })),
        })
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/stock-requesters',
      {
        schema: {
          tags: ['transactions'],
          summary:
            'Create a simple third-party stock requester linked to a unit',
          security: [{ bearerAuth: [] }],
          body: z.object({
            name: z.string().min(2, 'Informe o nome do solicitante.'),
            document: z.string().nullable().optional(),
            phone: z.string().nullable().optional(),
            notes: z.string().nullable().optional(),
            unitId: z.string().uuid().nullable().optional(),
          }),
          response: {
            201: z.object({
              requester: z.object({
                id: z.string().uuid(),
                name: z.string(),
                document: z.string().nullable(),
                phone: z.string().nullable(),
                notes: z.string().nullable(),
                unitId: z.string().uuid().nullable(),
                unit: z
                  .object({
                    id: z.string().uuid(),
                    name: z.string(),
                  })
                  .nullable(),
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
            'Você não tem permissão para cadastrar solicitantes do estoque.'
          )
        }

        const finalUnitId = hasPermission(
          {
            role: requestingUser.role,
            permissions: requestingUser.permissions as Permission[],
          },
          'scope:all_units'
        )
          ? (request.body.unitId ?? null)
          : (requestingUser.unitId ?? null)

        const requester = await prisma.stockRequester.create({
          data: {
            name: request.body.name.trim(),
            document: request.body.document?.trim() || null,
            phone: request.body.phone?.trim() || null,
            notes: request.body.notes?.trim() || null,
            unitId: finalUnitId,
          },
          include: {
            unit: { select: { id: true, name: true } },
          },
        })

        await logAction({
          userId: currentUserId,
          action: 'CREATE',
          resource: 'STOCK_REQUESTER',
          resourceId: requester.id,
          details: `Cadastrou solicitante terceiro "${requester.name}"${requester.unit ? ` (${requester.unit.name})` : ''}`,
        })

        return reply.status(201).send({ requester })
      }
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .delete(
      '/stock-requesters/:id',
      {
        schema: {
          tags: ['transactions'],
          summary: 'Deactivate a third-party stock requester',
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

        const existing = await prisma.stockRequester.findUnique({
          where: { id: request.params.id },
        })
        if (!existing) {
          throw new ResourceNotFoundError('Solicitante não encontrado.')
        }

        await prisma.stockRequester.update({
          where: { id: existing.id },
          data: { active: false },
        })

        await logAction({
          userId: currentUserId,
          action: 'DELETE',
          resource: 'STOCK_REQUESTER',
          resourceId: existing.id,
          details: `Desativou solicitante terceiro "${existing.name}"`,
        })

        return reply.status(204).send(null)
      }
    )
}
