import path from 'path'
import fs from 'fs/promises'
import { prisma } from '@/lib/prisma'
import { apiUrl } from '@/lib/base-path'
import {
  getSyncConfig,
  hasTargetCredentials,
  normalizeBaseUrl,
  parseCategoryMapping,
} from '@/lib/config'
import { fromBrazilDateTimeLocal, toWpBrazilDateTime } from '@/lib/date'
import {
  buildWpAuthHeader,
  createTargetWpPost,
  fetchSourcePostFull,
  fetchWpCategories,
  resolveTargetTagIds,
  uploadBufferToTargetWp,
  uploadRemoteImageToTargetWp,
  type WpCategory,
} from '@/lib/wp-client'

export interface ReplicatePostOverrides {
  title?: string
  slug?: string
  excerpt?: string
  contentHtml?: string
  coverImageUrl?: string | null
  targetCategoryIds?: number[]
  tagNames?: string[]
  status?: 'publish' | 'draft'
  dateMode?: 'now' | 'original' | 'custom'
  customDateBrazil?: string // YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss
  rehostInlineImages?: boolean
  mode?: 'MANUAL' | 'BATCH' | 'AUTO'
}

export interface ReplicatePostResult {
  syncedPostId: string
  sourcePostId: number
  targetPostId: number
  targetLink: string
  targetSlug: string
  targetStatus: string
  publishedAt: string
  rehostedImagesCount: number
  warnings: string[]
}

/**
 * Resolves which target category IDs correspond to a set of source category IDs,
 * using explicit manual mapping first, then automatic slug matching, then fallback.
 */
export function mapSourceCategoriesToTarget(params: {
  sourceCategoryIds: number[]
  sourceCategories: WpCategory[]
  targetCategories: WpCategory[]
  manualMapping: Record<string, number>
  fallbackCategoryId: number
  alwaysIncludeFallback: boolean
}): number[] {
  const targetIdSet = new Set(params.targetCategories.map((c) => c.id))
  const targetBySlug = new Map(params.targetCategories.map((c) => [c.slug.toLowerCase(), c.id]))
  const sourceById = new Map(params.sourceCategories.map((c) => [c.id, c]))

  const resolved = new Set<number>()

  for (const srcId of params.sourceCategoryIds) {
    const manualTarget = params.manualMapping[String(srcId)]
    if (manualTarget && targetIdSet.has(manualTarget)) {
      resolved.add(manualTarget)
      continue
    }

    const srcCat = sourceById.get(srcId)
    if (srcCat) {
      const slugMatch = targetBySlug.get(srcCat.slug.toLowerCase())
      if (slugMatch) {
        resolved.add(slugMatch)
        continue
      }
    }
  }

  if (params.alwaysIncludeFallback && targetIdSet.has(params.fallbackCategoryId)) {
    resolved.add(params.fallbackCategoryId)
  }

  if (resolved.size === 0 && targetIdSet.has(params.fallbackCategoryId)) {
    resolved.add(params.fallbackCategoryId)
  } else if (resolved.size === 0 && params.targetCategories[0]) {
    resolved.add(params.targetCategories[0].id)
  }

  return Array.from(resolved)
}

/**
 * Re-hosts images inside HTML content onto target WordPress and strips old srcset/sizes/wp-image-*
 * attributes so the destination never hotlinks back to the origin WordPress.
 */
