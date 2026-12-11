import { prisma } from '@/lib/prisma'
import type { SyncConfig } from '@prisma/client'

export type CategoryMapping = Record<string, number>

export function normalizeBaseUrl(url: string): string {
  return (url || '').trim().replace(/\/+$/, '')
}

export async function getSyncConfig(): Promise<SyncConfig> {
  let config = await prisma.syncConfig.findUnique({ where: { id: 'default' } })
  if (!config) {
    const rawAuthor = process.env.WP_SOURCE_AUTHOR_ID
    const parsedAuthor = rawAuthor ? parseInt(rawAuthor, 10) : 959
    config = await prisma.syncConfig.create({
      data: {
        id: 'default',
        portalName: 'Sync Editorial',
        sourceUrl: normalizeBaseUrl(process.env.WP_SOURCE_URL || 'https://www.brasilrealnews.com.br'),
        sourceName: 'Brasil Real News (BRN)',
        sourceDefaultAuthorId: Number.isNaN(parsedAuthor) ? 959 : parsedAuthor,
        targetUrl: normalizeBaseUrl(process.env.WP_TARGET_URL || 'https://www.rabihnews.com.br'),
        targetName: 'Rabih News (RN)',
        targetUsername: process.env.WP_TARGET_USERNAME || '',
        targetAppPassword: process.env.WP_TARGET_APP_PASSWORD || '',
        defaultStatus: 'draft',
        defaultDateMode: 'now',
        rehostInlineImages: true,
        fallbackCategoryId: 1,
        alwaysIncludeFallback: true,
        syncTags: true,
        categoryMappingJson: '{}',
        autoSyncEnabled: false,
        autoSyncIntervalMinutes: 15,
        autoSyncLookbackHours: 48,
        autoSyncDurationPreset: '7d',
        autoSyncExpiresAt: null,
      },
    })
  }

  // Auto-disable if scheduled Auto-Sync window already expired
  if (
    config.autoSyncEnabled &&
    config.autoSyncExpiresAt &&
    Date.now() >= config.autoSyncExpiresAt.getTime()
  ) {
    config = await prisma.syncConfig.update({
      where: { id: 'default' },
      data: {
        autoSyncEnabled: false,
        autoSyncLastStatus: 'OK',
        autoSyncLastMessage:
          'Auto-Sync encerrado automaticamente ao final do prazo configurado.',
      },
    })
    await prisma.syncLog
      .create({
        data: {
          type: 'AUTO_SYNC',
          level: 'INFO',
          message:
            'Auto-Sync desativado automaticamente ao atingir a data/hora limite configurada.',
        },
      })
      .catch(() => {})
  }

  return config
}

export function parseCategoryMapping(json: string | null | undefined): CategoryMapping {
  if (!json) return {}
  try {
    const parsed = JSON.parse(json)
    if (parsed && typeof parsed === 'object') {
      const clean: CategoryMapping = {}
      for (const [k, v] of Object.entries(parsed)) {
        const num = Number(v)
        if (!Number.isNaN(num) && num > 0) {
          clean[String(k)] = num
        }
      }
      return clean
    }
    return {}
  } catch {
    return {}
  }
}

export function hasTargetCredentials(config: Pick<SyncConfig, 'targetUrl' | 'targetUsername' | 'targetAppPassword'>): boolean {
  return Boolean(
    config.targetUrl?.trim() &&
      config.targetUsername?.trim() &&
      config.targetAppPassword?.trim()
  )
}
