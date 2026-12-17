import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

const API_BASE_URL = 'http://localhost:3131'

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const cookieStore = await cookies()
  const token = cookieStore.get('token')?.value

  if (!token) {
    return NextResponse.json({ message: 'Não autenticado.' }, { status: 401 })
  }

  const { id } = await context.params

  try {
    const upstream = await fetch(
      `${API_BASE_URL}/sefaz/inbox/${encodeURIComponent(id)}/xml`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
      }
    )

    if (!upstream.ok) {
      let message = 'Não foi possível baixar o XML da NF-e.'
      try {
        const err = (await upstream.json()) as { message?: string }
        if (err?.message) message = err.message
      } catch {}
      return NextResponse.json({ message }, { status: upstream.status })
    }

    const xmlText = await upstream.text()
    const contentDisposition =
      upstream.headers.get('content-disposition') ||
      `attachment; filename="NFe-${id}.xml"`

    return new NextResponse(xmlText, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Disposition': contentDisposition,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return NextResponse.json(
      { message: 'Erro de comunicação ao baixar o arquivo XML.' },
      { status: 502 }
    )
  }
}