async function rehostInlineHtmlImages(params: {
  html: string
  targetUrl: string
  authHeader: string
  warnings: string[]
}): Promise<{ html: string; count: number }> {
  const cleanTarget = normalizeBaseUrl(params.targetUrl)
  const targetHost = (() => {
    try {
      return new URL(cleanTarget).hostname.toLowerCase()
    } catch {
      return ''
    }
  })()

  const imgTagRegex = /<img\b[^>]*>/gi
  const matches = params.html.match(imgTagRegex)
  if (!matches || matches.length === 0) {
    return { html: params.html, count: 0 }
  }

  // Cache uploads within this post so duplicate URLs are uploaded only once
  const uploadedMap = new Map<string, { id: number; sourceUrl: string }>()
  let resultHtml = params.html
  let uploadedCount = 0

  for (const imgTag of matches) {
    const srcMatch = imgTag.match(/\bsrc=["']([^"']+)["']/i)
    if (!srcMatch) continue
    const originalSrc = srcMatch[1].trim()
    if (!originalSrc || originalSrc.startsWith('data:')) continue

    // Skip if already hosted on target WordPress
    try {
      if (originalSrc.startsWith('http') && new URL(originalSrc).hostname.toLowerCase() === targetHost) {
        continue
      }
    } catch {
      // continue to check local upload
    }

    const altMatch = imgTag.match(/\balt=["']([^"']*)["']/i)
    const altText = altMatch ? altMatch[1] : ''

    let uploaded = uploadedMap.get(originalSrc)
    if (!uploaded) {
      try {
        if (
          originalSrc.startsWith('/api/uploads/') ||
          originalSrc.startsWith(apiUrl('/api/uploads/'))
        ) {
          const cleanSrcPath = originalSrc.split('?')[0].split('#')[0]
          const filename = path.basename(cleanSrcPath)
          const localPath = path.join(process.cwd(), 'public', 'uploads', filename)
          const buf = await fs.readFile(localPath)
          const ext = path.extname(filename).toLowerCase()
          const mime =
            ext === '.png'
              ? 'image/png'
              : ext === '.webp'
              ? 'image/webp'
              : ext === '.gif'
              ? 'image/gif'
              : 'image/jpeg'
          uploaded = await uploadBufferToTargetWp({
            buffer: buf,
            filename,
            contentType: mime,
            targetUrl: cleanTarget,
            authHeader: params.authHeader,
            altText,
          })
        } else if (/^https?:\/\//i.test(originalSrc)) {
          uploaded = await uploadRemoteImageToTargetWp({
            imageUrl: originalSrc,
            targetUrl: cleanTarget,
            authHeader: params.authHeader,
            altText,
          })
        }
        if (uploaded) {
          uploadedMap.set(originalSrc, uploaded)
          uploadedCount++
        }
      } catch (err: any) {
        params.warnings.push(`Imagem inline mantida na origem (${originalSrc}): ${err?.message || 'erro'}`)
        continue
      }
    }

    if (uploaded?.sourceUrl) {
      let updatedTag = imgTag
        .replace(/\bsrc=["'][^"']+["']/i, `src="${uploaded.sourceUrl}"`)
        .replace(/\s+srcset=["'][^"']*["']/gi, '')
        .replace(/\s+sizes=["'][^"']*["']/gi, '')
        .replace(/\bwp-image-\d+\b/gi, `wp-image-${uploaded.id}`)

      // Replace only the first matching occurrence of this exact tag
      resultHtml = resultHtml.replace(imgTag, updatedTag)
    }
  }

  return { html: resultHtml, count: uploadedCount }
}

async function uploadCoverMedia(params: {
  coverUrl: string
  targetUrl: string
  authHeader: string
  altText: string
  warnings: string[]
}): Promise<number | undefined> {
  const url = params.coverUrl.trim()
  if (!url) return undefined

  try {
    if (url.startsWith('/api/uploads/') || url.startsWith(apiUrl('/api/uploads/'))) {
      const cleanCoverPath = url.split('?')[0].split('#')[0]
      const filename = path.basename(cleanCoverPath)
      const localPath = path.join(process.cwd(), 'public', 'uploads', filename)
      const buf = await fs.readFile(localPath)
      const ext = path.extname(filename).toLowerCase()
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
          ? 'image/gif'
          : 'image/jpeg'
      const uploaded = await uploadBufferToTargetWp({
        buffer: buf,
        filename,
        contentType: mime,
        targetUrl: params.targetUrl,
        authHeader: params.authHeader,
        altText: params.altText,
      })
      return uploaded.id
    }

    if (/^https?:\/\//i.test(url)) {
      const uploaded = await uploadRemoteImageToTargetWp({
        imageUrl: url,
        targetUrl: params.targetUrl,
        authHeader: params.authHeader,
        altText: params.altText,
      })
      return uploaded.id
    }
  } catch (err: any) {
    params.warnings.push(`Falha ao subir imagem destacada: ${err?.message || 'erro desconhecido'}`)
  }

  return undefined
}

