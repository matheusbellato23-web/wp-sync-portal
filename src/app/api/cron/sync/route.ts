import { NextResponse } from 'next/server'
import { getCurrentAdmin } from '@/lib/auth'
import { runAutoSyncCycle, tickAutoSyncIfDue } from '@/lib/auto-sync'

async function handleCron(request: Request) {
  const internalToken = process.env.__INTERNAL_CRON_TOKEN || ''
  const providedInternal = request.headers.get('x-internal-cron') || ''
  const isInternal = Boolean(internalToken && providedInternal && providedInternal === internalToken)

  if (!isInternal) {
    const secret = (process.env.CRON_SECRET || '').trim()
    const { searchParams } = new URL(request.url)
    const token =
      searchParams.get('token') ||
      request.headers.get('x-cron-secret') ||
      request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')

    const hasValidCronSecret = Boolean(secret && token && token === secret)
    if (!hasValidCronSecret) {
      const admin = await getCurrentAdmin()
      if (!admin) {
        return NextResponse.json({ error: 'Não autenticado ou token de cron inválido.' }, { status: 401 })
      }
    }
  }

  const { searchParams } = new URL(request.url)
  const isTick = searchParams.get('tick') === '1'
  const summary = isTick ? await tickAutoSyncIfDue() : await runAutoSyncCycle({ force: false })
  return NextResponse.json({ ok: true, summary })
}

export async function GET(request: Request) {
  return handleCron(request)
}

export async function POST(request: Request) {
  return handleCron(request)
}
