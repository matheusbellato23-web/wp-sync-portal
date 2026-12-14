import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { getSyncConfig } from '@/lib/config'
import { syncBatchCounters, triggerBatchProcessing } from '@/lib/batch-runner'

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const [batch, config] = await Promise.all([
    prisma.syncBatch.findUnique({
      where: { id: params.id },
      include: {
        items: {
          orderBy: { createdAt: 'asc' },
        },
      },
    }),
    getSyncConfig(),
  ])

  if (!batch) {
    return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })
  }

  return NextResponse.json({
    batch,
    targetUrl: config.targetUrl,
    targetName: config.targetName,
  })
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batch = await prisma.syncBatch.findUnique({ where: { id: params.id } })
  if (!batch) {
    return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })
  }

  await prisma.syncBatch.update({
    where: { id: params.id },
    data: { status: 'CANCELLED', finishedAt: new Date() },
  })

  return NextResponse.json({ ok: true })
}

/**
 * POST retries FAILED items and/or resumes remaining PENDING items inside a batch.
 * Optional JSON body: { action?: 'retry_failed' | 'resume' | 'retry_all' }
 */
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batch = await prisma.syncBatch.findUnique({ where: { id: params.id } })
  if (!batch) {
    return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })
  }

  const body = await request.json().catch(() => ({}))
  const action =
    body?.action === 'resume' || body?.action === 'retry_all' || body?.action === 'retry_failed'
      ? body.action
      : 'retry_failed'

  let retriedCount = 0

  if (action === 'retry_failed' || action === 'retry_all') {
    const updated = await prisma.syncBatchItem.updateMany({
      where: { batchId: params.id, status: 'FAILED' },
      data: { status: 'PENDING', errorMessage: null, processedAt: null },
    })
    retriedCount += updated.count
  }

  if (action === 'resume' || action === 'retry_all') {
    // Also recover any orphaned PROCESSING item just in case
    await prisma.syncBatchItem.updateMany({
      where: { batchId: params.id, status: 'PROCESSING' },
      data: { status: 'PENDING', errorMessage: null },
    })
  }

  const pendingCount = await prisma.syncBatchItem.count({
    where: { batchId: params.id, status: 'PENDING' },
  })

  if (pendingCount === 0) {
    return NextResponse.json(
      { error: 'Não há itens pendentes ou com erro para processar neste lote.' },
      { status: 400 }
    )
  }

  await prisma.syncBatch.update({
    where: { id: params.id },
    data: { status: 'QUEUED', finishedAt: null },
  })
  await syncBatchCounters(params.id)
  triggerBatchProcessing(params.id)

  return NextResponse.json({ ok: true, retriedCount, pendingCount })
}
