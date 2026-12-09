import { NextResponse } from 'next/server'
import { runAutoSyncCycle } from '@/lib/auto-sync'

async function handleCron(request: Request) {
  const secret = (process.env.CRON_SECRET || '').trim()
  if (secret) {
    const { searchParams } = new URL(request.url)
    const token =
      searchParams.get('token') ||
      request.headers.get('x-cron-secret') ||
      request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    if (token !== secret) {
      return NextResponse.json({ error: 'Token inválido.' }, { status: 401 })
    }
  }

  const summary = await runAutoSyncCycle({ force: false })
  return NextResponse.json({ ok: true, summary })
}

export async function GET(request: Request) {
  return handleCron(request)
}

export async function POST(request: Request) {
  return handleCron(request)
}
