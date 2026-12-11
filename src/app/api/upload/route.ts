import { NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs/promises'
import crypto from 'crypto'
import { getCurrentAdmin } from '@/lib/auth'
import { apiUrl } from '@/lib/base-path'

const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

export async function POST(request: Request) {
  const admin = await getCurrentAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  try {
    const formData = await request.formData()
    const file = formData.get('file')
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 })
    }

    const ext = ALLOWED_TYPES[file.type]
    if (!ext) {
      return NextResponse.json(
        { error: 'Formato não suportado. Use JPG, PNG, WebP ou GIF.' },
        { status: 400 }
      )
    }

    if (file.size > 12 * 1024 * 1024) {
      return NextResponse.json({ error: 'Imagem excede o limite de 12 MB.' }, { status: 400 })
    }

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads')
    await fs.mkdir(uploadsDir, { recursive: true })

    const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`
    const arrayBuffer = await file.arrayBuffer()
    await fs.writeFile(path.join(uploadsDir, filename), Buffer.from(arrayBuffer))

    return NextResponse.json({ ok: true, url: apiUrl(`/api/uploads/${filename}`) })
  } catch (err) {
    console.error('Upload error:', err)
    return NextResponse.json({ error: 'Erro ao salvar imagem.' }, { status: 500 })
  }
}
