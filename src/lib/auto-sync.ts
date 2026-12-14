import { prisma } from '@/lib/prisma'
import { getSyncConfig, hasTargetCredentials, normalizeBaseUrl } from '@/lib/config'
import { normalizeTitleForMatch } from '@/lib/formatArticleHtml'
import { replicateSourcePost } from '@/lib/replicator'
import {
  buildWpAuthHeader,
  fetchSourcePostsPage,
  fetchTargetPostsIndex,
  findMatchInTargetIndex,
} from '@/lib/wp-client'

const globalAutoSync = globalThis as unknown as {
  __autoSyncRunning?: boolean
  __autoSyncTimer?: ReturnType<typeof setInterval>
}

export interface AutoSyncRunSummary {
  ran: boolean
  reason?: string
  checked: number
  replicated: number
  skipped: number
  failed: number
  errors: string[]
}

export async function runAutoSyncCycle(options: { force?: boolean } = {}): Promise<AutoSyncRunSummary> {
  if (globalAutoSync.__autoSyncRunning) {
    return {
      ran: false,
      reason: 'Já existe uma execução de Auto-Sync em andamento.',
      checked: 0,
      replicated: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    }
  }

  globalAutoSync.__autoSyncRunning = true

  try {
    const config = await getSyncConfig()

    if (!options.force && !config.autoSyncEnabled) {
      return {
        ran: false,
        reason: 'Auto-Sync está desativado.',
        checked: 0,
        replicated: 0,
        skipped: 0,
        failed: 0,
        errors: [],
      }
    }

    if (!hasTargetCredentials(config)) {
      const msg = 'Auto-Sync ignorado: credenciais do WordPress destino não configuradas.'
      await prisma.syncConfig.update({
        where: { id: 'default' },
        data: {
          autoSyncLastRunAt: new Date(),
          autoSyncLastStatus: 'WARN',
          autoSyncLastMessage: msg,
        },
      })
      return {
        ran: false,
        reason: msg,
        checked: 0,
        replicated: 0,
        skipped: 0,
        failed: 0,
        errors: [msg],
      }
    }

    const sourceUrl = normalizeBaseUrl(config.sourceUrl)
    const targetUrl = normalizeBaseUrl(config.targetUrl)
    const authHeader = buildWpAuthHeader(config.targetUsername, config.targetAppPassword)

    const lookbackHours = Math.max(1, Math.min(720, config.autoSyncLookbackHours || 48))
    const afterDate = new Date(Date.now() - lookbackHours * 60 * 60 * 1000).toISOString()

    // Fetch latest source posts within lookback window
    const { posts } = await fetchSourcePostsPage({
      sourceUrl,
      after: afterDate,
      authorId: config.sourceDefaultAuthorId || undefined,
      page: 1,
      perPage: 40,
    })

    // Process oldest -> newest so timeline order is preserved
    const orderedPosts = [...posts].reverse()

    const existingSynced = await prisma.syncedPost.findMany({
      where: {
        sourceUrl,
        targetUrl,
        sourcePostId: { in: orderedPosts.map((p) => p.id) },
        status: 'SYNCED',
      },
      select: { sourcePostId: true },
    })
    const syncedSet = new Set(existingSynced.map((s) => s.sourcePostId))

    const targetIndex = await fetchTargetPostsIndex(targetUrl, {
      authHeader,
      after: new Date(Date.now() - Math.max(lookbackHours + 72, 168) * 60 * 60 * 1000).toISOString(),
      forceRefresh: true,
    })

    let replicated = 0
    let skipped = 0
    let failed = 0
    const errors: string[] = []

    for (const post of orderedPosts) {
      if (syncedSet.has(post.id)) {
        skipped++
        continue
      }

      const targetMatch = findMatchInTargetIndex(
        { slug: post.slug, title: post.title },
        targetIndex
      )
      if (targetMatch) {
        skipped++
        continue
      }

      try {
        const res = await replicateSourcePost(post.id, {
          status: config.defaultStatus === 'publish' ? 'publish' : 'draft',
          dateMode: config.defaultDateMode === 'original' ? 'original' : 'now',
          rehostInlineImages: config.rehostInlineImages,
          mode: 'AUTO',
        })
        targetIndex.push({
          id: res.targetPostId,
          date: res.publishedAt,
          slug: res.targetSlug,
          link: res.targetLink,
          title: post.title,
          normalizedTitle: normalizeTitleForMatch(post.title),
          status: res.targetStatus,
        })
        replicated++
      } catch (err: any) {
        failed++
        errors.push(`#${post.id}: ${err?.message || 'erro'}`)
      }
    }

    const summaryMsg =
      replicated > 0
        ? `${replicated} nova(s) matéria(s) replicada(s), ${skipped} já existente(s), ${failed} erro(s).`
        : failed > 0
        ? `Verificadas ${orderedPosts.length} matérias com ${failed} erro(s).`
        : `Tudo em dia (${orderedPosts.length} verificada(s), nenhuma pendência nova).`

    await prisma.syncConfig.update({
      where: { id: 'default' },
      data: {
        autoSyncLastRunAt: new Date(),
        autoSyncLastStatus: failed > 0 ? 'WARN' : 'OK',
        autoSyncLastMessage: summaryMsg,
      },
    })

    if (replicated > 0 || failed > 0 || options.force) {
      await prisma.syncLog.create({
        data: {
          type: 'AUTO_SYNC',
          level: failed > 0 ? 'WARN' : replicated > 0 ? 'SUCCESS' : 'INFO',
          message: summaryMsg,
          details: errors.length > 0 ? JSON.stringify(errors) : null,
        },
      })
    }

    return {
      ran: true,
      checked: orderedPosts.length,
      replicated,
      skipped,
      failed,
      errors,
    }
  } catch (err: any) {
    const errMsg = err?.message || 'Erro inesperado no Auto-Sync.'
    await prisma.syncConfig
      .update({
        where: { id: 'default' },
        data: {
          autoSyncLastRunAt: new Date(),
          autoSyncLastStatus: 'ERROR',
          autoSyncLastMessage: errMsg,
        },
      })
      .catch(() => {})

    await prisma.syncLog
      .create({
        data: {
          type: 'AUTO_SYNC',
          level: 'ERROR',
          message: errMsg,
        },
      })
      .catch(() => {})

    return {
      ran: true,
      checked: 0,
      replicated: 0,
      skipped: 0,
      failed: 1,
      errors: [errMsg],
    }
  } finally {
    globalAutoSync.__autoSyncRunning = false
  }
}

