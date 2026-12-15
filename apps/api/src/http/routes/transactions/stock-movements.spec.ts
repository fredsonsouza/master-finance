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
import { stockMovementsRoutes } from './stock-movements'

const txMock = {
  sector: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
  },
  stockRequester: {
    findUnique: vi.fn(),
  },
  stockMovement: {
    findFirst: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  },
  item: {
    findMany: vi.fn(),
  },
  itemVariant: {
    create: vi.fn(),
  },
  stockBatch: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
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
    user: {
      findUnique: vi.fn(),
    },
    unit: {
      findUnique: vi.fn(),
    },
    partner: {
      findUnique: vi.fn(),
    },
    stockMovement: {
      count: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
    $transaction: vi.fn(async (cb: any) => cb(txMock)),
  },
}))

describe('Stock Movements Unit Tests (Phase 1)', () => {
  let app: ReturnType<typeof fastify>
  const userId = '11111111-1111-4111-8111-111111111111'
  const unitId = '22222222-2222-4222-8222-222222222222'
  const sectorId = '33333333-3333-4333-8333-333333333333'
  const itemId = '44444444-4444-4444-8444-444444444444'
  const variantId = '55555555-5555-4555-8555-555555555555'
  const batchId = '66666666-6666-4666-8666-666666666666'
  const movementId = '77777777-7777-4777-8777-777777777777'

  beforeEach(async () => {
    vi.clearAllMocks()
    app = fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)

    app.decorateRequest('jwtVerify', vi.fn().mockResolvedValue({ sub: userId }))

    app.setErrorHandler((error: any, _request: any, reply: any) => {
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

    await app.register(stockMovementsRoutes)
  })

  test('creates grouped ENTRY movement with lot, expiration, and sequential code ENT-2026-0001', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.unit.findUnique).mockResolvedValueOnce({
      id: unitId,
      name: 'Matriz',
    } as any)
    txMock.sector.findFirst.mockResolvedValueOnce({
      id: sectorId,
      name: 'Estoque',
    })
    txMock.stockMovement.findFirst.mockResolvedValueOnce(null)
    txMock.stockMovement.create.mockResolvedValueOnce({
      id: movementId,
      code: 'ENT-2026-0001',
    })
    txMock.item.findMany.mockResolvedValueOnce([
      {
        id: itemId,
        name: 'Tubo Gel Separador',
        variants: [{ id: variantId, brandName: 'Medix' }],
      },
    ])
    txMock.stockBatch.create.mockResolvedValueOnce({
      id: batchId,
      batchNumber: '275243',
    })
    txMock.transaction.create.mockResolvedValueOnce({ id: 'tx-1' })

    const res = await app.inject({
      method: 'POST',
      url: '/stock-movements',
      payload: {
        type: 'ENTRY',
        date: '2026-12-15',
        unitId,
        items: [
          {
            itemId,
            variantId,
            quantity: 50,
            value: 12.49,
            batchNumber: '275243',
            expirationDate: '2028-02-29',
          },
        ],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().code).toBe('ENT-2026-0001')
    expect(txMock.stockBatch.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          variantId,
          unitId,
          batchNumber: '275243',
          unitCost: 12.49,
          initialQuantity: 50,
          currentQuantity: 50,
        }),
      })
    )
  })

  test('blocks EXIT of an expired lot without explicit confirmation and allows with confirmation', async () => {
    const setupExitMocks = () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: userId,
        role: 'ADMIN',
        unitId,
        permissions: [],
      } as any)
      vi.mocked(prisma.unit.findUnique).mockResolvedValueOnce({
        id: unitId,
        name: 'Matriz',
      } as any)
      txMock.sector.findUnique.mockResolvedValueOnce({
        id: sectorId,
        name: 'Coleta',
      })
      txMock.stockMovement.findFirst.mockResolvedValueOnce({
        code: 'SAI-2026-0005',
      })
      txMock.stockMovement.create.mockResolvedValueOnce({
        id: movementId,
        code: 'SAI-2026-0006',
      })
      txMock.item.findMany.mockResolvedValueOnce([
        {
          id: itemId,
          name: 'STA Neoptimal',
          variants: [{ id: variantId, brandName: 'Stago' }],
        },
      ])
      txMock.stockBatch.findFirst.mockResolvedValueOnce({
        id: batchId,
        variantId,
        unitId,
        batchNumber: 'LOTE-ANTIGO',
        expirationDate: new Date('2020-01-01T00:00:00.000Z'),
        unitCost: 202.92,
        currentQuantity: 10,
      })
    }

    // Attempt 1: without confirmation -> 400
    setupExitMocks()
    const blockedRes = await app.inject({
      method: 'POST',
      url: '/stock-movements',
      payload: {
        type: 'EXIT',
        date: '2026-12-15',
        unitId,
        sectorId,
        requesterName: 'João Portador',
        items: [
          {
            itemId,
            variantId,
            stockBatchId: batchId,
            quantity: 2,
            value: 202.92,
          },
        ],
      },
    })
    expect(blockedRes.statusCode).toBe(400)
    expect(txMock.stockBatch.update).not.toHaveBeenCalled()

    // Attempt 2: with expiredOverrideConfirmed: true -> 201
    setupExitMocks()
    txMock.stockBatch.update.mockResolvedValueOnce({ id: batchId })
    txMock.transaction.create.mockResolvedValueOnce({ id: 'tx-2' })

    const okRes = await app.inject({
      method: 'POST',
      url: '/stock-movements',
      payload: {
        type: 'EXIT',
        date: '2026-12-15',
        unitId,
        sectorId,
        requesterName: 'João Portador',
        items: [
          {
            itemId,
            variantId,
            stockBatchId: batchId,
            quantity: 2,
            value: 202.92,
            expiredOverrideConfirmed: true,
            expiredOverrideReason: 'Aprovado pelo analista clínico',
          },
        ],
      },
    })
    expect(okRes.statusCode).toBe(201)
    expect(okRes.json().code).toBe('SAI-2026-0006')
    expect(txMock.stockBatch.update).toHaveBeenCalledWith({
      where: { id: batchId },
      data: { currentQuantity: { decrement: 2 } },
    })
  })

  test('reverses StockBatch balance when deleting a grouped EXIT movement', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.stockMovement.findUnique).mockResolvedValueOnce({
      id: movementId,
      code: 'SAI-2026-0006',
      unitId,
      unit: { name: 'Matriz' },
      transactions: [
        {
          id: 'tx-2',
          type: 'EXIT',
          quantity: 3,
          stockBatchId: batchId,
          stockBatch: {
            id: batchId,
            batchNumber: '275243',
            currentQuantity: 7,
          },
        },
      ],
    } as any)

    const res = await app.inject({
      method: 'DELETE',
      url: `/stock-movements/${movementId}`,
    })

    expect(res.statusCode).toBe(204)
    expect(txMock.stockBatch.update).toHaveBeenCalledWith({
      where: { id: batchId },
      data: { currentQuantity: { increment: 3 } },
    })
    expect(txMock.stockMovement.delete).toHaveBeenCalledWith({
      where: { id: movementId },
    })
  })

  test('confirms digital receipt on a movement', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'EMPLOYEE',
      unitId,
      permissions: ['transactions:manage'],
    } as any)
    vi.mocked(prisma.stockMovement.findUnique).mockResolvedValueOnce({
      id: movementId,
      code: 'SAI-2026-0006',
      unitId,
      requesterUserId: null,
    } as any)
    vi.mocked(prisma.stockMovement.update).mockResolvedValueOnce({
      id: movementId,
      receiptStatus: 'CONFIRMED',
    } as any)

    const res = await app.inject({
      method: 'PATCH',
      url: `/stock-movements/${movementId}/confirm-receipt`,
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().receiptStatus).toBe('CONFIRMED')
  })

  test('applies partner default markup % over specific lot unitCost on EXIT_SALE (VND code)', async () => {
    const partnerId = '88888888-8888-4888-8888-888888888888'

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.unit.findUnique).mockResolvedValueOnce({
      id: unitId,
      name: 'Matriz',
    } as any)
    vi.mocked(prisma.partner.findUnique).mockResolvedValueOnce({
      id: partnerId,
      name: 'Clínica Conveniada A',
      defaultMarkupPercent: 20,
    } as any)
    txMock.sector.findFirst.mockResolvedValueOnce({
      id: sectorId,
      name: 'Venda / Conveniado',
    })
    txMock.stockMovement.findFirst.mockResolvedValueOnce(null)
    txMock.stockMovement.create.mockResolvedValueOnce({
      id: movementId,
      code: 'VND-2026-0001',
    })
    txMock.item.findMany.mockResolvedValueOnce([
      {
        id: itemId,
        name: 'STA Coag Control',
        variants: [{ id: variantId, brandName: 'Stago' }],
      },
    ])
    txMock.stockBatch.findFirst.mockResolvedValueOnce({
      id: batchId,
      variantId,
      unitId,
      batchNumber: '275243',
      expirationDate: new Date('2028-02-29T12:00:00.000Z'),
      unitCost: 50,
      currentQuantity: 10,
    })
    txMock.stockBatch.update.mockResolvedValueOnce({ id: batchId })
    txMock.transaction.create.mockResolvedValueOnce({ id: 'tx-sale' })

    const res = await app.inject({
      method: 'POST',
      url: '/stock-movements',
      payload: {
        type: 'EXIT',
        operationKind: 'EXIT_SALE',
        date: '2026-12-15',
        unitId,
        partnerId,
        items: [
          {
            itemId,
            variantId,
            stockBatchId: batchId,
            quantity: 3,
            value: 50,
          },
        ],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().code).toBe('VND-2026-0001')
    expect(txMock.transaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          value: 60, // 50 * 1.20
          unitCost: 50,
          markupPercent: 20,
          saleUnitPrice: 60,
          quantity: 3,
        }),
      })
    )
  })

  test('transfers lot between units on TRANSFER (TRF code) creating mirror batch in destination unit', async () => {
    const destUnitId = '99999999-9999-4999-8999-999999999999'

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.unit.findUnique)
      .mockResolvedValueOnce({ id: unitId, name: 'Matriz' } as any)
      .mockResolvedValueOnce({ id: destUnitId, name: 'Filial MHM' } as any)
    txMock.sector.findFirst.mockResolvedValueOnce({
      id: sectorId,
      name: 'Transferência entre Unidades',
    })
    txMock.stockMovement.findFirst.mockResolvedValueOnce(null)
    txMock.stockMovement.create.mockResolvedValueOnce({
      id: movementId,
      code: 'TRF-2026-0001',
    })
    txMock.item.findMany.mockResolvedValueOnce([
      {
        id: itemId,
        name: 'Ribbon AR Misto',
        variants: [{ id: variantId, brandName: 'Cabtec' }],
      },
    ])
    txMock.stockBatch.findFirst.mockResolvedValueOnce({
      id: batchId,
      variantId,
      unitId,
      supplierId: null,
      nfeAccessKey: null,
      batchNumber: 'L-100',
      manufacturedAt: null,
      expirationDate: null,
      unitCost: 12.49,
      currentQuantity: 20,
    })
    txMock.stockBatch.update.mockResolvedValueOnce({ id: batchId })
    txMock.stockBatch.create.mockResolvedValueOnce({
      id: 'dest-batch-1',
    })
    txMock.transaction.create.mockResolvedValueOnce({ id: 'tx-trf' })

    const res = await app.inject({
      method: 'POST',
      url: '/stock-movements',
      payload: {
        type: 'EXIT',
        operationKind: 'TRANSFER',
        date: '2026-12-15',
        unitId,
        destinationUnitId: destUnitId,
        items: [
          {
            itemId,
            variantId,
            stockBatchId: batchId,
            quantity: 5,
            value: 12.49,
          },
        ],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().code).toBe('TRF-2026-0001')
    expect(txMock.stockBatch.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          variantId,
          unitId: destUnitId,
          batchNumber: 'L-100',
          unitCost: 12.49,
          initialQuantity: 5,
          currentQuantity: 5,
        }),
      })
    )
    expect(txMock.transaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          destinationStockBatchId: 'dest-batch-1',
        }),
      })
    )
  })
})
