import { NextResponse } from 'next/server'
import { getCurrentAdmin } from '@/lib/auth'
import { replicateSourcePost } from '@/lib/replicator'

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json()
    const sourcePostId = Number(body.sourcePostId)
    if (!sourcePostId || Number.isNaN(sourcePostId)) {
      return NextResponse.json({ error: 'Informe o ID da matéria de origem.' }, { status: 400 })
    }

    const result = await replicateSourcePost(sourcePostId, {
      title: typeof body.title === 'string' ? body.title : undefined,
      slug: typeof body.slug === 'string' ? body.slug : undefined,
      excerpt: typeof body.excerpt === 'string' ? body.excerpt : undefined,
      contentHtml: typeof body.contentHtml === 'string' ? body.contentHtml : undefined,
      coverImageUrl: body.coverImageUrl !== undefined ? body.coverImageUrl : undefined,
      targetCategoryIds: Array.isArray(body.targetCategoryIds)
        ? body.targetCategoryIds.map(Number).filter((n: number) => !Number.isNaN(n) && n > 0)
        : undefined,
      tagNames: Array.isArray(body.tagNames)
        ? body.tagNames.map(String).filter(Boolean)
        : undefined,
      status: body.status === 'publish' ? 'publish' : 'draft',
      dateMode:
        body.dateMode === 'original' || body.dateMode === 'custom' ? body.dateMode : 'now',
      customDateBrazil:
        typeof body.customDateBrazil === 'string' ? body.customDateBrazil : undefined,
      rehostInlineImages:
        typeof body.rehostInlineImages === 'boolean' ? body.rehostInlineImages : undefined,
      mode: 'MANUAL',
    })

    return NextResponse.json({ ok: true, result })
  } catch (err: any) {
    console.error('Replicate single error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao replicar matéria.' },
      { status: 500 }
    )
  }
}
