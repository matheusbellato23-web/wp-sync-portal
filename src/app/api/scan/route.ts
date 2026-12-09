import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import { getSyncConfig, hasTargetCredentials, normalizeBaseUrl } from '@/lib/config'
import {
  buildWpAuthHeader,
  fetchSourcePostsPage,
  fetchTargetPostsIndex,
  findMatchInTargetIndex,
} from '@/lib/wp-client'

export async function GET(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const { searchParams } = new URL(request.url)
    const after = searchParams.get('after') || undefined
    const before = searchParams.get('before') || undefined
    const authorParam = searchParams.get('author')
    const categoryParam = searchParams.get('category')
    const search = searchParams.get('search') || undefined
    const statusFilter = searchParams.get('status') || 'all' // all | pending | synced
    const page = Math.max(1, Number(searchParams.get('page') || '1') || 1)
    const perPage = Math.min(50, Math.max(5, Number(searchParams.get('perPage') || '20') || 20))
    const refresh = searchParams.get('refresh') === '1'

    const config = await getSyncConfig()
    const sourceUrl = normalizeBaseUrl(config.sourceUrl)
    const targetUrl = normalizeBaseUrl(config.targetUrl)
    const authHeader = hasTargetCredentials(config)
      ? buildWpAuthHeader(config.targetUsername, config.targetAppPassword)
      : undefined

    const authorId =
      authorParam === 'all'
        ? null
        : authorParam
        ? Number(authorParam)
        : config.sourceDefaultAuthorId

    const categoryId = categoryParam && categoryParam !== 'all' ? Number(categoryParam) : null

    const [scanResult, targetIndex] = await Promise.all([
      fetchSourcePostsPage({
        sourceUrl,
        after,
        before,
        authorId: authorId && !Number.isNaN(authorId) ? authorId : null,
        categoryId: categoryId && !Number.isNaN(categoryId) ? categoryId : null,
        search,
        page,
        perPage,
      }),
      fetchTargetPostsIndex(targetUrl, {
        after,
        authHeader,
        forceRefresh: refresh,
      }),
    ])

    const sourceIds = scanResult.posts.map((p) => p.id)
    const portalSyncedRows =
      sourceIds.length > 0
        ? await prisma.syncedPost.findMany({
            where: {
              sourceUrl,
              targetUrl,
              sourcePostId: { in: sourceIds },
            },
          })
        : []

    const syncedBySourceId = new Map(portalSyncedRows.map((r) => [r.sourcePostId, r]))

    const enriched = scanResult.posts.map((post) => {
      const dbSync = syncedBySourceId.get(post.id)
      if (dbSync && dbSync.status === 'SYNCED') {
        return {
          ...post,
          syncState: 'SYNCED_PORTAL' as const,
          targetPostId: dbSync.targetPostId,
          targetLink: dbSync.targetLink,
          targetStatus: dbSync.targetStatus,
          syncedAt: dbSync.updatedAt.toISOString(),
          syncMode: dbSync.mode,
          errorMessage: dbSync.errorMessage,
        }
      }

      const targetMatch = findMatchInTargetIndex(
        { slug: post.slug, title: post.title },
        targetIndex
      )
      if (targetMatch) {
        return {
          ...post,
          syncState: 'EXISTS_TARGET' as const,
          targetPostId: targetMatch.id,
          targetLink: targetMatch.link,
          targetStatus: targetMatch.status,
          syncedAt: targetMatch.date,
          syncMode: 'MANUAL_EXTERNAL',
          errorMessage: null,
        }
      }

      if (dbSync && dbSync.status === 'FAILED') {
        return {
          ...post,
          syncState: 'FAILED' as const,
          targetPostId: null,
          targetLink: null,
          targetStatus: null,
          syncedAt: dbSync.updatedAt.toISOString(),
          syncMode: dbSync.mode,
          errorMessage: dbSync.errorMessage,
        }
      }

      return {
        ...post,
        syncState: 'PENDING' as const,
        targetPostId: null,
        targetLink: null,
        targetStatus: null,
        syncedAt: null,
        syncMode: null,
        errorMessage: null,
      }
    })

    const filtered = enriched.filter((item) => {
      if (statusFilter === 'pending') {
        return item.syncState === 'PENDING' || item.syncState === 'FAILED'
      }
      if (statusFilter === 'synced') {
        return item.syncState === 'SYNCED_PORTAL' || item.syncState === 'EXISTS_TARGET'
      }
      return true
    })

    return NextResponse.json({
      posts: filtered,
      page: scanResult.page,
      perPage,
      total: scanResult.total,
      totalPages: scanResult.totalPages,
      targetIndexedCount: targetIndex.length,
      pageSummary: {
        pending: enriched.filter((p) => p.syncState === 'PENDING' || p.syncState === 'FAILED').length,
        synced: enriched.filter((p) => p.syncState === 'SYNCED_PORTAL' || p.syncState === 'EXISTS_TARGET').length,
      },
    })
  } catch (err: any) {
    console.error('Scan API error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao realizar varredura no WordPress origem.' },
      { status: 500 }
    )
  }
}
