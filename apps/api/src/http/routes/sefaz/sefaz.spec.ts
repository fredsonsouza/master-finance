import { prisma } from '@/lib/prisma'
import fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import forge from 'node-forge'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { BadRequestError } from '../_errors/bad-request-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'
import { sefazRoutes } from './sefaz'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    unit: { findUnique: vi.fn() },
    fiscalCertificate: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    sefazInboxDocument: {
      groupBy: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    sefazTag: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  },
}))

function createSyntheticPfxBase64(cn: string, password: string): string {
  const keys = forge.pki.rsa.generateKeyPair(1024)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = 'ABCD01'
  const now = new Date()
  cert.validity.notBefore = new Date(now.getTime() - 60_000)
  cert.validity.notAfter = new Date(now.getTime() + 180 * 86_400_000)
  cert.setSubject([{ name: 'commonName', value: cn }])
  cert.setIssuer([{ name: 'commonName', value: 'AC TESTE' }])
  cert.sign(keys.privateKey, forge.md.sha256.create())

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, {
    algorithm: '3des',
  })
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes()
  return Buffer.from(p12Der, 'binary').toString('base64')
}

describe('SEFAZ DF-e Routes Unit Tests', () => {
  let app: ReturnType<typeof fastify>
  const adminId = '11111111-1111-4111-8111-111111111111'
  const stockUserId = '11111111-1111-4111-8111-111111111112'
  const basicUserId = '11111111-1111-4111-8111-111111111113'
  const certId = '22222222-2222-4222-8222-222222222222'
  const docId = '33333333-3333-4333-8333-333333333333'

  let currentSub = adminId
  const prevKey = process.env.FISCAL_ENCRYPTION_KEY

  beforeEach(async () => {
    vi.clearAllMocks()
    process.env.FISCAL_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    currentSub = adminId
    app = fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.setErrorHandler((error: any, _req: any, reply: any) => {
      if (error instanceof UnauthorizedError) {
        return reply.status(401).send({ message: error.message })
      }
      if (error instanceof BadRequestError) {
        return reply.status(400).send({ message: error.message })
      }
      return reply.status(500).send({ message: error.message })
    })
    app.decorateRequest('jwtVerify', async () => ({ sub: currentSub }))
    await app.register(sefazRoutes)
    await app.ready()
  })

  afterEach(async () => {
    if (prevKey === undefined) {
      Reflect.deleteProperty(process.env, 'FISCAL_ENCRYPTION_KEY')
    } else {
      process.env.FISCAL_ENCRYPTION_KEY = prevKey
    }
    await app.close()
  })

  test('blocks non-ADMIN from uploading an A1 certificate', async () => {
    currentSub = stockUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: stockUserId,
      role: 'EMPLOYEE',
      permissions: ['transactions:manage'],
    } as any)

    const res = await app.inject({
      method: 'POST',
      url: '/sefaz/certificates',
      payload: {
        pfxBase64: 'A'.repeat(100),
        password: 'secret',
      },
    })

    expect(res.statusCode).toBe(401)
  })

  test('blocks basic employee without transactions:manage from SEFAZ inbox', async () => {
    currentSub = basicUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: basicUserId,
      role: 'EMPLOYEE',
      permissions: [],
    } as any)

    const res = await app.inject({
      method: 'GET',
      url: '/sefaz/inbox',
    })

    expect(res.statusCode).toBe(401)
  })

  test('allows ADMIN to register an encrypted A1 certificate and preserves lastNsu on renewal', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: adminId,
      role: 'ADMIN',
      permissions: [],
    } as any)

    const pfxBase64 = createSyntheticPfxBase64(
      'CORREIA & ALENCAR LTDA:07461260000375',
      'senha2026'
    )

    // Renewal flow: CNPJ already exists with lastNsu
    vi.mocked(prisma.fiscalCertificate.findUnique).mockResolvedValue({
      id: certId,
      cnpj: '07461260000375',
      companyName: 'CORREIA & ALENCAR LTDA',
      lastNsu: '000000000000420',
    } as any)

    const validUntil = new Date(Date.now() + 180 * 86_400_000)
    vi.mocked(prisma.fiscalCertificate.update).mockResolvedValue({
      id: certId,
      cnpj: '07461260000375',
      companyName: 'CORREIA & ALENCAR LTDA',
      validUntil,
      lastNsu: '000000000000420',
    } as any)

    const res = await app.inject({
      method: 'POST',
      url: '/sefaz/certificates',
      payload: {
        pfxBase64,
        password: 'senha2026',
        label: 'Matriz',
        renewIfExists: true,
      },
    })

    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.cnpj).toBe('07461260000375')
    expect(body.renewed).toBe(true)

    // Ensure update did NOT overwrite lastNsu
    const updateCall = vi.mocked(prisma.fiscalCertificate.update).mock
      .calls[0][0]
    expect((updateCall.data as any).lastNsu).toBeUndefined()
    expect(updateCall.data.encryptedPfx).not.toBe(pfxBase64)
  })

  test('prevents discarding an already IMPORTED NF-e and allows restoring a DISCARDED NF-e', async () => {
    currentSub = stockUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: stockUserId,
      role: 'EMPLOYEE',
      permissions: ['transactions:manage'],
    } as any)

    vi.mocked(prisma.sefazInboxDocument.findUnique).mockResolvedValueOnce({
      id: docId,
      inboxStatus: 'IMPORTED',
    } as any)

    const discardRes = await app.inject({
      method: 'PATCH',
      url: `/sefaz/inbox/${docId}/discard`,
      payload: { reason: 'Despesa administrativa' },
    })
    expect(discardRes.statusCode).toBe(400)

    vi.mocked(prisma.sefazInboxDocument.findUnique).mockResolvedValueOnce({
      id: docId,
      accessKey: '23261201490595000173550010001683621030611403',
      invoiceNumber: '168362',
      supplierName: 'DIAGNOCEL',
      nfeSituation: 'AUTHORIZED',
      inboxStatus: 'DISCARDED',
      xmlContent: '<nfeProc />',
    } as any)
    vi.mocked(prisma.sefazInboxDocument.update).mockResolvedValueOnce({
      id: docId,
      inboxStatus: 'READY_TO_IMPORT',
    } as any)

    const restoreRes = await app.inject({
      method: 'PATCH',
      url: `/sefaz/inbox/${docId}/restore`,
    })
    expect(restoreRes.statusCode).toBe(200)
    expect(restoreRes.json().inboxStatus).toBe('READY_TO_IMPORT')
  })

  test('allows EMPLOYEE with sefaz:inbox to read inbox and blocks without it', async () => {
    currentSub = stockUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: stockUserId,
      role: 'EMPLOYEE',
      permissions: ['sefaz:inbox'],
    } as any)
    vi.mocked(prisma.sefazInboxDocument.groupBy).mockResolvedValueOnce([])
    vi.mocked(prisma.sefazInboxDocument.count).mockResolvedValueOnce(0)
    vi.mocked(prisma.sefazInboxDocument.findMany).mockResolvedValueOnce([])

    const res = await app.inject({
      method: 'GET',
      url: '/sefaz/inbox',
    })
    expect(res.statusCode).toBe(200)
  })

  test('allows EMPLOYEE with sefaz:manage to manage A1 certificates', async () => {
    currentSub = stockUserId
    const pfxBase64 = createSyntheticPfxBase64(
      'MASTERCLIN:07461260000375',
      'senha2026'
    )

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: stockUserId,
      role: 'EMPLOYEE',
      permissions: ['sefaz:manage'],
    } as any)
    vi.mocked(prisma.fiscalCertificate.findUnique).mockResolvedValueOnce(null)
    vi.mocked(prisma.fiscalCertificate.create).mockResolvedValueOnce({
      id: certId,
      cnpj: '07461260000375',
      label: 'Matriz',
      companyName: 'MASTERCLIN',
      validUntil: new Date(Date.now() + 180 * 86_400_000),
    } as any)

    const res = await app.inject({
      method: 'POST',
      url: '/sefaz/certificates',
      payload: {
        pfxBase64,
        password: 'senha2026',
        label: 'Matriz',
      },
    })
    expect(res.statusCode).toBe(201)
  })

  test('supports creating a custom SEFAZ tag, rejecting duplicates, and assigning/clearing on an NF-e', async () => {
    const tagId = '44444444-4444-4444-8444-444444444444'
    currentSub = stockUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: stockUserId,
      role: 'EMPLOYEE',
      permissions: ['transactions:manage'],
    } as any)

    // Create tag
    vi.mocked(prisma.sefazTag.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ sortOrder: 6 } as any)
    vi.mocked(prisma.sefazTag.create).mockResolvedValueOnce({
      id: tagId,
      name: '7 - GASTROSERVICE',
      color: 'teal',
      sortOrder: 7,
      active: true,
    } as any)

    const createRes = await app.inject({
      method: 'POST',
      url: '/sefaz/tags',
      payload: { name: '7 - GASTROSERVICE', color: 'teal' },
    })
    expect(createRes.statusCode).toBe(201)
    expect(createRes.json().tag.name).toBe('7 - GASTROSERVICE')

    // Reject duplicate tag name
    vi.mocked(prisma.sefazTag.findFirst).mockResolvedValueOnce({
      id: tagId,
    } as any)
    const dupRes = await app.inject({
      method: 'POST',
      url: '/sefaz/tags',
      payload: { name: '7 - gastroservice', color: 'teal' },
    })
    expect(dupRes.statusCode).toBe(400)

    // Assign tag to NF-e
    vi.mocked(prisma.sefazInboxDocument.findUnique).mockResolvedValueOnce({
      id: docId,
      invoiceNumber: '168362',
      accessKey: '23261201490595000173550010001683621030611403',
    } as any)
    vi.mocked(prisma.sefazTag.findUnique).mockResolvedValueOnce({
      id: tagId,
      name: '7 - GASTROSERVICE',
      color: 'teal',
    } as any)
    vi.mocked(prisma.sefazInboxDocument.update).mockResolvedValueOnce({
      id: docId,
    } as any)

    const assignRes = await app.inject({
      method: 'PATCH',
      url: `/sefaz/inbox/${docId}/tag`,
      payload: { tagId },
    })
    expect(assignRes.statusCode).toBe(200)
    expect(assignRes.json()).toEqual({
      id: docId,
      tag: { id: tagId, name: '7 - GASTROSERVICE', color: 'teal' },
    })

    // Clear tag
    vi.mocked(prisma.sefazInboxDocument.findUnique).mockResolvedValueOnce({
      id: docId,
      invoiceNumber: '168362',
      accessKey: '23261201490595000173550010001683621030611403',
    } as any)
    vi.mocked(prisma.sefazInboxDocument.update).mockResolvedValueOnce({
      id: docId,
    } as any)

    const clearRes = await app.inject({
      method: 'PATCH',
      url: `/sefaz/inbox/${docId}/tag`,
      payload: { tagId: null },
    })
    expect(clearRes.statusCode).toBe(200)
    expect(clearRes.json()).toEqual({ id: docId, tag: null })
  })

  test('filters GET /sefaz/inbox?tagId=NONE to untagged NF-es only', async () => {
    currentSub = stockUserId
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: stockUserId,
      role: 'EMPLOYEE',
      permissions: ['sefaz:inbox'],
    } as any)
    vi.mocked(prisma.sefazInboxDocument.groupBy).mockResolvedValueOnce([])
    vi.mocked(prisma.sefazInboxDocument.count).mockResolvedValueOnce(0)
    vi.mocked(prisma.sefazInboxDocument.findMany).mockResolvedValueOnce([])

    const res = await app.inject({
      method: 'GET',
      url: '/sefaz/inbox?tagId=NONE',
    })
    expect(res.statusCode).toBe(200)
    expect(prisma.sefazInboxDocument.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tagId: null }),
      })
    )
  })
})
