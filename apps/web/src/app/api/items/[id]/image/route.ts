import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

const API_BASE_URL = 'http://localhost:3131'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const cookieStore = await cookies()
  const token = cookieStore.get('token')?.value

  if (!token) {
    return NextResponse.json({ message: 'Não autenticado.' }, { status: 401 })
  }

  const { id } = await context.params
  const version = request.nextUrl.searchParams.get('v')
  const query = version ? `?v=${encodeURIComponent(version)}` : ''

  try {
    const upstream = await fetch(
      `${API_BASE_URL}/items/${encodeURIComponent(id)}/image${query}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(request.headers.get('if-none-match')
            ? {
                'If-None-Match': request.headers.get('if-none-match') as string,
              }
            : {}),
        },
        cache: 'no-store',
      }
    )

    if (upstream.status === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ...(upstream.headers.get('etag')
            ? { ETag: upstream.headers.get('etag') as string }
            : {}),
          'Cache-Control': version
            ? 'private, max-age=31536000, immutable'
            : 'private, max-age=300',
        },
      })
    }

    if (!upstream.ok) {
      return new NextResponse(null, { status: upstream.status })
    }

    const bytes = await upstream.arrayBuffer()
    const contentType =
      upstream.headers.get('content-type') || 'application/octet-stream'
    const etag = upstream.headers.get('etag')
    const cacheControl =
      upstream.headers.get('cache-control') ||
      (version
        ? 'private, max-age=31536000, immutable'
        : 'private, max-age=300')

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
        ...(etag ? { ETag: etag } : {}),
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return NextResponse.json(
      { message: 'Erro de comunicação ao buscar a imagem do item.' },
      { status: 502 }
    )
  }
}
