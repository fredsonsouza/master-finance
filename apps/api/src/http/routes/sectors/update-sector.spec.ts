import { prisma } from '@/lib/prisma'
import fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { BadRequestError } from '../_errors/bad-request-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'
import { updateSector } from './update-sector'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
    sector: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    unitSector: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
    $transaction: vi.fn(async (cb: any) =>
      cb({
        sector: { update: prisma.sector.update },
        unitSector: {
          deleteMany: prisma.unitSector.deleteMany,
          createMany: prisma.unitSector.createMany,
        },
      })
    ),
  },
}))

describe('Update Sector Unit Test', () => {
  let app: ReturnType<typeof fastify>

  beforeEach(async () => {
    vi.clearAllMocks()
    app = fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)

    app.decorateRequest(
      'jwtVerify',
      vi.fn().mockResolvedValue({ sub: '123e4567-e89b-12d3-a456-426614174000' })
    )

    app.setErrorHandler((error: any, _request: any, reply: any) => {
      if (error instanceof UnauthorizedError) {
        return reply.status(401).send({ message: error.message })
      }
      if (error instanceof BadRequestError) {
        return reply.status(400).send({ message: error.message })
      }
      return reply.status(500).send({ message: error.message })
    })

    await app.register(updateSector)
  })

  test('should successfully update a sector', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: '123e4567-e89b-12d3-a456-426614174000',
      role: 'EMPLOYEE',
      permissions: [
        'scope:all_units',
        'dashboard:view',
        'reports:view',
        'transactions:manage',
        'items:manage',
        'cash_closures:manage',
        'collections:manage',
        'evaluations:manage',
        'employees:manage',
        'hr_reports:manage',
        'settings:structure',
      ],
    } as any)

    vi.mocked(prisma.sector.findUnique).mockResolvedValueOnce({
      id: '223e4567-e89b-12d3-a456-426614174001',
      name: 'Old Sector',
    } as any)

    vi.mocked(prisma.sector.update).mockResolvedValue({} as any)

    const response = await app.inject({
      method: 'PUT',
      url: '/sectors/223e4567-e89b-12d3-a456-426614174001',
      payload: {
        name: 'New Sector',
      },
    })

    expect(response.statusCode).toBe(204)
    expect(prisma.sector.update).toHaveBeenCalledWith({
      where: { id: '223e4567-e89b-12d3-a456-426614174001' },
      data: {
        name: 'New Sector',
      },
    })
  })

  test('should sync linked unitIds when updating a sector', async () => {
    const unitA = '33333333-3333-4333-8333-333333333331'
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: '123e4567-e89b-12d3-a456-426614174000',
      role: 'ADMIN',
      permissions: [],
    } as any)
    vi.mocked(prisma.sector.findUnique).mockResolvedValueOnce({
      id: '223e4567-e89b-12d3-a456-426614174001',
      name: 'Call Center',
    } as any)
    vi.mocked(prisma.sector.update).mockResolvedValueOnce({
      id: '223e4567-e89b-12d3-a456-426614174001',
      name: 'Call Center',
    } as any)

    const response = await app.inject({
      method: 'PUT',
      url: '/sectors/223e4567-e89b-12d3-a456-426614174001',
      payload: {
        name: 'Call Center',
        unitIds: [unitA],
      },
    })

    expect(response.statusCode).toBe(204)
    expect(prisma.unitSector.deleteMany).toHaveBeenCalledWith({
      where: { sectorId: '223e4567-e89b-12d3-a456-426614174001' },
    })
    expect(prisma.unitSector.createMany).toHaveBeenCalledWith({
      data: [
        {
          sectorId: '223e4567-e89b-12d3-a456-426614174001',
          unitId: unitA,
        },
      ],
      skipDuplicates: true,
    })
  })
})