/**
 * Replicates a single post from source WordPress into target WordPress.
 */
export async function replicateSourcePost(
  sourcePostId: number,
  overrides: ReplicatePostOverrides = {}
): Promise<ReplicatePostResult> {
  const config = await getSyncConfig()
  const sourceUrl = normalizeBaseUrl(config.sourceUrl)
  const targetUrl = normalizeBaseUrl(config.targetUrl)

  if (!hasTargetCredentials(config)) {
    throw new Error(
      'Credenciais do WordPress destino não configuradas. Acesse Configurações e informe o usuário e a Senha de Aplicativo do RabihNews.'
    )
  }

  const authHeader = buildWpAuthHeader(config.targetUsername, config.targetAppPassword)
  const warnings: string[] = []

  // 1. Load source post from BRN
  const sourcePost = await fetchSourcePostFull(sourceUrl, sourcePostId)

  const finalTitle = (overrides.title ?? sourcePost.title).trim()
  const finalSlug = (overrides.slug ?? sourcePost.slug).trim()
  const finalExcerpt = overrides.excerpt ?? sourcePost.excerpt
  let finalHtml = overrides.contentHtml ?? sourcePost.contentHtml
  const coverUrl =
    overrides.coverImageUrl !== undefined ? overrides.coverImageUrl : sourcePost.featuredImageUrl
  const shouldRehostInline = overrides.rehostInlineImages ?? config.rehostInlineImages
  const requestedStatus = overrides.status ?? (config.defaultStatus === 'publish' ? 'publish' : 'draft')
  const mode = overrides.mode ?? 'MANUAL'

  // 2. Resolve categories
  let finalCategoryIds: number[] = []
  if (overrides.targetCategoryIds && overrides.targetCategoryIds.length > 0) {
    finalCategoryIds = overrides.targetCategoryIds
  } else {
    const [sourceCats, targetCats] = await Promise.all([
      fetchWpCategories(sourceUrl),
      fetchWpCategories(targetUrl, authHeader),
    ])
    finalCategoryIds = mapSourceCategoriesToTarget({
      sourceCategoryIds: sourcePost.categories,
      sourceCategories: sourceCats,
      targetCategories: targetCats,
      manualMapping: parseCategoryMapping(config.categoryMappingJson),
      fallbackCategoryId: config.fallbackCategoryId,
      alwaysIncludeFallback: config.alwaysIncludeFallback,
    })
  }

  // 3. Re-host featured image (always uploaded to target so cover works natively)
  let featuredMediaId: number | undefined
  let rehostedImagesCount = 0
  if (coverUrl) {
    featuredMediaId = await uploadCoverMedia({
      coverUrl,
      targetUrl,
      authHeader,
      altText: finalTitle,
      warnings,
    })
    if (featuredMediaId) rehostedImagesCount++
  }

  // 4. Re-host inline images if enabled
  if (shouldRehostInline && finalHtml) {
    const inlineResult = await rehostInlineHtmlImages({
      html: finalHtml,
      targetUrl,
      authHeader,
      warnings,
    })
    finalHtml = inlineResult.html
    rehostedImagesCount += inlineResult.count
  }

  // 5. Resolve tags
  let targetTagIds: number[] = []
  if (config.syncTags) {
    const tagList = overrides.tagNames ?? sourcePost.tagNames
    if (tagList.length > 0) {
      targetTagIds = await resolveTargetTagIds(targetUrl, authHeader, tagList)
    }
  }

  // 6. Resolve publication date/time (Brazil time, default = NOW)
  const dateMode = overrides.dateMode ?? (config.defaultDateMode === 'original' ? 'original' : 'now')
  let wpDateString: string
  let finalWpStatus: 'publish' | 'draft' | 'future' = requestedStatus

  if (dateMode === 'custom' && overrides.customDateBrazil) {
    wpDateString = toWpBrazilDateTime(overrides.customDateBrazil)
    const customDateObj = fromBrazilDateTimeLocal(overrides.customDateBrazil)
    if (
      requestedStatus === 'publish' &&
      customDateObj &&
      customDateObj.getTime() > Date.now() + 60_000
    ) {
      finalWpStatus = 'future'
    }
  } else if (dateMode === 'original' && sourcePost.date) {
    wpDateString = toWpBrazilDateTime(sourcePost.date)
  } else {
    wpDateString = toWpBrazilDateTime(new Date())
  }

  // 7. Create post in target WordPress
  try {
    const created = await createTargetWpPost({
      targetUrl,
      authHeader,
      title: finalTitle,
      content: finalHtml,
      excerpt: finalExcerpt,
      slug: finalSlug,
      status: finalWpStatus,
      date: wpDateString,
      categories: finalCategoryIds,
      tags: targetTagIds,
      featuredMediaId,
    })

    const synced = await prisma.syncedPost.upsert({
      where: {
        sourceUrl_sourcePostId_targetUrl: {
          sourceUrl,
          sourcePostId: sourcePost.id,
          targetUrl,
        },
      },
      create: {
        sourceUrl,
        sourcePostId: sourcePost.id,
        sourceSlug: sourcePost.slug,
        sourceTitle: finalTitle,
        sourceDate: sourcePost.date,
        sourceAuthorId: sourcePost.authorId,
        targetUrl,
        targetPostId: created.id,
        targetSlug: created.slug,
        targetLink: created.link,
        targetStatus: created.status,
        publishedAt: created.date || wpDateString,
        status: 'SYNCED',
        mode,
        rehostedImagesCount,
        errorMessage: warnings.length > 0 ? warnings.join(' | ') : null,
      },
      update: {
        sourceTitle: finalTitle,
        targetPostId: created.id,
        targetSlug: created.slug,
        targetLink: created.link,
        targetStatus: created.status,
        publishedAt: created.date || wpDateString,
        status: 'SYNCED',
        mode,
        rehostedImagesCount,
        errorMessage: warnings.length > 0 ? warnings.join(' | ') : null,
      },
    })

    await prisma.syncLog.create({
      data: {
        type: mode,
        level: warnings.length > 0 ? 'WARN' : 'SUCCESS',
        message: `Matéria #${sourcePost.id} replicada como #${created.id} (${created.status})`,
        details: JSON.stringify({
          title: finalTitle,
          targetLink: created.link,
          rehostedImagesCount,
          warnings,
        }),
      },
    })

    return {
      syncedPostId: synced.id,
      sourcePostId: sourcePost.id,
      targetPostId: created.id,
      targetLink: created.link,
      targetSlug: created.slug,
      targetStatus: created.status,
      publishedAt: created.date || wpDateString,
      rehostedImagesCount,
      warnings,
    }
  } catch (err: any) {
    const errMsg = err?.message || 'Erro desconhecido ao publicar no destino.'

    await prisma.syncedPost.upsert({
      where: {
        sourceUrl_sourcePostId_targetUrl: {
          sourceUrl,
          sourcePostId: sourcePost.id,
          targetUrl,
        },
      },
      create: {
        sourceUrl,
        sourcePostId: sourcePost.id,
        sourceSlug: sourcePost.slug,
        sourceTitle: finalTitle,
        sourceDate: sourcePost.date,
        sourceAuthorId: sourcePost.authorId,
        targetUrl,
        targetStatus: finalWpStatus,
        status: 'FAILED',
        mode,
        errorMessage: errMsg,
      },
      update: {
        status: 'FAILED',
        mode,
        errorMessage: errMsg,
      },
    })

    await prisma.syncLog.create({
      data: {
        type: mode,
        level: 'ERROR',
        message: `Falha ao replicar matéria #${sourcePost.id}: ${errMsg}`,
        details: JSON.stringify({ title: finalTitle }),
      },
    })

    throw err
  }
}
