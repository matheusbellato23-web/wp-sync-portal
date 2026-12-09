import { NextResponse } from 'next/server'
import { getCurrentAdmin } from '@/lib/auth'
import { runAutoSyncCycle } from '@/lib/auto-sync'

export async function POST() {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const summary = await runAutoSyncCycle({ force: true })
  return NextResponse.json({ ok: true, summary })
}
