import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { syncBatchCounters, triggerBatchProcessing } from '@/lib/batch-runner'

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batch = await prisma.syncBatch.findUnique({
    where: { id: params.id },
    include: {
      items: {
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  if (!batch) {
    return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })
  }

  return NextResponse.json({ batch })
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
 * POST retries all FAILED items inside a batch.
 */
export async function POST(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const batch = await prisma.syncBatch.findUnique({ where: { id: params.id } })
  if (!batch) {
    return NextResponse.json({ error: 'Lote não encontrado.' }, { status: 404 })
  }

  const updated = await prisma.syncBatchItem.updateMany({
    where: { batchId: params.id, status: 'FAILED' },
    data: { status: 'PENDING', errorMessage: null, processedAt: null },
  })

  if (updated.count === 0) {
    return NextResponse.json({ error: 'Não há itens com erro para reenviar.' }, { status: 400 })
  }

  await prisma.syncBatch.update({
    where: { id: params.id },
    data: { status: 'QUEUED', finishedAt: null },
  })
  await syncBatchCounters(params.id)
  triggerBatchProcessing(params.id)

  return NextResponse.json({ ok: true, retriedCount: updated.count })
}
