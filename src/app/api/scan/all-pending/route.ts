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

/**
 * Walks all pages in the source WordPress for the selected date/author/category filters
 * and returns EVERY pending post (not yet in target WordPress) so the user can launch
 * a full backlog batch (e.g. November 1st until yesterday) in one click.
 */
export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json()
    const after = typeof body.after === 'string' && body.after ? body.after : undefined
    const before = typeof body.before === 'string' && body.before ? body.before : undefined
    const search = typeof body.search === 'string' && body.search ? body.search : undefined
    const authorId =
      body.author === 'all'
        ? null
        : body.author
        ? Number(body.author)
        : null
    const categoryId =
      body.category && body.category !== 'all' ? Number(body.category) : null

    const config = await getSyncConfig()
    const sourceUrl = normalizeBaseUrl(config.sourceUrl)
    const targetUrl = normalizeBaseUrl(config.targetUrl)
    const authHeader = hasTargetCredentials(config)
      ? buildWpAuthHeader(config.targetUsername, config.targetAppPassword)
      : undefined

    const targetIndex = await fetchTargetPostsIndex(targetUrl, {
      after,
      authHeader,
      forceRefresh: true,
    })

    const syncedRows = await prisma.syncedPost.findMany({
      where: { sourceUrl, targetUrl, status: 'SYNCED' },
      select: { sourcePostId: true },
    })
    const syncedSet = new Set(syncedRows.map((r) => r.sourcePostId))

    const allSourcePosts: Array<{ id: number; title: string; date: string; slug: string }> = []
    let page = 1
    let totalPages = 1
    const maxPages = 15 // up to 1,500 posts safely

    while (page <= totalPages && page <= maxPages) {
      const res = await fetchSourcePostsPage({
        sourceUrl,
        after,
        before,
        authorId: authorId && !Number.isNaN(authorId) ? authorId : null,
        categoryId: categoryId && !Number.isNaN(categoryId) ? categoryId : null,
        search,
        page,
        perPage: 100,
      })

      totalPages = res.totalPages || 1
      for (const p of res.posts) {
        allSourcePosts.push({ id: p.id, title: p.title, date: p.date, slug: p.slug })
      }
      if (res.posts.length === 0) break
      page++
    }

    const pending: Array<{ id: number; title: string; date: string }> = []
    let alreadySyncedCount = 0

    // Reverse to process oldest -> newest chronologically
    for (const p of [...allSourcePosts].reverse()) {
      if (syncedSet.has(p.id)) {
        alreadySyncedCount++
        continue
      }
      const match = findMatchInTargetIndex({ slug: p.slug, title: p.title }, targetIndex)
      if (match) {
        alreadySyncedCount++
        continue
      }
      pending.push({ id: p.id, title: p.title, date: p.date })
    }

    return NextResponse.json({
      totalScanned: allSourcePosts.length,
      alreadySyncedCount,
      pendingCount: pending.length,
      pending,
    })
  } catch (err: any) {
    console.error('Scan all pending error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao coletar matérias pendentes.' },
      { status: 500 }
    )
  }
}
