import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { comparePassword, getCurrentAdmin, hashPassword } from '@/lib/auth'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }
  const dbUser = await prisma.user.findUnique({
    where: { id: admin.userId },
    select: { id: true, email: true, name: true, role: true, onboardingDismissed: true },
  })
  return NextResponse.json({
    user: {
      id: admin.userId,
      email: admin.email,
      name: dbUser?.name || admin.name,
      role: admin.role,
      onboardingDismissed: Boolean(dbUser?.onboardingDismissed),
    },
  })
}

export async function PUT(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const name = typeof body.name === 'string' ? body.name.trim() : undefined
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''

    const updateData: { name?: string; password?: string; onboardingDismissed?: boolean } = {}
    if (name && name.length >= 2) {
      updateData.name = name
    }
    if (typeof body.onboardingDismissed === 'boolean') {
      updateData.onboardingDismissed = body.onboardingDismissed
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: 'A nova senha deve ter no mínimo 6 caracteres.' },
          { status: 400 }
        )
      }
      const dbUser = await prisma.user.findUnique({ where: { id: admin.userId } })
      if (!dbUser || !(await comparePassword(currentPassword, dbUser.password))) {
        return NextResponse.json({ error: 'Senha atual incorreta.' }, { status: 400 })
      }
      updateData.password = await hashPassword(newPassword)
    }

    const updated = await prisma.user.update({
      where: { id: admin.userId },
      data: updateData,
      select: { id: true, email: true, name: true, role: true, onboardingDismissed: true },
    })

    return NextResponse.json({ ok: true, user: updated })
  } catch (err) {
    console.error('Profile update error:', err)
    return NextResponse.json({ error: 'Erro ao atualizar perfil.' }, { status: 500 })
  }
}
