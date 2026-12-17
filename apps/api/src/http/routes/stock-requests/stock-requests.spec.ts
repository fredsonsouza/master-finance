import { prisma } from '@/lib/prisma'
import fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { BadRequestError } from '../_errors/bad-request-error'
import { ResourceNotFoundError } from '../_errors/resource-not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'
import { stockRequestsRoutes } from './stock-requests'

const txMock = {
  stockRequest: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  stockRequestItem: {
    update: vi.fn(),
  },
  item: {
    findMany: vi.fn(),
  },
  stockMovement: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  stockBatch: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  transaction: {
    create: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
}

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    unit: { findUnique: vi.fn(), findMany: vi.fn() },
    sector: { findUnique: vi.fn(), findMany: vi.fn() },
    item: { findMany: vi.fn() },
    stockRequest: {
      count: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(async (cb: any) => cb(txMock)),
  },
}))

describe('Stock Requests (Paperless Flow) Unit Tests (Phase 4)', () => {
  let app: ReturnType<typeof fastify>
  const employeeId = '11111111-1111-4111-8111-111111111111'
  const managerId = '11111111-1111-4111-8111-111111111112'
  const unitId = '22222222-2222-4222-8222-222222222222'
  const sectorId = '33333333-3333-4333-8333-333333333333'
  const itemId = '44444444-4444-4444-8444-444444444444'
  const variantId = '55555555-5555-4555-8555-555555555555'
  const batchId = '66666666-6666-4666-8666-666666666666'
  const requestId = '77777777-7777-4777-8777-777777777777'
  const requestItemId = '88888888-8888-4888-8888-888888888888'
  const movementId = '99999999-9999-4999-8999-999999999999'

  let currentSub = employeeId

  beforeEach(async () => {
    vi.clearAllMocks()
    currentSub = employeeId
    app = fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.decorateRequest(
      'jwtVerify',
      vi.fn(async () => ({ sub: currentSub }))
    )
    app.setErrorHandler((error: any, _req: any, reply: any) => {
      if (error instanceof UnauthorizedError) {
        return reply.status(401).send({ message: error.message })
      }
      if (error instanceof ResourceNotFoundError) {
        return reply.status(404).send({ message: error.message })
      }
      if (error instanceof BadRequestError || error.statusCode === 400) {
        return reply.status(400).send({ message: error.message })
      }
      return reply.status(500).send({ message: error.message })
    })
    await app.register(stockRequestsRoutes)
  })

  test('regular employee creates a paperless material request REQ-YYYY-0001 for their unit and sector', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: employeeId,
      role: 'EMPLOYEE',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.unit.findUnique).mockResolvedValueOnce({
      id: unitId,
      name: 'Matriz',
    } as any)
    vi.mocked(prisma.sector.findUnique).mockResolvedValueOnce({
      id: sectorId,
      name: 'Coleta',
    } as any)
    txMock.stockRequest.findFirst.mockResolvedValueOnce(null)
    txMock.item.findMany.mockResolvedValueOnce([
      { id: itemId, name: 'Luva Nitrílica M' },
    ])
    txMock.stockRequest.create.mockResolvedValueOnce({
      id: requestId,
      code: 'REQ-2026-0001',
    })

    const res = await app.inject({
      method: 'POST',
      url: '/stock-requests',
      payload: {
        sectorId,
        notes: 'Reposição semanal sala de coleta',
        items: [{ itemId, requestedQuantity: 5 }],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().code).toMatch(/^REQ-\d{4}-0001$/)
  })

  test('blocks regular employee from fulfilling a request', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: employeeId,
      role: 'EMPLOYEE',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.stockRequest.findUnique).mockResolvedValueOnce({
      id: requestId,
      code: 'REQ-2026-0001',
      status: 'PENDING',
      unitId,
      sectorId,
      requesterUserId: employeeId,
      unit: { id: unitId, name: 'Matriz' },
      sector: { id: sectorId, name: 'Coleta' },
      requesterUser: { id: employeeId, name: 'João' },
      items: [],
    } as any)

    const res = await app.inject({
      method: 'POST',
      url: `/stock-requests/${requestId}/fulfill`,
      payload: {
        items: [{ requestItemId, approvedQuantity: 3 }],
      },
    })

    expect(res.statusCode).toBe(401)
  })

  test('stock manager fulfills request with adjusted quantity, auto-allocates FEFO and generates SAI movement', async () => {
    currentSub = managerId
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: managerId,
      role: 'EMPLOYEE',
      unitId,
      permissions: ['transactions:manage'],
    } as any)
    vi.mocked(prisma.stockRequest.findUnique).mockResolvedValueOnce({
      id: requestId,
      code: 'REQ-2026-0001',
      status: 'PENDING',
      unitId,
      sectorId,
      requesterUserId: employeeId,
      unit: { id: unitId, name: 'Matriz' },
      sector: { id: sectorId, name: 'Coleta' },
      requesterUser: { id: employeeId, name: 'João Coletador' },
      items: [
        {
          id: requestItemId,
          itemId,
          preferredVariantId: null,
          requestedQuantity: 5,
          item: {
            id: itemId,
            name: 'Luva Nitrílica M',
            variants: [{ id: variantId, brandName: 'Medix' }],
          },
        },
      ],
    } as any)

    txMock.stockMovement.findFirst.mockResolvedValueOnce(null)
    txMock.stockMovement.create.mockResolvedValueOnce({
      id: movementId,
      code: 'SAI-2026-0001',
    })
    txMock.stockBatch.findMany.mockResolvedValueOnce([
      {
        id: batchId,
        variantId,
        batchNumber: 'L-10',
        expirationDate: new Date('2028-05-01T12:00:00.000Z'),
        unitCost: 25,
        currentQuantity: 10,
        createdAt: new Date(),
        variant: { id: variantId, brandName: 'Medix' },
      },
    ])

    const res = await app.inject({
      method: 'POST',
      url: `/stock-requests/${requestId}/fulfill`,
      payload: {
        reviewNotes: 'Liberado parcialmente conforme estoque',
        items: [{ requestItemId, approvedQuantity: 3 }],
      },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().movementCode).toMatch(/^SAI-\d{4}-0001$/)
    expect(txMock.stockBatch.update).toHaveBeenCalledWith({
      where: { id: batchId },
      data: { currentQuantity: { decrement: 3 } },
    })
    expect(txMock.stockRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'DELIVERED',
          movementId,
        }),
      })
    )
  })

  test('requester confirms digital receipt syncing both StockRequest (RECEIVED) and StockMovement (CONFIRMED)', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: employeeId,
      role: 'EMPLOYEE',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.stockRequest.findUnique).mockResolvedValueOnce({
      id: requestId,
      code: 'REQ-2026-0001',
      status: 'DELIVERED',
      requesterUserId: employeeId,
      movementId,
    } as any)

    const res = await app.inject({
      method: 'PATCH',
      url: `/stock-requests/${requestId}/confirm-receipt`,
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('RECEIVED')
    expect(txMock.stockRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'RECEIVED' }),
      })
    )
    expect(txMock.stockMovement.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: movementId },
        data: expect.objectContaining({ receiptStatus: 'CONFIRMED' }),
      })
    )
  })
})
