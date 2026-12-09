import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import {
  getSyncConfig,
  hasTargetCredentials,
  normalizeBaseUrl,
  parseCategoryMapping,
} from '@/lib/config'
import {
  buildWpAuthHeader,
  fetchSourcePostFull,
  fetchTargetPostsIndex,
  fetchWpCategories,
  findMatchInTargetIndex,
} from '@/lib/wp-client'
import { mapSourceCategoriesToTarget } from '@/lib/replicator'

export async function GET(
  _request: Request,
  { params }: { params: { sourceId: string } }
) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const sourceId = Number(params.sourceId)
  if (!sourceId || Number.isNaN(sourceId)) {
    return NextResponse.json({ error: 'ID da matéria inválido.' }, { status: 400 })
  }

  try {
    const config = await getSyncConfig()
    const sourceUrl = normalizeBaseUrl(config.sourceUrl)
    const targetUrl = normalizeBaseUrl(config.targetUrl)
    const authHeader = hasTargetCredentials(config)
      ? buildWpAuthHeader(config.targetUsername, config.targetAppPassword)
      : undefined

    const [post, sourceCategories, targetCategories, dbSync, targetIndex] = await Promise.all([
      fetchSourcePostFull(sourceUrl, sourceId),
      fetchWpCategories(sourceUrl),
      fetchWpCategories(targetUrl, authHeader),
      prisma.syncedPost.findUnique({
        where: {
          sourceUrl_sourcePostId_targetUrl: {
            sourceUrl,
            sourcePostId: sourceId,
            targetUrl,
          },
        },
      }),
      fetchTargetPostsIndex(targetUrl, { authHeader }),
    ])

    const suggestedCategoryIds = mapSourceCategoriesToTarget({
      sourceCategoryIds: post.categories,
      sourceCategories,
      targetCategories,
      manualMapping: parseCategoryMapping(config.categoryMappingJson),
      fallbackCategoryId: config.fallbackCategoryId,
      alwaysIncludeFallback: config.alwaysIncludeFallback,
    })

    const targetMatch = findMatchInTargetIndex(
      { slug: post.slug, title: post.title },
      targetIndex
    )

    return NextResponse.json({
      post,
      suggestedCategoryIds,
      targetCategories,
      defaults: {
        status: config.defaultStatus === 'draft' ? 'draft' : 'publish',
        dateMode: config.defaultDateMode === 'original' ? 'original' : 'now',
        rehostInlineImages: config.rehostInlineImages,
        targetName: config.targetName,
        targetUrl: config.targetUrl,
        sourceName: config.sourceName,
        hasCredentials: hasTargetCredentials(config),
      },
      existingInTarget: dbSync?.status === 'SYNCED'
        ? {
            via: 'PORTAL',
            targetPostId: dbSync.targetPostId,
            targetLink: dbSync.targetLink,
            syncedAt: dbSync.updatedAt.toISOString(),
          }
        : targetMatch
        ? {
            via: 'WORDPRESS',
            targetPostId: targetMatch.id,
            targetLink: targetMatch.link,
            syncedAt: targetMatch.date,
          }
        : null,
    })
  } catch (err: any) {
    console.error('Load source post error:', err)
    return NextResponse.json(
      { error: err?.message || 'Não foi possível carregar a matéria da origem.' },
      { status: 500 }
    )
  }
}
