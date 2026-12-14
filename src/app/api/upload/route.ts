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

function matchesImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  }
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  }
  if (mime === 'image/gif') {
    return buf.subarray(0, 4).toString('ascii') === 'GIF8'
  }
  if (mime === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    )
  }
  return false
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

    if (file.size <= 0) {
      return NextResponse.json({ error: 'Arquivo de imagem vazio.' }, { status: 400 })
    }

    if (file.size > 12 * 1024 * 1024) {
      return NextResponse.json({ error: 'Imagem excede o limite de 12 MB.' }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    if (!matchesImageMagicBytes(buffer, file.type)) {
      return NextResponse.json(
        { error: 'Conteúdo do arquivo não corresponde a uma imagem válida (JPG, PNG, WebP ou GIF).' },
        { status: 400 }
      )
    }

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads')
    await fs.mkdir(uploadsDir, { recursive: true })

    const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`
    await fs.writeFile(path.join(uploadsDir, filename), buffer)

    return NextResponse.json({ ok: true, url: apiUrl(`/api/uploads/${filename}`) })
  } catch (err) {
    console.error('Upload error:', err)
    return NextResponse.json({ error: 'Erro ao salvar imagem.' }, { status: 500 })
  }
}
