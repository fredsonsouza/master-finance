import { auth } from '@/http/middlewares/auth'
import { logAction } from '@/lib/audit'
import { prisma } from '@/lib/prisma'
import { type Permission, defineAbilityFor } from '@saas/auth'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { BadRequestError } from '../_errors/bad-request-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

export async function updateSector(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .put(
      '/sectors/:id',
      {
        schema: {
          tags: ['sectors'],
          summary: 'Update sector details',
          security: [{ bearerAuth: [] }],
          params: z.object({
            id: z.string().uuid(),
          }),
          body: z.object({
            name: z.string().min(1).optional(),
            unitIds: z.array(z.string().uuid()).optional(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const userId = await request.getCurrentUserId()
        const targetSectorId = request.params.id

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

        if (ability.cannot('manage', 'Sector')) {
          throw new UnauthorizedError('You are not allowed to update sectors.')
        }

        const targetSector = await prisma.sector.findUnique({
          where: { id: targetSectorId },
        })

        if (!targetSector) {
          throw new BadRequestError('Sector not found.')
        }

        const { name, unitIds } = request.body

        const updatedSector = await prisma.$transaction(async (tx) => {
          const updated = await tx.sector.update({
            where: { id: targetSectorId },
            data: {
              name: name ?? targetSector.name,
            },
          })

          if (unitIds !== undefined) {
            const uniqueUnitIds = Array.from(new Set(unitIds))
            await tx.unitSector.deleteMany({
              where: { sectorId: targetSectorId },
            })
            if (uniqueUnitIds.length > 0) {
              await tx.unitSector.createMany({
                data: uniqueUnitIds.map((uid) => ({
                  sectorId: targetSectorId,
                  unitId: uid,
                })),
                skipDuplicates: true,
              })
            }
          }

          return updated
        })

        await logAction({
          userId,
          action: 'UPDATE',
          resource: 'SECTOR',
          resourceId: targetSectorId,
          details: `Editou o setor ${updatedSector.name}${
            unitIds !== undefined
              ? unitIds.length > 0
                ? ` (${new Set(unitIds).size} unidade(s) vinculada(s))`
                : ' (todas as unidades)'
              : ''
          }`,
        })

        return reply.status(204).send(null)
      }
    )
}
