import { prisma } from '@/lib/prisma'
import fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { UnauthorizedError } from '../_errors/unauthorized-error'
import { getDashboardOverview } from './get-dashboard-overview'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    transaction: { findMany: vi.fn() },
    stockBatch: { findMany: vi.fn() },
    item: { findMany: vi.fn() },
    stockRequest: { count: vi.fn() },
    sefazInboxDocument: { groupBy: vi.fn() },
    fiscalCertificate: { count: vi.fn() },
    cashClosure: { findMany: vi.fn(), count: vi.fn() },
    employee: { count: vi.fn(), findMany: vi.fn() },
    employeeRequest: { count: vi.fn() },
    employeeDocumentSubmission: { count: vi.fn() },
    hrReport: { count: vi.fn() },
    evaluation: { findMany: vi.fn() },
    collection: { findMany: vi.fn() },
    auditLog: { findMany: vi.fn() },
  },
}))

describe('GET /metrics/overview Unit Tests', () => {
  let app: ReturnType<typeof fastify>
  const adminId = '11111111-1111-4111-8111-111111111111'
  const financeUserId = '11111111-1111-4111-8111-111111111112'
  const basicUserId = '11111111-1111-4111-8111-111111111113'
  const unitId = '22222222-2222-4222-8222-222222222222'

  let currentSub = adminId

  beforeEach(async () => {
    vi.clearAllMocks()
    currentSub = adminId
    app = fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.setErrorHandler((error: any, _req: any, reply: any) => {
      if (error instanceof UnauthorizedError) {
        return reply.status(401).send({ message: error.message })
      }
      return reply.status(500).send({ message: error.message })
    })
    app.decorateRequest('jwtVerify', async () => ({ sub: currentSub }))
    await app.register(getDashboardOverview)
    await app.ready()
  })

  afterEach(async () => {
    await app.close()
  })

  test('blocks user without dashboard:view or reports:view permission', async () => {
    currentSub = basicUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: basicUserId,
      role: 'EMPLOYEE',
      unitId,
      permissions: [],
    } as any)

    const res = await app.inject({
      method: 'GET',
      url: '/metrics/overview?period=30d',
    })

    expect(res.statusCode).toBe(401)
  })

  test('strictly scopes modules by PBAC (Financial user sees only financial section)', async () => {
    currentSub = financeUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: financeUserId,
      role: 'EMPLOYEE',
      unitId,
      permissions: ['dashboard:view', 'cash_closures:manage'],
    } as any)

    const today = new Date()
    vi.mocked(prisma.cashClosure.findMany)
      .mockResolvedValueOnce([
        {
          cashDate: today,
          value: 2500,
          status: 'CLOSED',
          unit: { id: unitId, name: 'Matriz' },
        },
        {
          cashDate: today,
          value: 450,
          status: 'OPEN',
          unit: { id: unitId, name: 'Matriz' },
        },
      ] as any)
      .mockResolvedValueOnce([
        {
          id: 'cc-1',
          cashDate: today,
          value: 2500,
          status: 'CLOSED',
          unit: { name: 'Matriz' },
          user: { name: 'Maria' },
        },
      ] as any)
    vi.mocked(prisma.cashClosure.count).mockResolvedValue(1)

    const res = await app.inject({
      method: 'GET',
      url: '/metrics/overview?period=7d',
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.modules).toMatchObject({
      financial: true,
      inventory: false,
      sefaz: false,
      hr: false,
      evaluations: false,
      collections: false,
      logs: false,
    })
    expect(body.financial.closedTotal).toBe(2500)
    expect(body.financial.openTotal).toBe(450)
    expect(body.financial.openClosuresCount).toBe(1)
    expect(body.inventory).toBeNull()
    expect(body.hr).toBeNull()
    expect(prisma.transaction.findMany).not.toHaveBeenCalled()
    expect(prisma.employee.count).not.toHaveBeenCalled()
  })

  test('aggregates all modules for ADMIN across inventory, SEFAZ, financial, HR, evaluations, collections, and logs', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: adminId,
      role: 'ADMIN',
      unitId: null,
      permissions: [],
    } as any)

    const now = new Date()
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    const in10Days = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000)

    vi.mocked(prisma.transaction.findMany).mockResolvedValue([
      {
        date: now,
        value: 100,
        quantity: 5,
        type: 'ENTRY',
        unit: { id: unitId, name: 'Matriz' },
        sector: { id: 's1', name: 'Estoque' },
        item: { sector: null },
      },
      {
        date: now,
        value: 50,
        quantity: 2,
        type: 'EXIT',
        unit: { id: unitId, name: 'Matriz' },
        sector: { id: 's2', name: 'Recepção' },
        item: { sector: null },
      },
    ] as any)

    vi.mocked(prisma.stockBatch.findMany).mockResolvedValue([
      {
        currentQuantity: 4,
        unitCost: 10,
        expirationDate: yesterday,
        variant: { itemId: 'item-1' },
      },
      {
        currentQuantity: 10,
        unitCost: 20,
        expirationDate: in10Days,
        variant: { itemId: 'item-2' },
      },
    ] as any)
    vi.mocked(prisma.item.findMany).mockResolvedValue([
      { id: 'item-1', minQuantity: 10 },
    ] as any)
    vi.mocked(prisma.stockRequest.count).mockResolvedValue(2)

    vi.mocked(prisma.sefazInboxDocument.groupBy).mockResolvedValue([
      { inboxStatus: 'READY_TO_IMPORT', _count: { _all: 3 } },
      { inboxStatus: 'PENDING_XML', _count: { _all: 4 } },
    ] as any)
    vi.mocked(prisma.fiscalCertificate.count)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(1)

    vi.mocked(prisma.cashClosure.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    vi.mocked(prisma.cashClosure.count).mockResolvedValue(0)

    vi.mocked(prisma.employee.count).mockResolvedValue(32)
    vi.mocked(prisma.employeeRequest.count).mockResolvedValue(2)
    vi.mocked(prisma.employeeDocumentSubmission.count).mockResolvedValue(1)
    vi.mocked(prisma.hrReport.count).mockResolvedValue(14)
    vi.mocked(prisma.employee.findMany).mockResolvedValue([
      {
        id: 'emp-1',
        fullName: 'Ana Paula',
        roleTitle: 'Recepcionista',
        birthDate: new Date(
          Date.UTC(1995, now.getUTCMonth(), now.getUTCDate())
        ),
        unit: { name: 'Matriz' },
      },
    ] as any)

    vi.mocked(prisma.evaluation.findMany).mockResolvedValue([
      {
        rating: 'EXCELLENT',
        sellerId: 'sel-1',
        seller: { id: 'sel-1', name: 'Carlos', avatarUrl: null },
      },
      {
        rating: 'GOOD',
        sellerId: 'sel-1',
        seller: { id: 'sel-1', name: 'Carlos', avatarUrl: null },
      },
      {
        rating: 'BAD',
        sellerId: 'sel-2',
        seller: { id: 'sel-2', name: 'Bruno', avatarUrl: null },
      },
    ] as any)

    vi.mocked(prisma.collection.findMany).mockResolvedValue([
      {
        requestDate: now,
        reason: 'Hemólise',
        unit: { name: 'Matriz' },
      },
      {
        requestDate: now,
        reason: 'Hemólise',
        unit: { name: 'Matriz' },
      },
    ] as any)

    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([
      {
        id: 'log-1',
        action: 'CREATE',
        resource: 'STOCK_MOVEMENT',
        details: 'Importou NF-e',
        createdAt: now,
        user: { name: 'Admin' },
      },
    ] as any)

    const res = await app.inject({
      method: 'GET',
      url: '/metrics/overview?period=30d',
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.inventory).toMatchObject({
      periodEntries: 500,
      periodExits: 100,
      periodBalance: 400,
      expiredBatchesCount: 1,
      expiringSoonCount: 1,
      lowStockItemsCount: 1,
      pendingRequestsCount: 2,
    })
    expect(body.sefaz).toMatchObject({
      readyToImportCount: 3,
      pendingXmlCount: 4,
      activeCertsCount: 4,
      expiringCertsCount: 1,
    })
    expect(body.hr).toMatchObject({
      activeEmployeesCount: 32,
      openRequestsCount: 2,
      pendingSubmissionsCount: 1,
      sentHrReportsCount: 14,
      birthdaysThisMonthCount: 1,
    })
    expect(body.hr.upcomingBirthdays[0].daysUntil).toBe(0)
    expect(body.evaluations).toMatchObject({
      totalCount: 3,
      satisfactionRate: 66.7,
    })
    expect(body.evaluations.topSellers[0].name).toBe('Carlos')
    expect(body.collections.totalCount).toBe(2)
    expect(body.collections.topReasons[0]).toEqual({
      reason: 'Hemólise',
      count: 2,
    })
    expect(body.recentLogs).toHaveLength(1)
  })
})
