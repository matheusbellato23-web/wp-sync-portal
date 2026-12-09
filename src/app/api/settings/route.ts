import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentAdmin } from '@/lib/auth'
import {
  getSyncConfig,
  hasTargetCredentials,
  normalizeBaseUrl,
  parseCategoryMapping,
} from '@/lib/config'
import { invalidateTargetIndexCache } from '@/lib/wp-client'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const config = await getSyncConfig()
  return NextResponse.json({
    config: {
      portalName: config.portalName,
      sourceUrl: config.sourceUrl,
      sourceName: config.sourceName,
      sourceDefaultAuthorId: config.sourceDefaultAuthorId,
      targetUrl: config.targetUrl,
      targetName: config.targetName,
      targetUsername: config.targetUsername,
      hasTargetAppPassword: Boolean(config.targetAppPassword?.trim()),
      hasCredentials: hasTargetCredentials(config),
      defaultStatus: config.defaultStatus,
      defaultDateMode: config.defaultDateMode,
      rehostInlineImages: config.rehostInlineImages,
      fallbackCategoryId: config.fallbackCategoryId,
      alwaysIncludeFallback: config.alwaysIncludeFallback,
      syncTags: config.syncTags,
      categoryMapping: parseCategoryMapping(config.categoryMappingJson),
      autoSyncEnabled: config.autoSyncEnabled,
      autoSyncIntervalMinutes: config.autoSyncIntervalMinutes,
      autoSyncLookbackHours: config.autoSyncLookbackHours,
      autoSyncLastRunAt: config.autoSyncLastRunAt,
      autoSyncLastStatus: config.autoSyncLastStatus,
      autoSyncLastMessage: config.autoSyncLastMessage,
    },
  })
}

export async function PUT(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json()
    const current = await getSyncConfig()

    const updateData: Record<string, any> = {}

    if (typeof body.portalName === 'string' && body.portalName.trim()) {
      updateData.portalName = body.portalName.trim().slice(0, 80)
    }
    if (typeof body.sourceUrl === 'string' && body.sourceUrl.trim()) {
      updateData.sourceUrl = normalizeBaseUrl(body.sourceUrl)
    }
    if (typeof body.sourceName === 'string' && body.sourceName.trim()) {
      updateData.sourceName = body.sourceName.trim().slice(0, 80)
    }
    if (body.sourceDefaultAuthorId !== undefined) {
      const parsed = body.sourceDefaultAuthorId ? Number(body.sourceDefaultAuthorId) : null
      updateData.sourceDefaultAuthorId = parsed && !Number.isNaN(parsed) ? parsed : null
    }
    if (typeof body.targetUrl === 'string' && body.targetUrl.trim()) {
      updateData.targetUrl = normalizeBaseUrl(body.targetUrl)
    }
    if (typeof body.targetName === 'string' && body.targetName.trim()) {
      updateData.targetName = body.targetName.trim().slice(0, 80)
    }
    if (typeof body.targetUsername === 'string') {
      updateData.targetUsername = body.targetUsername.trim()
    }
    // Only overwrite password when explicitly sent non-empty (or cleared via clearAppPassword)
    if (body.clearAppPassword === true) {
      updateData.targetAppPassword = ''
    } else if (typeof body.targetAppPassword === 'string' && body.targetAppPassword.trim()) {
      updateData.targetAppPassword = body.targetAppPassword.trim()
    }

    if (body.defaultStatus === 'publish' || body.defaultStatus === 'draft') {
      updateData.defaultStatus = body.defaultStatus
    }
    if (body.defaultDateMode === 'now' || body.defaultDateMode === 'original') {
      updateData.defaultDateMode = body.defaultDateMode
    }
    if (typeof body.rehostInlineImages === 'boolean') {
      updateData.rehostInlineImages = body.rehostInlineImages
    }
    if (body.fallbackCategoryId !== undefined) {
      const fb = Number(body.fallbackCategoryId)
      if (!Number.isNaN(fb) && fb > 0) updateData.fallbackCategoryId = fb
    }
    if (typeof body.alwaysIncludeFallback === 'boolean') {
      updateData.alwaysIncludeFallback = body.alwaysIncludeFallback
    }
    if (typeof body.syncTags === 'boolean') {
      updateData.syncTags = body.syncTags
    }
    if (body.categoryMapping && typeof body.categoryMapping === 'object') {
      const cleanMap: Record<string, number> = {}
      for (const [k, v] of Object.entries(body.categoryMapping)) {
        const num = Number(v)
        if (!Number.isNaN(num) && num > 0) {
          cleanMap[String(k)] = num
        }
      }
      updateData.categoryMappingJson = JSON.stringify(cleanMap)
    }
    if (typeof body.autoSyncEnabled === 'boolean') {
      updateData.autoSyncEnabled = body.autoSyncEnabled
    }
    if (body.autoSyncIntervalMinutes !== undefined) {
      const mins = Math.max(2, Math.min(1440, Number(body.autoSyncIntervalMinutes) || 15))
      updateData.autoSyncIntervalMinutes = mins
    }
    if (body.autoSyncLookbackHours !== undefined) {
      const hrs = Math.max(1, Math.min(720, Number(body.autoSyncLookbackHours) || 48))
      updateData.autoSyncLookbackHours = hrs
    }

    const updated = await prisma.syncConfig.update({
      where: { id: current.id },
      data: updateData,
    })

    invalidateTargetIndexCache()

    return NextResponse.json({
      ok: true,
      config: {
        ...updated,
        targetAppPassword: undefined,
        hasTargetAppPassword: Boolean(updated.targetAppPassword?.trim()),
        hasCredentials: hasTargetCredentials(updated),
        categoryMapping: parseCategoryMapping(updated.categoryMappingJson),
      },
    })
  } catch (err: any) {
    console.error('Update settings error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao salvar configurações.' },
      { status: 500 }
    )
  }
}
