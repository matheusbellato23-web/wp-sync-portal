import { prisma } from '@/lib/prisma'
import { getSyncConfig, hasTargetCredentials, normalizeBaseUrl } from '@/lib/config'
import { fromBrazilDateTimeLocal, toWpBrazilDateTime } from '@/lib/date'
import { normalizeTitleForMatch } from '@/lib/formatArticleHtml'
import { replicateSourcePost } from '@/lib/replicator'
import {
  buildWpAuthHeader,
  fetchSourcePostFull,
  fetchTargetPostsIndex,
  findMatchInTargetIndex,
} from '@/lib/wp-client'

const globalRunner = globalThis as unknown as {
  __activeBatchIds?: Set<string>
}

function getActiveSet(): Set<string> {
  if (!globalRunner.__activeBatchIds) {
    globalRunner.__activeBatchIds = new Set<string>()
  }
  return globalRunner.__activeBatchIds
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function triggerBatchProcessing(batchId: string) {
  const active = getActiveSet()
  if (active.has(batchId)) return
  active.add(batchId)

  // Fire-and-forget async worker inside the Node process
  runBatchWorker(batchId)
    .catch((err) => {
      console.error(`[BatchRunner] Fatal error on batch ${batchId}:`, err)
    })
    .finally(() => {
      active.delete(batchId)
    })
}

async function runBatchWorker(batchId: string) {
  const config = await getSyncConfig()
  if (!hasTargetCredentials(config)) {
    await prisma.syncBatch.update({
      where: { id: batchId },
      data: { status: 'FAILED', finishedAt: new Date() },
    })
    await prisma.syncLog.create({
      data: {
        type: 'BATCH',
        level: 'ERROR',
        message: `Lote ${batchId} falhou: credenciais do WordPress destino não configuradas.`,
      },
    })
    return
  }

  const batch = await prisma.syncBatch.findUnique({
    where: { id: batchId },
    include: { items: { where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' } } },
  })
  if (!batch) return

  await prisma.syncBatch.update({
    where: { id: batchId },
    data: { status: 'RUNNING', startedAt: batch.startedAt || new Date() },
  })

  const sourceUrl = normalizeBaseUrl(config.sourceUrl)
  const targetUrl = normalizeBaseUrl(config.targetUrl)
  const authHeader = buildWpAuthHeader(config.targetUsername, config.targetAppPassword)

  // Pre-load target index once for duplicate guard
  const targetIndex = await fetchTargetPostsIndex(targetUrl, {
    authHeader,
    forceRefresh: true,
  })

  const baseCustomDate =
    batch.dateMode === 'custom' && batch.customStartDate
      ? fromBrazilDateTimeLocal(batch.customStartDate)
      : null

  let successOffsetIndex = 0

  for (const item of batch.items) {
    // Check if user cancelled the batch
    const freshBatch = await prisma.syncBatch.findUnique({
      where: { id: batchId },
      select: { status: true },
    })
    if (!freshBatch || freshBatch.status === 'CANCELLED') {
      break
    }

    await prisma.syncBatchItem.update({
      where: { id: item.id },
      data: { status: 'PROCESSING', errorMessage: null },
    })

    try {
      // Duplicate check in local DB
      const alreadySynced = await prisma.syncedPost.findUnique({
        where: {
          sourceUrl_sourcePostId_targetUrl: {
            sourceUrl,
            sourcePostId: item.sourcePostId,
            targetUrl,
          },
        },
      })

      if (alreadySynced && alreadySynced.status === 'SYNCED' && alreadySynced.targetPostId) {
        await prisma.syncBatchItem.update({
          where: { id: item.id },
          data: {
            status: 'SKIPPED',
            targetPostId: alreadySynced.targetPostId,
            targetLink: alreadySynced.targetLink,
            errorMessage: 'Já replicada anteriormente pelo portal.',
            processedAt: new Date(),
          },
        })
        await syncBatchCounters(batchId)
        continue
      }

      // Duplicate check against live target WordPress posts
      const sourcePreview = await fetchSourcePostFull(sourceUrl, item.sourcePostId)
      const targetMatch = findMatchInTargetIndex(
        { slug: sourcePreview.slug, title: sourcePreview.title },
        targetIndex
      )

      if (targetMatch) {
        await prisma.syncBatchItem.update({
          where: { id: item.id },
          data: {
            sourceTitle: sourcePreview.title,
            sourceDate: sourcePreview.date,
            status: 'SKIPPED',
            targetPostId: targetMatch.id,
            targetLink: targetMatch.link,
            errorMessage: 'Matéria já encontrada publicada no WordPress destino.',
            processedAt: new Date(),
          },
        })
        await syncBatchCounters(batchId)
        continue
      }

      // Compute date override if custom + optional stagger
      let dateMode: 'now' | 'original' | 'custom' = 'now'
      let customDateBrazil: string | undefined

      if (batch.dateMode === 'original') {
        dateMode = 'original'
      } else if (batch.dateMode === 'custom' && baseCustomDate) {
        dateMode = 'custom'
        const dt = new Date(
          baseCustomDate.getTime() + successOffsetIndex * (batch.staggerMinutes || 0) * 60_000
        )
        customDateBrazil = toWpBrazilDateTime(dt)
      } else if (batch.dateMode === 'now' && (batch.staggerMinutes || 0) > 0) {
        dateMode = 'custom'
        const dt = new Date(Date.now() + successOffsetIndex * batch.staggerMinutes * 60_000)
        customDateBrazil = toWpBrazilDateTime(dt)
      }

      const result = await replicateSourcePost(item.sourcePostId, {
        status: batch.targetStatus === 'draft' ? 'draft' : 'publish',
        dateMode,
        customDateBrazil,
        rehostInlineImages: batch.rehostInlineImages,
        mode: 'BATCH',
      })

      successOffsetIndex++

      // Add newly created post to local targetIndex so later items can't collide
      targetIndex.push({
        id: result.targetPostId,
        date: result.publishedAt,
        slug: result.targetSlug,
        link: result.targetLink,
        title: sourcePreview.title,
        normalizedTitle: normalizeTitleForMatch(sourcePreview.title),
        status: result.targetStatus,
      })

      await prisma.syncBatchItem.update({
        where: { id: item.id },
        data: {
          sourceTitle: sourcePreview.title,
          sourceDate: sourcePreview.date,
          status: 'SUCCESS',
          targetPostId: result.targetPostId,
          targetLink: result.targetLink,
          scheduledDate: result.publishedAt,
          errorMessage: result.warnings.length > 0 ? result.warnings.join(' | ') : null,
          processedAt: new Date(),
        },
      })
    } catch (err: any) {
      await prisma.syncBatchItem.update({
        where: { id: item.id },
        data: {
          status: 'FAILED',
          errorMessage: err?.message || 'Erro ao replicar matéria.',
          processedAt: new Date(),
        },
      })
    }

    await syncBatchCounters(batchId)
    await sleep(600)
  }

  const finalBatch = await prisma.syncBatch.findUnique({ where: { id: batchId } })
  if (finalBatch && finalBatch.status !== 'CANCELLED') {
    await syncBatchCounters(batchId)
    await prisma.syncBatch.update({
      where: { id: batchId },
      data: { status: 'COMPLETED', finishedAt: new Date() },
    })

    const updated = await prisma.syncBatch.findUnique({ where: { id: batchId } })
    await prisma.syncLog.create({
      data: {
        type: 'BATCH',
        level: (updated?.failedItems || 0) > 0 ? 'WARN' : 'SUCCESS',
        message: `Lote "${finalBatch.name}" concluído: ${updated?.successItems || 0} replicada(s), ${updated?.skippedItems || 0} ignorada(s), ${updated?.failedItems || 0} erro(s).`,
      },
    })
  }
}

export async function syncBatchCounters(batchId: string) {
  const counts = await prisma.syncBatchItem.groupBy({
    by: ['status'],
    where: { batchId },
    _count: { _all: true },
  })

  let successItems = 0
  let skippedItems = 0
  let failedItems = 0
  let totalItems = 0

  for (const row of counts) {
    totalItems += row._count._all
    if (row.status === 'SUCCESS') successItems = row._count._all
    if (row.status === 'SKIPPED') skippedItems = row._count._all
    if (row.status === 'FAILED') failedItems = row._count._all
  }

  const processedItems = successItems + skippedItems + failedItems

  await prisma.syncBatch.update({
    where: { id: batchId },
    data: { totalItems, processedItems, successItems, skippedItems, failedItems },
  })
}