/**
 * Checks whether Auto-Sync is enabled (automatically applying expiration via getSyncConfig)
 * and whether the configured interval has elapsed since the last run.
 */
export async function tickAutoSyncIfDue(): Promise<AutoSyncRunSummary> {
  const config = await getSyncConfig()
  if (!config.autoSyncEnabled) {
    return {
      ran: false,
      reason: 'Auto-Sync está desativado.',
      checked: 0,
      replicated: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    }
  }

  const intervalMs = Math.max(2, config.autoSyncIntervalMinutes || 15) * 60_000
  const lastRunMs = config.autoSyncLastRunAt ? config.autoSyncLastRunAt.getTime() : 0

  if (Date.now() - lastRunMs < intervalMs) {
    return {
      ran: false,
      reason: 'Aguardando próximo intervalo configurado.',
      checked: 0,
      replicated: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    }
  }

  return runAutoSyncCycle({ force: false })
}

/**
 * Starts the lightweight internal ticker (runs every 60s and checks if interval elapsed).
 */
export function startAutoSyncScheduler() {
  if (globalAutoSync.__autoSyncTimer) return
  console.log('[AutoSync] Scheduler registered (60s tick)')

  globalAutoSync.__autoSyncTimer = setInterval(async () => {
    try {
      await tickAutoSyncIfDue()
    } catch {
      // Ignore transient scheduler errors
    }
  }, 60_000)

  if (typeof globalAutoSync.__autoSyncTimer.unref === 'function') {
    globalAutoSync.__autoSyncTimer.unref()
  }
}
