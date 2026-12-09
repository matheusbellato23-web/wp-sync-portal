import { NextResponse } from 'next/server'
import { getCurrentAdmin } from '@/lib/auth'
import { getSyncConfig, hasTargetCredentials, parseCategoryMapping } from '@/lib/config'
import { buildWpAuthHeader, fetchWpCategories, fetchWpUsers } from '@/lib/wp-client'

export async function GET() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const config = await getSyncConfig()
    const authHeader = hasTargetCredentials(config)
      ? buildWpAuthHeader(config.targetUsername, config.targetAppPassword)
      : undefined

    const [sourceUsers, sourceCategories, targetCategories] = await Promise.all([
      fetchWpUsers(config.sourceUrl),
      fetchWpCategories(config.sourceUrl),
      fetchWpCategories(config.targetUrl, authHeader),
    ])

    return NextResponse.json({
      sourceUrl: config.sourceUrl,
      sourceName: config.sourceName,
      targetUrl: config.targetUrl,
      targetName: config.targetName,
      sourceDefaultAuthorId: config.sourceDefaultAuthorId,
      fallbackCategoryId: config.fallbackCategoryId,
      alwaysIncludeFallback: config.alwaysIncludeFallback,
      categoryMapping: parseCategoryMapping(config.categoryMappingJson),
      hasCredentials: hasTargetCredentials(config),
      sourceUsers,
      sourceCategories,
      targetCategories,
    })
  } catch (err: any) {
    console.error('WP metadata error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar metadados dos WordPress.' },
      { status: 500 }
    )
  }
}
