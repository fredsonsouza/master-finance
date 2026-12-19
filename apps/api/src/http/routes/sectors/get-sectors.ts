import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import { type Permission, defineAbilityFor } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { UnauthorizedError } from '../_errors/unauthorized-error'

export async function getSectors(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/sectors',
      {
        schema: {
          tags: ['sectors'],
          summary: 'Get all sectors (optionally filtered by unitId)',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            unitId: z.string().uuid().optional(),
          }),
          response: {
            200: z.object({
              sectors: z.array(
                z.object({
                  id: z.uuid(),
                  name: z.string(),
                  unitIds: z.array(z.string().uuid()),
                  units: z.array(
                    z.object({
                      id: z.string().uuid(),
                      name: z.string(),
                    })
                  ),
                  createdAt: z.date(),
                  updatedAt: z.date(),
                })
              ),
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

        if (ability.cannot('get', 'Sector')) {
          throw new UnauthorizedError('You are not allowed to view sectors.')
        }

        const { unitId } = request.query

        const rawSectors = await prisma.sector.findMany({
          where: unitId
            ? {
                OR: [
                  { unitSectors: { none: {} } },
                  { unitSectors: { some: { unitId } } },
                ],
              }
            : undefined,
          include: {
            unitSectors: {
              include: {
                unit: { select: { id: true, name: true } },
              },
              orderBy: { unit: { name: 'asc' } },
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        })

        const sectors = rawSectors.map((s) => {
          const linked = Array.isArray((s as any).unitSectors)
            ? (s as any).unitSectors.map(
                (us: { unit: { id: string; name: string } }) => us.unit
              )
            : []
          return {
            id: s.id,
            name: s.name,
            unitIds: linked.map((u: { id: string }) => u.id),
            units: linked,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          }
        })

        return reply.status(200).send({ sectors })
      }
    )
}
