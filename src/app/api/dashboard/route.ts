import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { getSyncConfig, hasTargetCredentials } from '@/lib/config'
import { getNovemberUntilYesterdayRange } from '@/lib/date'
import { fetchSourcePostsPage, fetchTargetPostsIndex, buildWpAuthHeader } from '@/lib/wp-client'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const config = await getSyncConfig()
    const novRange = getNovemberUntilYesterdayRange()

    const [
      totalSyncedByPortal,
      totalFailedByPortal,
      recentSynced,
      recentBatches,
      recentLogs,
    ] = await Promise.all([
      prisma.syncedPost.count({ where: { status: 'SYNCED' } }),
      prisma.syncedPost.count({ where: { status: 'FAILED' } }),
      prisma.syncedPost.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 8,
      }),
      prisma.syncBatch.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.syncLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ])

    // Live counts for November-to-yesterday window (best effort)
    let novSourceTotal = 0
    let novTargetTotal = 0
    try {
      const authHeader = hasTargetCredentials(config)
        ? buildWpAuthHeader(config.targetUsername, config.targetAppPassword)
        : undefined
      const [srcScan, targetIdx] = await Promise.all([
        fetchSourcePostsPage({
          sourceUrl: config.sourceUrl,
          after: novRange.startDate,
          before: novRange.endDate,
          authorId: config.sourceDefaultAuthorId || undefined,
          page: 1,
          perPage: 1,
        }),
        fetchTargetPostsIndex(config.targetUrl, {
          after: novRange.startDate,
          authHeader,
        }),
      ])
      novSourceTotal = srcScan.total
      novTargetTotal = targetIdx.length
    } catch {
      // Keep zero on transient network failure
    }

    return NextResponse.json({
      config: {
        portalName: config.portalName,
        sourceUrl: config.sourceUrl,
        sourceName: config.sourceName,
        sourceDefaultAuthorId: config.sourceDefaultAuthorId,
        targetUrl: config.targetUrl,
        targetName: config.targetName,
        hasCredentials: hasTargetCredentials(config),
        autoSyncEnabled: config.autoSyncEnabled,
        autoSyncIntervalMinutes: config.autoSyncIntervalMinutes,
        autoSyncDurationPreset: config.autoSyncDurationPreset,
        autoSyncExpiresAt: config.autoSyncExpiresAt,
        autoSyncLastRunAt: config.autoSyncLastRunAt,
        autoSyncLastStatus: config.autoSyncLastStatus,
        autoSyncLastMessage: config.autoSyncLastMessage,
        rehostInlineImages: config.rehostInlineImages,
        defaultStatus: config.defaultStatus,
        defaultDateMode: config.defaultDateMode,
      },
      novRange,
      stats: {
        novSourceTotal,
        novTargetTotal,
        estimatedPending: Math.max(0, novSourceTotal - novTargetTotal),
        totalSyncedByPortal,
        totalFailedByPortal,
      },
      recentSynced,
      recentBatches,
      recentLogs,
    })
  } catch (err: any) {
    console.error('Dashboard API error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar visão geral.' },
      { status: 500 }
    )
  }
}
