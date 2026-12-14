'use client'

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Eye,
  Send,
  FileEdit,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Image as ImageIcon,
  Upload,
  Loader2,
  Clock,
  Calendar,
} from 'lucide-react'
import RichTextEditor from '@/components/RichTextEditor'
import { formatArticleHtml, slugify } from '@/lib/formatArticleHtml'
import {
  formatBrDateTime,
  fromBrazilDateTimeLocal,
  toBrazilDateTimeLocal,
} from '@/lib/date'
import { apiUrl } from '@/lib/base-path'
import { buildWpAdminEditUrl, getWpStatusLabel } from '@/lib/wp-urls'

interface TargetCategory {
  id: number
  name: string
  slug: string
  count: number
}

interface SourcePostPayload {
  post: {
    id: number
    date: string
    slug: string
    link: string
    title: string
    excerpt: string
    contentHtml: string
    authorName: string
    categoryNames: string[]
    tagNames: string[]
    featuredImageUrl: string | null
    inlineImageCount: number
  }
  suggestedCategoryIds: number[]
  targetCategories: TargetCategory[]
  defaults: {
    status: 'publish' | 'draft'
    dateMode: 'now' | 'original'
    rehostInlineImages: boolean
    targetName: string
    targetUrl: string
    sourceName: string
    hasCredentials: boolean
  }
  existingInTarget: {
    via: 'PORTAL' | 'WORDPRESS'
    targetPostId: number | null
    targetLink: string | null
    syncedAt: string
  } | null
}

