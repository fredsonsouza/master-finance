import { prisma } from '@/lib/prisma'
import fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { UnauthorizedError } from '../_errors/unauthorized-error'
import { stockReportsRoutes } from './stock-reports'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    stockBatch: { findMany: vi.fn() },
    item: { findMany: vi.fn() },
    transaction: { findMany: vi.fn() },
    stockMovement: { findMany: vi.fn() },
    stockRequest: { count: vi.fn() },
    sefazInboxDocument: { count: vi.fn() },
    fiscalCertificate: { count: vi.fn() },
    stockAlertRead: {
      findMany: vi.fn(),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}))

describe('Stock Audit, Usage & Partner Statement Reports (Phase 3)', () => {
  let app: ReturnType<typeof fastify>
  const userId = '11111111-1111-4111-8111-111111111111'
  const unitId = '22222222-2222-4222-8222-222222222222'
  const itemId1 = '33333333-3333-4333-8333-333333333333'
  const itemId2 = '44444444-4444-4444-8444-444444444444'
  const variantId1 = '55555555-5555-4555-8555-555555555555'
  const batchId1 = '66666666-6666-4666-8666-666666666666'
  const batchId2 = '77777777-7777-4777-8777-777777777777'
  const partnerId = '88888888-8888-4888-8888-888888888888'

  beforeEach(async () => {
    vi.clearAllMocks()
    app = fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.decorateRequest('jwtVerify', vi.fn().mockResolvedValue({ sub: userId }))
    app.setErrorHandler((error: any, _req: any, reply: any) => {
      if (error instanceof UnauthorizedError) {
        return reply.status(401).send({ message: error.message })
      }
      return reply.status(500).send({ message: error.message })
    })
    await app.register(stockReportsRoutes)
  })

  test('GET /stock/audit/expirations classifies expired, 30d, and non-expiring batches in FEFO order', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)

    const todayPlus10 = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
    const pastDate = new Date('2020-01-10T12:00:00.000Z')

    vi.mocked(prisma.stockBatch.findMany).mockResolvedValueOnce([
      {
        id: batchId2,
        batchNumber: null,
        manufacturedAt: null,
        expirationDate: null,
        currentQuantity: 50,
        unitCost: 12.49,
        createdAt: new Date(),
        unit: { id: unitId, name: 'Matriz' },
        supplier: { legalName: 'Cabtec Ltda', tradeName: 'Cabtec' },
        variant: {
          id: variantId1,
          brandName: 'Cabtec',
          item: {
            id: itemId2,
            name: 'Ribbon',
            unitOfMeasure: 'UN',
            category: { name: 'Etiquetas' },
          },
        },
      },
      {
        id: batchId1,
        batchNumber: 'L-VENCIDO',
        manufacturedAt: null,
        expirationDate: pastDate,
        currentQuantity: 2,
        unitCost: 200,
        createdAt: new Date(),
        unit: { id: unitId, name: 'Matriz' },
        supplier: null,
        variant: {
          id: variantId1,
          brandName: 'Stago',
          item: {
            id: itemId1,
            name: 'STA Neoptimal',
            unitOfMeasure: 'KIT',
            category: { name: 'Reagentes' },
          },
        },
      },
      {
        id: '99999999-9999-4999-8999-999999999999',
        batchNumber: 'L-PROX',
        manufacturedAt: null,
        expirationDate: todayPlus10,
        currentQuantity: 3,
        unitCost: 100,
        createdAt: new Date(),
        unit: { id: unitId, name: 'Matriz' },
        supplier: null,
        variant: {
          id: variantId1,
          brandName: 'Stago',
          item: {
            id: itemId1,
            name: 'STA Coag Control',
            unitOfMeasure: 'CX',
            category: { name: 'Reagentes' },
          },
        },
      },
    ] as any)

    const res = await app.inject({
      method: 'GET',
      url: '/stock/audit/expirations',
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.summary.expiredCount).toBe(1)
    expect(body.summary.expiring30Count).toBe(1)
    expect(body.summary.noExpirationCount).toBe(1)
    expect(body.summary.atRiskValue).toBe(700) // 2*200 + 3*100
    expect(body.batches[0].batchNumber).toBe('L-VENCIDO')
    expect(body.batches[1].batchNumber).toBe('L-PROX')
    expect(body.batches[2].expirationBucket).toBe('NO_EXPIRATION')
  })

  test('GET /stock/audit/levels flags BELOW_MIN items and computes suggestedOrderQty', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)

    vi.mocked(prisma.item.findMany).mockResolvedValueOnce([
      {
        id: itemId1,
        name: 'Tubo Gel',
        unitOfMeasure: 'UN',
        minQuantity: 20,
        idealQuantity: 50,
        category: { name: 'Coleta' },
        variants: [{ batches: [{ currentQuantity: 8 }] }],
      },
      {
        id: itemId2,
        name: 'Luva M',
        unitOfMeasure: 'CX',
        minQuantity: 5,
        idealQuantity: 15,
        category: { name: 'EPI' },
        variants: [{ batches: [{ currentQuantity: 10 }] }],
      },
    ] as any)

    const res = await app.inject({
      method: 'GET',
      url: '/stock/audit/levels',
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.summary.belowMinCount).toBe(1)
    expect(body.summary.belowIdealCount).toBe(1)
    expect(body.items[0].itemName).toBe('Tubo Gel')
    expect(body.items[0].levelStatus).toBe('BELOW_MIN')
    expect(body.items[0].suggestedOrderQty).toBe(42) // 50 - 8
    expect(body.items[1].levelStatus).toBe('BELOW_IDEAL')
    expect(body.items[1].suggestedOrderQty).toBe(5) // 15 - 10
  })

  test('GET /stock/reports/partner-statement calculates exact cost, billing total and margin per partner', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)

    vi.mocked(prisma.stockMovement.findMany).mockResolvedValueOnce([
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        code: 'VND-2026-0001',
        date: new Date('2026-12-15T12:00:00.000Z'),
        unit: { name: 'Matriz' },
        partner: {
          id: partnerId,
          name: 'Clínica Parceira A',
          document: '12.345.678/0001-99',
          defaultMarkupPercent: 20,
        },
        requesterName: 'Carlos',
        requesterUser: null,
        requesterThirdParty: null,
        transactions: [
          {
            id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            quantity: 4,
            value: 60,
            unitCost: 50,
            markupPercent: 20,
            saleUnitPrice: 60,
            item: { name: 'STA Coag Control', unitOfMeasure: 'CX' },
            variant: { brandName: 'Stago' },
            stockBatch: {
              batchNumber: '275243',
              expirationDate: new Date('2028-02-29T12:00:00.000Z'),
              unitCost: 50,
            },
          },
        ],
      },
    ] as any)

    const res = await app.inject({
      method: 'GET',
      url: '/stock/reports/partner-statement',
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.summary.totalCost).toBe(200)
    expect(body.summary.totalCharged).toBe(240)
    expect(body.summary.totalMargin).toBe(40)
    expect(body.byPartner).toHaveLength(1)
    expect(body.byPartner[0].partnerName).toBe('Clínica Parceira A')
    expect(body.lines[0].movementCode).toBe('VND-2026-0001')
  })

  test('GET /stock/alerts/summary computes alertKeys, isRead state and unread counts', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)

    const pastDate = new Date('2020-01-10T12:00:00.000Z')
    const soonDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)

    vi.mocked(prisma.stockBatch.findMany).mockResolvedValueOnce([
      {
        id: batchId1,
        batchNumber: 'L-VENC',
        expirationDate: pastDate,
        currentQuantity: 2,
        createdAt: new Date(),
        unit: { name: 'Matriz' },
        variant: {
          brandName: 'Stago',
          item: { id: itemId1, name: 'Reagente A', unitOfMeasure: 'CX' },
        },
      },
      {
        id: batchId2,
        batchNumber: 'L-SOON',
        expirationDate: soonDate,
        currentQuantity: 5,
        createdAt: new Date(),
        unit: { name: 'Matriz' },
        variant: {
          brandName: 'Stago',
          item: { id: itemId2, name: 'Reagente B', unitOfMeasure: 'UN' },
        },
      },
    ] as any)

    vi.mocked(prisma.item.findMany).mockResolvedValueOnce([
      {
        id: itemId1,
        name: 'Reagente A',
        unitOfMeasure: 'CX',
        minQuantity: 10,
        idealQuantity: 20,
      },
    ] as any)

    vi.mocked(prisma.stockRequest.count).mockResolvedValueOnce(3)
    vi.mocked(prisma.sefazInboxDocument.count).mockResolvedValueOnce(2)
    vi.mocked(prisma.fiscalCertificate.count).mockResolvedValueOnce(1)

    // User already read the expired batch and the 3 pending requests
    vi.mocked(prisma.stockAlertRead.findMany).mockResolvedValueOnce([
      { alertKey: `batch:${batchId1}:EXPIRED` },
      { alertKey: 'requests:3' },
    ] as any)

    const res = await app.inject({
      method: 'GET',
      url: '/stock/alerts/summary',
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    // Total = 1 expired + 1 expiringSoon + 1 lowStock + 3 requests + 2 sefaz + 1 cert = 9
    expect(body.totalAlertsCount).toBe(9)
    // Read = 1 expired + 3 requests = 4 => unread = 5
    expect(body.unreadAlertsCount).toBe(5)
    expect(body.readAlertsCount).toBe(4)
    expect(body.unreadExpiredBatchesCount).toBe(0)
    expect(body.unreadExpiringSoonCount).toBe(1)
    expect(body.pendingRequestsAlert).toEqual({
      alertKey: 'requests:3',
      isRead: true,
    })
    expect(body.sefazReadyToImportAlert).toEqual({
      alertKey: 'sefaz:2',
      isRead: false,
    })
    expect(body.urgentBatches[0].alertKey).toBe(`batch:${batchId1}:EXPIRED`)
    expect(body.urgentBatches[0].isRead).toBe(true)
    expect(body.urgentBatches[1].isRead).toBe(false)
    expect(body.lowStockItems[0].alertKey).toBe(`low:${itemId1}:2`)
    expect(body.lowStockItems[0].isRead).toBe(false)
    expect(body.allAlertKeys).toHaveLength(6)
  })

  test('POST /stock/alerts/read deduplicates keys and persists per user', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId,
      permissions: [],
    } as any)
    vi.mocked(prisma.stockAlertRead.createMany).mockResolvedValueOnce({
      count: 2,
    })

    const res = await app.inject({
      method: 'POST',
      url: '/stock/alerts/read',
      payload: { keys: ['requests:3', 'requests:3', 'sefaz:2'] },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ markedCount: 2 })
    expect(prisma.stockAlertRead.createMany).toHaveBeenCalledWith({
      data: [
        { userId, alertKey: 'requests:3' },
        { userId, alertKey: 'sefaz:2' },
      ],
      skipDuplicates: true,
    })
  })

  test('POST /stock/alerts/unread restores specific keys or all notifications', async () => {
    vi.mocked(prisma.user.findUnique)
      .mockResolvedValueOnce({
        id: userId,
        role: 'ADMIN',
        unitId,
        permissions: [],
      } as any)
      .mockResolvedValueOnce({
        id: userId,
        role: 'ADMIN',
        unitId,
        permissions: [],
      } as any)

    vi.mocked(prisma.stockAlertRead.deleteMany)
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 4 })

    const res1 = await app.inject({
      method: 'POST',
      url: '/stock/alerts/unread',
      payload: { keys: ['requests:3'] },
    })
    expect(res1.statusCode).toBe(200)
    expect(res1.json()).toEqual({ unmarkedCount: 1 })
    expect(prisma.stockAlertRead.deleteMany).toHaveBeenNthCalledWith(1, {
      where: { userId, alertKey: { in: ['requests:3'] } },
    })

    const res2 = await app.inject({
      method: 'POST',
      url: '/stock/alerts/unread',
      payload: { all: true },
    })
    expect(res2.statusCode).toBe(200)
    expect(res2.json()).toEqual({ unmarkedCount: 4 })
    expect(prisma.stockAlertRead.deleteMany).toHaveBeenNthCalledWith(2, {
      where: { userId },
    })
  })
})
