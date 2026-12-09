import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'

export async function GET(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const limit = Math.min(200, Math.max(10, Number(searchParams.get('limit') || '50') || 50))

  const [posts, logs] = await Promise.all([
    prisma.syncedPost.findMany({
      orderBy: { updatedAt: 'desc' },
      take: limit,
    }),
    prisma.syncLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
  ])

  return NextResponse.json({ posts, logs })
}