export default function EditarReplicacaoPage() {
  const params = useParams<{ sourceId: string }>()
  const sourceId = Number(params?.sourceId)

  const [payload, setPayload] = useState<SourcePostPayload | null>(null)
  const [loadingPage, setLoadingPage] = useState(true)
  const [pageError, setPageError] = useState('')

  // Editable fields (modeled after Lavras Notícias PostEditorForm)
  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [excerpt, setExcerpt] = useState('')
  const [content, setContent] = useState('')
  const [coverImage, setCoverImage] = useState('')
  const [tagsInput, setTagsInput] = useState('')
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([])
  const [publishedAt, setPublishedAt] = useState('') // YYYY-MM-DDTHH:mm (Brazil time)
  const [dateModeState, setDateModeState] = useState<'now' | 'original' | 'custom'>('now')
  const [rehostInlineImages, setRehostInlineImages] = useState(true)

  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit')
  const [uploadingCover, setUploadingCover] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [hasEdited, setHasEdited] = useState(false)
  const [successResult, setSuccessResult] = useState<{
    targetPostId: number
    targetLink: string
    targetStatus: string
    rehostedImagesCount: number
    warnings: string[]
  } | null>(null)

  useEffect(() => {
    if (!hasEdited || successResult) return
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasEdited, successResult])

  useEffect(() => {
    if (!sourceId || Number.isNaN(sourceId)) {
      setPageError('ID da matéria inválido.')
      setLoadingPage(false)
      return
    }

    let active = true
    setLoadingPage(true)
    fetch(apiUrl(`/api/posts/${sourceId}`), { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Erro ao carregar matéria.')
        return data as SourcePostPayload
      })
      .then((data) => {
        if (!active) return
        setPayload(data)
        setTitle(data.post.title || '')
        setSlug(data.post.slug || slugify(data.post.title || ''))
        setExcerpt(data.post.excerpt || '')
        setContent(data.post.contentHtml || '')
        setCoverImage(data.post.featuredImageUrl || '')
        setTagsInput((data.post.tagNames || []).join(', '))
        setSelectedCategoryIds(data.suggestedCategoryIds || [])
        setRehostInlineImages(Boolean(data.defaults.rehostInlineImages))
        // Padrão: hora do envio (agora em Brasília), permitindo personalizar!
        setPublishedAt(toBrazilDateTimeLocal(new Date()))
        setDateModeState('now')
      })
      .catch((err: any) => {
        if (active) setPageError(err?.message || 'Erro ao carregar matéria.')
      })
      .finally(() => {
        if (active) setLoadingPage(false)
      })

    return () => {
      active = false
    }
  }, [sourceId])

  const toggleCategory = (id: number) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleCoverUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadingCover(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch(apiUrl('/api/upload'), { method: 'POST', body: fd })
      const data = await res.json()
      if (res.ok && data.url) {
        setCoverImage(data.url)
      } else {
        setError(data.error || 'Erro ao enviar foto de capa.')
      }
    } catch {
      setError('Erro de conexão ao enviar foto de capa.')
    } finally {
      setUploadingCover(false)
    }
  }

  const isFutureSchedule = (() => {
    if (dateModeState === 'now' || !publishedAt) return false
    const dt = fromBrazilDateTimeLocal(publishedAt)
    return Boolean(dt && dt.getTime() > Date.now() + 60_000)
  })()

  const handleReplicate = async (targetStatus: 'publish' | 'draft') => {
    if (!title.trim()) {
      setError('Informe o título da matéria.')
      return
    }
    if (!content.trim()) {
      setError('O conteúdo da matéria não pode estar vazio.')
      return
    }

    if (payload?.existingInTarget && !successResult) {
      const ok = window.confirm(
        `Esta matéria já existe no ${payload.defaults.targetName} (ID #${payload.existingInTarget.targetPostId}). Deseja realmente criar uma nova cópia como ${
          targetStatus === 'draft' ? 'RASCUNHO' : 'PUBLICADA'
        }?`
      )
      if (!ok) return
    } else if (targetStatus === 'publish') {
      const ok = window.confirm(
        isFutureSchedule
          ? `Confirmar AGENDAMENTO desta matéria no ${payload?.defaults.targetName || 'destino'}?`
          : `Confirmar PUBLICAÇÃO IMEDIATA desta matéria no ${payload?.defaults.targetName || 'destino'}? (Se preferir revisar no WordPress antes, use "Salvar como Rascunho".)`
      )
      if (!ok) return
    }

    setSubmitting(true)
    setError('')
    setSuccessResult(null)

    try {
      const tagNames = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)

      const res = await fetch(apiUrl('/api/replicate/single'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourcePostId: sourceId,
          title: title.trim(),
          slug: slug.trim(),
          excerpt,
          contentHtml: content,
          coverImageUrl: coverImage.trim() || null,
          targetCategoryIds: selectedCategoryIds,
          tagNames,
          status: targetStatus,
          dateMode: dateModeState === 'now' ? 'now' : 'custom',
          customDateBrazil: dateModeState === 'now' ? undefined : publishedAt,
          rehostInlineImages,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao enviar matéria para o WordPress destino.')
      }

      setSuccessResult(data.result)
      setHasEdited(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err: any) {
      setError(err?.message || 'Erro ao replicar matéria.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loadingPage) {
    return (
      <div className="max-w-7xl mx-auto p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
        <Loader2 size={24} className="animate-spin text-primary" />
        <span>Carregando matéria completa do WordPress origem...</span>
      </div>
    )
  }

  if (pageError || !payload) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-xl border border-rose-200 p-6 space-y-3">
        <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
          <AlertCircle size={18} />
          <span>{pageError || 'Matéria não encontrada.'}</span>
        </div>
        <Link
          href="/varredura"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
        >
          <ArrowLeft size={14} /> Voltar para Varredura
        </Link>
      </div>
    )
  }

  const targetHostDisplay = payload.defaults.targetUrl.replace(/^https?:\/\//, '')

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-24 md:pb-8">
      {/* Top Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Link
            href="/varredura"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200 transition-colors shrink-0"
            title="Voltar para Varredura"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-archivo-black text-xl sm:text-2xl text-editorial-black">
                Editar & Replicar Matéria
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-200 text-slate-700">
                Origem #{payload.post.id}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
              <span>
                Original de <strong>{payload.defaults.sourceName}</strong> em{' '}
                {formatBrDateTime(payload.post.date)}
              </span>
              <a
                href={payload.post.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline font-semibold"
              >
                Abrir original <ExternalLink size={11} />
              </a>
            </p>
          </div>
        </div>

        {/* Desktop Actions */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={submitting || !payload.defaults.hasCredentials}
            onClick={() => handleReplicate('draft')}
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary-dark text-white text-xs sm:text-sm font-bold uppercase tracking-wider px-5 py-2.5 rounded-lg shadow hover:shadow-md transition-all disabled:opacity-50"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <FileEdit size={15} />}
            <span>{submitting ? 'Enviando...' : 'Salvar como Rascunho'}</span>
          </button>

          <button
            type="button"
            disabled={submitting || !payload.defaults.hasCredentials}
            onClick={() => handleReplicate('publish')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-emerald-600 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
          >
            <Send size={14} />
            <span>
              {isFutureSchedule
                ? `Agendar no ${payload.defaults.targetName}`
                : `Publicar no ${payload.defaults.targetName}`}
            </span>
          </button>
        </div>
      </div>

      {/* Alerts */}
      {!payload.defaults.hasCredentials && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>
              Conecte o usuário e a Senha de Aplicativo do {payload.defaults.targetName} em Configurações para liberar o envio.
            </span>
          </div>
          <Link href="/configuracoes" className="font-bold text-primary hover:underline shrink-0">
            Configurar →
          </Link>
        </div>
      )}

      {payload.existingInTarget && !successResult && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-teal-600 shrink-0" />
            <span>
              <strong>Aviso:</strong> esta matéria já foi detectada no {payload.defaults.targetName} (ID #{payload.existingInTarget.targetPostId}). Você ainda pode editar e enviar uma nova cópia se desejar.
            </span>
          </div>
          <div className="flex items-center gap-3">
            {buildWpAdminEditUrl(payload.defaults.targetUrl, payload.existingInTarget.targetPostId) && (
              <a
                href={buildWpAdminEditUrl(
                  payload.defaults.targetUrl,
                  payload.existingInTarget.targetPostId
                )!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-blue-800 hover:underline"
              >
                <FileEdit size={12} /> Editar no WP-Admin
              </a>
            )}
            {payload.existingInTarget.targetLink && (
              <a
                href={payload.existingInTarget.targetLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-teal-800 hover:underline"
              >
                Ver matéria <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successResult && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm text-emerald-800">
              <CheckCircle2 size={18} />
              <span>
                Matéria replicada com sucesso no {payload.defaults.targetName}! (ID #{successResult.targetPostId} · Status: {getWpStatusLabel(successResult.targetStatus)})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {buildWpAdminEditUrl(payload.defaults.targetUrl, successResult.targetPostId) && (
                <a
                  href={buildWpAdminEditUrl(
                    payload.defaults.targetUrl,
                    successResult.targetPostId
                  )!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white font-bold hover:bg-primary-dark"
                >
                  <FileEdit size={12} />
                  <span>Abrir no WP-Admin</span>
                </a>
              )}
              {successResult.targetLink && (
                <a
                  href={successResult.targetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold hover:bg-emerald-800"
                >
                  Ver no {payload.defaults.targetName} <ExternalLink size={12} />
                </a>
              )}
              <Link
                href="/varredura"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-800 font-bold hover:bg-emerald-100"
              >
                Voltar à Varredura
              </Link>
            </div>
          </div>
          <p className="text-[11px] text-emerald-800">
            Imagens hospedadas no destino: <strong>{successResult.rehostedImagesCount}</strong>.
          </p>
          {successResult.warnings.length > 0 && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
              Avisos: {successResult.warnings.join(' | ')}
            </div>
          )}
        </div>
      )}

      {/* Editor 2-Column Layout (Lavras Notícias Pattern) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left Column (2/3) */}
        <div className="lg:col-span-2 space-y-4 min-w-0">
          {/* Title, Slug, Excerpt */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div>
              <label className="block text-xs font-archivo font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Título da Matéria *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setHasEdited(true)
                }}
                className="w-full text-base sm:text-lg font-source-serif font-bold px-3 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-archivo font-bold uppercase tracking-wider text-slate-500">
                  Slug (URL amigável no destino)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSlug(slugify(title))
                    setHasEdited(true)
                  }}
                  className="text-[11px] font-bold text-primary hover:underline"
                >
                  Gerar do título
                </button>
              </div>
              <div className="flex items-center text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 min-w-0">
                <span className="hidden sm:inline shrink-0">{targetHostDisplay}/</span>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value)
                    setHasEdited(true)
                  }}
                  className="flex-1 min-w-0 w-full bg-transparent text-slate-800 font-mono focus:outline-none sm:ml-1 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-archivo font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Resumo / Excerpt
              </label>
              <textarea
                rows={2}
                value={excerpt}
                onChange={(e) => {
                  setExcerpt(e.target.value)
                  setHasEdited(true)
                }}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-primary resize-y"
              />
            </div>
          </div>

          {/* Visual + Code Editor & Preview */}
          <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3 mb-4">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className={`text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded transition-colors ${
                    activeTab === 'edit'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Editor Visual / HTML
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 ${
                    activeTab === 'preview'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  <Eye size={13} />
                  <span>Pré-visualização</span>
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Clique em <strong>Código HTML</strong> no editor se quiser editar o HTML direto.
              </span>
            </div>

            {activeTab === 'edit' ? (
              <RichTextEditor
                value={content}
                onChange={(html) => {
                  setContent(html)
                  setHasEdited(true)
                }}
              />
            ) : (
              <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-lg min-h-[360px]">
                <h2 className="font-source-serif font-bold text-xl sm:text-2xl text-editorial-black mb-3">
                  {title || 'Título da Notícia'}
                </h2>
                {excerpt && (
                  <p className="text-slate-600 font-source-serif italic text-sm mb-4">
                    {excerpt}
                  </p>
                )}
                <div
                  className="article-prose"
                  dangerouslySetInnerHTML={{
                    __html: content ? formatArticleHtml(content) : '<p>Sem conteúdo</p>',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Column (1/3): Publishing & Media Settings */}
        <div className="space-y-4 min-w-0">
          {/* Date & Time (Brazil Time — Default NOW, customizable!) */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-archivo-black text-xs uppercase tracking-wider text-editorial-black border-b border-slate-100 pb-2 flex items-center gap-1.5">
              <Clock size={14} className="text-primary" />
              <span>Data, Hora & Categorias</span>
            </h3>

            {/* Data e Hora */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-archivo font-bold uppercase tracking-wider text-slate-700">
                  Data e Hora da Publicação
                </label>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 text-primary">
                  {dateModeState === 'now'
                    ? 'Hora do envio'
                    : isFutureSchedule
                    ? 'Agendada'
                    : 'Personalizada'}
                </span>
              </div>

              <input
                type="datetime-local"
                value={publishedAt}
                onChange={(e) => {
                  setPublishedAt(e.target.value)
                  setDateModeState('custom')
                }}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-primary bg-white"
              />

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setPublishedAt(toBrazilDateTimeLocal(new Date()))
                    setDateModeState('now')
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                    dateModeState === 'now'
                      ? 'bg-primary text-white'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Usar agora (padrão)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPublishedAt(toBrazilDateTimeLocal(payload.post.date))
                    setDateModeState('original')
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                    dateModeState === 'original'
                      ? 'bg-slate-800 text-white'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Calendar size={11} />
                  <span>Data original do BRN</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-500">
                Horário de Brasília. Por padrão envia com a hora atual; se escolher uma data futura, o WordPress agenda automaticamente.
              </p>
            </div>

            {/* Categories */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-archivo font-bold uppercase tracking-wider text-slate-700">
                  Categorias no {payload.defaults.targetName}
                </label>
                <span className="text-[10px] font-semibold text-primary">
                  {selectedCategoryIds.length} selecionada(s)
                </span>
              </div>
              {payload.post.categoryNames.length > 0 && (
                <p className="text-[11px] text-slate-500 mb-2">
                  Na origem: <strong>{payload.post.categoryNames.join(', ')}</strong>
                </p>
              )}
              <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1">
                {payload.targetCategories.map((c) => {
                  const checked = selectedCategoryIds.includes(c.id)
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded cursor-pointer text-xs transition-colors ${
                        checked
                          ? 'bg-primary/10 text-primary font-bold'
                          : 'hover:bg-white text-slate-700 font-medium'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCategory(c.id)}
                        className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary shrink-0"
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                  )
                })}
              </div>
            </div>

            {/* Tags */}
            <div>
              <label className="block text-xs font-archivo font-bold uppercase tracking-wider text-slate-700 mb-1">
                Tags (separadas por vírgula)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="ex: Itaquá, Natal, Cultura"
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-primary"
              />
            </div>

            {/* Inline Images Option */}
            <div className="pt-2 border-t border-slate-100">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rehostInlineImages}
                  onChange={(e) => setRehostInlineImages(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary shrink-0"
                />
                <div>
                  <span className="font-bold text-xs text-editorial-black block">
                    Re-hospedar imagens do texto ({payload.post.inlineImageCount} detectada(s))
                  </span>
                  <span className="text-[11px] text-slate-500 block mt-0.5">
                    Envia cada foto interna para a biblioteca do {payload.defaults.targetName} e remove referências ao domínio de origem.
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Cover Image Box */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <h3 className="font-archivo-black text-xs uppercase tracking-wider text-editorial-black border-b border-slate-100 pb-2">
              Imagem Destacada (Capa)
            </h3>

            {coverImage ? (
              <div className="rounded-lg overflow-hidden border border-slate-200 aspect-[16/10] bg-slate-100">
                <img src={coverImage} alt="Capa" className="w-full h-full object-cover" />
              </div>
            ) : (
              <div className="p-5 border-2 border-dashed border-slate-200 rounded-lg text-center text-slate-400 text-xs">
                <ImageIcon className="mx-auto text-slate-300 mb-1" size={24} />
                <span>Sem imagem destacada</span>
              </div>
            )}

            <label className="flex items-center justify-center gap-2 w-full cursor-pointer rounded-lg bg-slate-50 border border-dashed border-slate-300 hover:border-primary hover:text-primary px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors">
              {uploadingCover ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Enviando capa...</span>
                </>
              ) : (
                <>
                  <Upload size={14} />
                  <span>Trocar capa (enviar do computador)</span>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                disabled={uploadingCover}
                onChange={(e) => {
                  handleCoverUpload(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                URL da imagem destacada
              </label>
              <input
                type="text"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                placeholder="https://..."
                className="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Fixed Mobile Action Bar */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-3 py-2.5 flex items-center gap-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <button
          type="button"
          disabled={submitting || !payload.defaults.hasCredentials}
          onClick={() => handleReplicate('draft')}
          className="flex-[1.5] inline-flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-dark text-white text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-lg shadow disabled:opacity-50"
        >
          {submitting ? <Loader2 size={14} className="animate-spin" /> : <FileEdit size={14} />}
          <span>{submitting ? 'Enviando...' : 'Enviar Rascunho'}</span>
        </button>

        <button
          type="button"
          disabled={submitting || !payload.defaults.hasCredentials}
          onClick={() => handleReplicate('publish')}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-emerald-600 bg-emerald-50 text-xs font-bold text-emerald-800 disabled:opacity-50"
        >
          <Send size={14} />
          <span>{isFutureSchedule ? 'Agendar' : 'Publicar'}</span>
        </button>
      </div>
    </div>
  )
}
