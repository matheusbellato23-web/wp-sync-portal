import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { getSyncConfig, hasTargetCredentials } from '@/lib/config'
import { triggerBatchProcessing } from '@/lib/batch-runner'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batches = await prisma.syncBatch.findMany({
    orderBy: { createdAt: 'desc' },
    take: 30,
  })

  return NextResponse.json({ batches })
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const config = await getSyncConfig()
    if (!hasTargetCredentials(config)) {
      return NextResponse.json(
        {
          error:
            'Configure o usuário e a Senha de Aplicativo do WordPress destino antes de iniciar um lote.',
        },
        { status: 400 }
      )
    }

    const body = await request.json()
    const rawItems: Array<{ id: number; title?: string; date?: string }> = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.sourcePostIds)
      ? body.sourcePostIds.map((id: number) => ({ id: Number(id) }))
      : []

    const uniqueMap = new Map<number, { id: number; title: string; date: string }>()
    for (const item of rawItems) {
      const numId = Number(item.id)
      if (!Number.isNaN(numId) && numId > 0 && !uniqueMap.has(numId)) {
        uniqueMap.set(numId, {
          id: numId,
          title: String(item.title || `Matéria #${numId}`),
          date: String(item.date || ''),
        })
      }
    }

    const uniqueItems = Array.from(uniqueMap.values())
    if (uniqueItems.length === 0) {
      return NextResponse.json({ error: 'Selecione ao menos uma matéria.' }, { status: 400 })
    }

    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 120)
        : `Lote de ${uniqueItems.length} matéria(s)`

    const targetStatus = body.targetStatus === 'publish' ? 'publish' : 'draft'
    const dateMode =
      body.dateMode === 'original' || body.dateMode === 'custom' ? body.dateMode : 'now'
    const customStartDate =
      dateMode === 'custom' && typeof body.customStartDate === 'string'
        ? body.customStartDate
        : null
    const staggerMinutes = Math.max(0, Math.min(1440, Number(body.staggerMinutes || 0) || 0))
    const rehostInlineImages =
      typeof body.rehostInlineImages === 'boolean'
        ? body.rehostInlineImages
        : config.rehostInlineImages

    const batch = await prisma.syncBatch.create({
      data: {
        name,
        status: 'QUEUED',
        totalItems: uniqueItems.length,
        targetStatus,
        dateMode,
        customStartDate,
        staggerMinutes,
        rehostInlineImages,
        items: {
          create: uniqueItems.map((it) => ({
            sourcePostId: it.id,
            sourceTitle: it.title,
            sourceDate: it.date,
            status: 'PENDING',
          })),
        },
      },
    })

    triggerBatchProcessing(batch.id)

    return NextResponse.json({ ok: true, batch })
  } catch (err: any) {
    console.error('Create batch error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao criar lote de replicação.' },
      { status: 500 }
    )
  }
}
