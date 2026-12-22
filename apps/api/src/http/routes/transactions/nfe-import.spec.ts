import { prisma } from '@/lib/prisma'
import fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { BadRequestError } from '../_errors/bad-request-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'
import { nfeImportRoutes } from './nfe-import'

const txMock = {
  supplier: { upsert: vi.fn() },
  sector: { findFirst: vi.fn(), create: vi.fn() },
  stockMovement: { findFirst: vi.fn(), create: vi.fn() },
  itemVariant: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  item: { findUnique: vi.fn(), create: vi.fn() },
  supplierProductMap: { upsert: vi.fn() },
  supplierProductSplit: { deleteMany: vi.fn(), createMany: vi.fn() },
  stockBatch: { create: vi.fn() },
  transaction: { create: vi.fn() },
  auditLog: { create: vi.fn() },
}

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    unit: { findUnique: vi.fn() },
    stockMovement: { findUnique: vi.fn() },
    supplier: { findUnique: vi.fn() },
    itemVariant: { findMany: vi.fn() },
    $transaction: vi.fn(async (cb: any) => cb(txMock)),
  },
}))

describe('NF-e XML Import Routes Unit Tests (Phase 2)', () => {
  let app: ReturnType<typeof fastify>
  const userId = '11111111-1111-4111-8111-111111111111'
  const unitId = '22222222-2222-4222-8222-222222222222'
  const supplierId = '33333333-3333-4333-8333-333333333333'
  const itemId = '44444444-4444-4444-8444-444444444444'
  const variantId = '55555555-5555-4555-8555-555555555555'
  const movementId = '66666666-6666-4666-8666-666666666666'
  const sectorId = '77777777-7777-4777-8777-777777777777'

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
      if (error instanceof BadRequestError || error.statusCode === 400) {
        return reply.status(400).send({ message: error.message })
      }
      return reply.status(500).send({ message: error.message })
    })
    await app.register(nfeImportRoutes)
  })

  test('blocks duplicate NF-e import by 44-digit access key', async () => {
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
    vi.mocked(prisma.stockMovement.findUnique).mockResolvedValueOnce({
      code: 'ENT-2026-0009',
    } as any)

    const res = await app.inject({
      method: 'POST',
      url: '/stock-movements/import-nfe',
      payload: {
        nfeAccessKey: '31261204727341000114550020000636821540532321',
        invoiceNumber: '63682',
        date: '2026-12-11',
        unitId,
        supplier: {
          cnpj: '04727341000114',
          legalName: 'CABTEC SUPRIMENTOS LTDA',
        },
        items: [
          {
            cProd: 'RAMEAPR10110074',
            xProd: 'RIBBON AR MISTO',
            uCom: 'UN',
            qCom: 90,
            vItemNet: 1124.1,
            conversionFactor: 1,
            variantId,
            lots: [],
          },
        ],
      },
    })

    expect(res.statusCode).toBe(400)
    expect(res.json().message).toContain('ENT-2026-0009')
  })

  test('imports NF-e applying conversion factor (6 CX x 24 = 144 UN) and saves SupplierProductMap', async () => {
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
    vi.mocked(prisma.stockMovement.findUnique).mockResolvedValueOnce(null)

    txMock.supplier.upsert.mockResolvedValueOnce({
      id: supplierId,
      cnpj: '01490595000173',
      legalName: 'DIAGNOCEL COMERCIO E REPRESENTACOES LTDA',
      tradeName: null,
    })
    txMock.sector.findFirst.mockResolvedValueOnce({
      id: sectorId,
      name: 'Estoque',
    })
    txMock.stockMovement.findFirst.mockResolvedValueOnce(null)
    txMock.stockMovement.create.mockResolvedValueOnce({
      id: movementId,
      code: 'ENT-2026-0001',
    })
    txMock.itemVariant.findUnique.mockResolvedValueOnce({
      id: variantId,
      brandName: 'Stago',
      ean: null,
      ncm: null,
      item: { id: itemId, name: 'STA Coag Control' },
    })
    txMock.stockBatch.create.mockResolvedValueOnce({
      id: 'batch-nfe-1',
      batchNumber: '275243',
    })
    txMock.transaction.create.mockResolvedValueOnce({ id: 'tx-nfe-1' })

    const res = await app.inject({
      method: 'POST',
      url: '/stock-movements/import-nfe',
      payload: {
        nfeAccessKey: '23261201490595000173550010001683621030611403',
        invoiceNumber: '168362',
        date: '2026-12-14',
        unitId,
        supplier: {
          cnpj: '01490595000173',
          legalName: 'DIAGNOCEL COMERCIO E REPRESENTACOES LTDA',
        },
        items: [
          {
            cProd: '00679',
            xProd: 'STA COAG CONTROL N+P 2 X 12 X 1 ML',
            uCom: 'CX',
            qCom: 6,
            vItemNet: 2400,
            ncm: '38221990',
            conversionFactor: 24,
            saveMapping: true,
            variantId,
            lots: [
              {
                batchNumber: '275243',
                quantity: 6,
                manufacturedAt: '2026-02-28',
                expirationDate: '2028-02-29',
              },
            ],
          },
        ],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().code).toBe('ENT-2026-0001')
    expect(res.json().batchesCreated).toBe(1)

    expect(txMock.supplierProductMap.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          supplierId,
          supplierProductCode: '00679',
          variantId,
          conversionFactor: 24,
        }),
      })
    )

    expect(txMock.stockBatch.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          variantId,
          unitId,
          supplierId,
          batchNumber: '275243',
          initialQuantity: 144,
          currentQuantity: 144,
          unitCost: 16.6667,
        }),
      })
    )
  })

  test('segregates 1 NF-e kit line into N components with manual cost share and inherited lot', async () => {
    const varA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const varB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const varC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    const mapId = '99999999-9999-4999-8999-999999999999'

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
    vi.mocked(prisma.stockMovement.findUnique).mockResolvedValueOnce(null)

    txMock.supplier.upsert.mockResolvedValueOnce({
      id: supplierId,
      legalName: 'FORNECEDOR KIT LTDA',
      tradeName: 'KIT LAB',
    })
    txMock.sector.findFirst.mockResolvedValueOnce({
      id: sectorId,
      name: 'Estoque',
    })
    txMock.stockMovement.findFirst.mockResolvedValueOnce(null)
    txMock.stockMovement.create.mockResolvedValueOnce({
      id: movementId,
      code: 'ENT-2026-0002',
    })
    txMock.itemVariant.findUnique
      .mockResolvedValueOnce({
        id: varA,
        brandName: 'Bio',
        ean: null,
        ncm: null,
        item: { id: itemId, name: 'Reagent A' },
      })
      .mockResolvedValueOnce({
        id: varB,
        brandName: 'Bio',
        ean: null,
        ncm: null,
        item: { id: itemId, name: 'Reagent B' },
      })
      .mockResolvedValueOnce({
        id: varC,
        brandName: 'Bio',
        ean: null,
        ncm: null,
        item: { id: itemId, name: 'Reagent C' },
      })
    txMock.supplierProductMap.upsert.mockResolvedValueOnce({ id: mapId })
    txMock.stockBatch.create
      .mockResolvedValueOnce({ id: 'b1' })
      .mockResolvedValueOnce({ id: 'b2' })
      .mockResolvedValueOnce({ id: 'b3' })

    const res = await app.inject({
      method: 'POST',
      url: '/stock-movements/import-nfe',
      payload: {
        nfeAccessKey: '31261116516296000308550040000542011126198847',
        invoiceNumber: '54201',
        date: '2026-12-21',
        unitId,
        supplier: {
          cnpj: '16516296000308',
          legalName: 'FORNECEDOR KIT LTDA',
        },
        items: [
          {
            cProd: 'KIT-HBA1C',
            xProd: 'KIT REAGENTES HBA1C HB-100',
            uCom: 'KIT',
            qCom: 2,
            vItemNet: 1000,
            conversionFactor: 1,
            saveMapping: true,
            splits: [
              { variantId: varA, quantityPerPack: 3, costSharePercent: 80 },
              { variantId: varB, quantityPerPack: 1, costSharePercent: 10 },
              { variantId: varC, quantityPerPack: 1, costSharePercent: 10 },
            ],
            lots: [
              {
                batchNumber: 'KIT-L1',
                quantity: 2,
                expirationDate: '2027-06-30',
              },
            ],
          },
        ],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().batchesCreated).toBe(3)
    expect(txMock.supplierProductSplit.createMany).toHaveBeenCalledWith({
      data: [
        {
          productMapId: mapId,
          variantId: varA,
          quantityPerPack: 3,
          costSharePercent: 80,
        },
        {
          productMapId: mapId,
          variantId: varB,
          quantityPerPack: 1,
          costSharePercent: 10,
        },
        {
          productMapId: mapId,
          variantId: varC,
          quantityPerPack: 1,
          costSharePercent: 10,
        },
      ],
    })
    // Reagent A: 2 * 3 = 6 un, R$ 800 / 6 = 133.3333
    expect(txMock.stockBatch.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          variantId: varA,
          batchNumber: 'KIT-L1',
          initialQuantity: 6,
          unitCost: 133.3333,
        }),
      })
    )
    // Reagent B: 2 * 1 = 2 un, R$ 100 / 2 = 50
    expect(txMock.stockBatch.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          variantId: varB,
          batchNumber: 'KIT-L1',
          initialQuantity: 2,
          unitCost: 50,
        }),
      })
    )
  })

  test('merges N NF-e lines with same groupKey into 1 batch using earliest expiration and weighted cost', async () => {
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
    vi.mocked(prisma.stockMovement.findUnique).mockResolvedValueOnce(null)

    txMock.supplier.upsert.mockResolvedValueOnce({
      id: supplierId,
      legalName: 'FORNECEDOR LTDA',
      tradeName: 'FORN',
    })
    txMock.sector.findFirst.mockResolvedValueOnce({
      id: sectorId,
      name: 'Estoque',
    })
    txMock.stockMovement.findFirst.mockResolvedValueOnce(null)
    txMock.stockMovement.create.mockResolvedValueOnce({
      id: movementId,
      code: 'ENT-2026-0003',
    })
    txMock.itemVariant.findUnique
      .mockResolvedValueOnce({
        id: variantId,
        brandName: 'Medix',
        ean: null,
        ncm: null,
        item: { id: itemId, name: 'Tubo Gel' },
      })
      .mockResolvedValueOnce({
        id: variantId,
        brandName: 'Medix',
        ean: null,
        ncm: null,
        item: { id: itemId, name: 'Tubo Gel' },
      })
    txMock.supplierProductMap.upsert.mockResolvedValue({ id: 'm1' })
    txMock.stockBatch.create.mockResolvedValueOnce({
      id: 'b-merged',
      batchNumber: 'L-CEDO',
    })

    const res = await app.inject({
      method: 'POST',
      url: '/stock-movements/import-nfe',
      payload: {
        nfeAccessKey: '31261116516296000308550040000542011126198848',
        invoiceNumber: '54202',
        date: '2026-12-21',
        unitId,
        supplier: {
          cnpj: '16516296000308',
          legalName: 'FORNECEDOR LTDA',
        },
        items: [
          {
            cProd: 'PROD-1',
            xProd: 'Tubo Gel Lote Novo',
            uCom: 'UN',
            qCom: 100,
            vItemNet: 100,
            conversionFactor: 1,
            saveMapping: false,
            groupKey: 'Grupo A',
            variantId,
            lots: [
              {
                batchNumber: 'L-TARDE',
                quantity: 100,
                expirationDate: '2028-12-31',
              },
            ],
          },
          {
            cProd: 'PROD-2',
            xProd: 'Tubo Gel Lote Antigo',
            uCom: 'UN',
            qCom: 100,
            vItemNet: 200,
            conversionFactor: 1,
            saveMapping: false,
            groupKey: 'Grupo A',
            variantId,
            lots: [
              {
                batchNumber: 'L-CEDO',
                quantity: 100,
                expirationDate: '2027-03-15',
              },
            ],
          },
        ],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().batchesCreated).toBe(1)
    expect(txMock.stockBatch.create).toHaveBeenCalledTimes(1)
    expect(txMock.stockBatch.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          variantId,
          batchNumber: 'L-CEDO',
          initialQuantity: 200,
          currentQuantity: 200,
          unitCost: 1.5, // (100 + 200) / 200
        }),
      })
    )
  })
})
