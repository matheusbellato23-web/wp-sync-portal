import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { comparePassword, createSessionToken, setAdminSessionCookie } from '@/lib/auth'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const email = String(body.email || '').trim().toLowerCase()
    const password = String(body.password || '')

    if (!email || !password) {
      return NextResponse.json({ error: 'Informe e-mail e senha.' }, { status: 400 })
    }

    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) {
      return NextResponse.json({ error: 'E-mail ou senha inválidos.' }, { status: 401 })
    }

    const valid = await comparePassword(password, user.password)
    if (!valid) {
      return NextResponse.json({ error: 'E-mail ou senha inválidos.' }, { status: 401 })
    }

    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name || 'Redação',
      role: user.role,
    })

    const res = NextResponse.json({
      ok: true,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    })
    const isHttps =
      request.url.startsWith('https://') ||
      request.headers.get('x-forwarded-proto') === 'https'
    setAdminSessionCookie(res, token, isHttps)
    return res
  } catch (err) {
    console.error('Login error:', err)
    return NextResponse.json({ error: 'Erro interno ao autenticar.' }, { status: 500 })
  }
}
