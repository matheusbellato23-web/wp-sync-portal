import { NextResponse } from 'next/server'
import { getCurrentAdmin } from '@/lib/auth'
import { getSyncConfig, normalizeBaseUrl } from '@/lib/config'
import { fetchWpSiteInfo, testTargetConnection } from '@/lib/wp-client'

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const config = await getSyncConfig()

    const sourceUrl = normalizeBaseUrl(body.sourceUrl || config.sourceUrl)
    const targetUrl = normalizeBaseUrl(body.targetUrl || config.targetUrl)
    const targetUsername =
      typeof body.targetUsername === 'string' && body.targetUsername.trim()
        ? body.targetUsername.trim()
        : config.targetUsername
    const targetAppPassword =
      typeof body.targetAppPassword === 'string' && body.targetAppPassword.trim()
        ? body.targetAppPassword.trim()
        : config.targetAppPassword

    let sourceResult: any
    try {
      const info = await fetchWpSiteInfo(sourceUrl)
      sourceResult = { ok: info.hasWpV2, ...info }
    } catch (err: any) {
      sourceResult = { ok: false, error: err?.message || 'Não foi possível conectar na origem.' }
    }

    let targetResult: any
    try {
      targetResult = await testTargetConnection(targetUrl, targetUsername, targetAppPassword)
    } catch (err: any) {
      targetResult = {
        ok: false,
        authenticated: false,
        error: err?.message || 'Não foi possível conectar no destino.',
      }
    }

    return NextResponse.json({
      source: sourceResult,
      target: targetResult,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao testar conexões.' },
      { status: 500 }
    )
  }
}
