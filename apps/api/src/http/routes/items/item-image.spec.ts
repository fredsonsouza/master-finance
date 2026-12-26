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
import { itemImageRoutes } from './item-image'

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    item: { findUnique: vi.fn() },
    itemImage: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}))

vi.mock('@/lib/audit', () => ({
  logAction: vi.fn().mockResolvedValue(undefined),
}))

// Minimal valid WebP header (>= 16 bytes)
const VALID_WEBP_BYTES = Buffer.from([
  0x52,
  0x49,
  0x46,
  0x46, // RIFF
  0x24,
  0x00,
  0x00,
  0x00, // size
  0x57,
  0x45,
  0x42,
  0x50, // WEBP
  0x56,
  0x50,
  0x38,
  0x20, // VP8
  0x18,
  0x00,
  0x00,
  0x00,
])
const VALID_WEBP_DATA_URL = `data:image/webp;base64,${VALID_WEBP_BYTES.toString('base64')}`

describe('Item Image Routes', () => {
  let app: ReturnType<typeof fastify>
  const userId = '11111111-1111-4111-8111-111111111111'
  const itemId = '22222222-2222-4222-8222-222222222222'
  const updatedAt = new Date('2026-12-26T12:00:00.000Z')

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
      if (error instanceof ResourceNotFoundError) {
        return reply.status(404).send({ message: error.message })
      }
      if (error instanceof BadRequestError) {
        return reply.status(400).send({ message: error.message })
      }
      return reply.status(500).send({ message: error.message })
    })
    await app.register(itemImageRoutes)
  })

  test('PATCH /items/:id/image saves valid WebP binary and returns metadata', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId: null,
      permissions: [],
    } as any)
    vi.mocked(prisma.item.findUnique).mockResolvedValueOnce({
      id: itemId,
      name: 'Seringa 5ml',
    } as any)
    vi.mocked(prisma.itemImage.upsert).mockResolvedValueOnce({
      updatedAt,
      sizeBytes: VALID_WEBP_BYTES.byteLength,
    } as any)

    const res = await app.inject({
      method: 'PATCH',
      url: `/items/${itemId}/image`,
      payload: { imageDataUrl: VALID_WEBP_DATA_URL },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      itemId,
      hasImage: true,
      imageUpdatedAt: updatedAt.toISOString(),
      sizeBytes: VALID_WEBP_BYTES.byteLength,
    })
    expect(prisma.itemImage.upsert).toHaveBeenCalledTimes(1)
  })

  test('PATCH /items/:id/image rejects spoofed file failing magic bytes check', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId: null,
      permissions: [],
    } as any)
    vi.mocked(prisma.item.findUnique).mockResolvedValueOnce({
      id: itemId,
      name: 'Seringa 5ml',
    } as any)

    const fakePayload = `data:image/png;base64,${Buffer.from('not-a-real-png-file-content').toString('base64')}`

    const res = await app.inject({
      method: 'PATCH',
      url: `/items/${itemId}/image`,
      payload: { imageDataUrl: fakePayload },
    })

    expect(res.statusCode).toBe(400)
    expect(prisma.itemImage.upsert).not.toHaveBeenCalled()
  })

  test('PATCH /items/:id/image removes photo when imageDataUrl is null', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'ADMIN',
      unitId: null,
      permissions: [],
    } as any)
    vi.mocked(prisma.item.findUnique).mockResolvedValueOnce({
      id: itemId,
      name: 'Seringa 5ml',
    } as any)
    vi.mocked(prisma.itemImage.deleteMany).mockResolvedValueOnce({ count: 1 })

    const res = await app.inject({
      method: 'PATCH',
      url: `/items/${itemId}/image`,
      payload: { imageDataUrl: null },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      itemId,
      hasImage: false,
      imageUpdatedAt: null,
      sizeBytes: null,
    })
    expect(prisma.itemImage.deleteMany).toHaveBeenCalledWith({
      where: { itemId },
    })
  })

  test('PATCH /items/:id/image blocks user without items:manage permission', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: userId,
      role: 'EMPLOYEE',
      unitId: null,
      permissions: ['transactions:manage'],
    } as any)

    const res = await app.inject({
      method: 'PATCH',
      url: `/items/${itemId}/image`,
      payload: { imageDataUrl: VALID_WEBP_DATA_URL },
    })

    expect(res.statusCode).toBe(401)
    expect(prisma.itemImage.upsert).not.toHaveBeenCalled()
  })

  test('GET /items/:id/image returns binary with cache headers and supports 304 ETag', async () => {
    vi.mocked(prisma.user.findUnique)
      .mockResolvedValueOnce({ id: userId } as any)
      .mockResolvedValueOnce({ id: userId } as any)
    vi.mocked(prisma.itemImage.findUnique)
      .mockResolvedValueOnce({
        mimeType: 'image/webp',
        data: new Uint8Array(VALID_WEBP_BYTES),
        updatedAt,
      } as any)
      .mockResolvedValueOnce({
        mimeType: 'image/webp',
        data: new Uint8Array(VALID_WEBP_BYTES),
        updatedAt,
      } as any)

    const res1 = await app.inject({
      method: 'GET',
      url: `/items/${itemId}/image?v=${updatedAt.getTime()}`,
    })

    expect(res1.statusCode).toBe(200)
    expect(res1.headers['content-type']).toBe('image/webp')
    expect(res1.headers['cache-control']).toBe(
      'private, max-age=31536000, immutable'
    )
    expect(res1.headers['x-content-type-options']).toBe('nosniff')
    expect(res1.rawPayload.equals(VALID_WEBP_BYTES)).toBe(true)

    const etag = res1.headers.etag as string
    const res2 = await app.inject({
      method: 'GET',
      url: `/items/${itemId}/image?v=${updatedAt.getTime()}`,
      headers: { 'if-none-match': etag },
    })

    expect(res2.statusCode).toBe(304)
  })
})
