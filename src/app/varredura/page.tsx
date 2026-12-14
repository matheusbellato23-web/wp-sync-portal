'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Radar,
  Search,
  RefreshCw,
  CheckSquare,
  Square,
  Edit3,
  FileEdit,
  Send,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Layers,
  Loader2,
  ChevronLeft,
  ChevronRight,
  X,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react'
import {
  formatBrDateTime,
  getNovemberUntilYesterdayRange,
  toBrazilDateOnly,
  toBrazilDateTimeLocal,
} from '@/lib/date'
import { apiUrl } from '@/lib/base-path'
import { buildWpAdminEditUrl, formatDateOnlyBr, getWpStatusLabel } from '@/lib/wp-urls'

interface WpUser {
  id: number
  name: string
  slug: string
}

interface WpCategory {
  id: number
  name: string
  slug: string
  count: number
}

interface ScannedPost {
  id: number
  date: string
  slug: string
  link: string
  title: string
  excerpt: string
  authorId: number
  authorName: string
  categories: number[]
  categoryNames: string[]
  featuredImageUrl: string | null
  syncState: 'PENDING' | 'SYNCED_PORTAL' | 'EXISTS_TARGET' | 'FAILED'
  targetPostId: number | null
  targetLink: string | null
  targetStatus: string | null
  syncedAt: string | null
  errorMessage: string | null
}

interface SelectedItem {
  id: number
  title: string
  date: string
}

export default function VarreduraPage() {
  const router = useRouter()
  const defaultNov = getNovemberUntilYesterdayRange()

  // Filters
  const [after, setAfter] = useState(defaultNov.startDate)
  const [before, setBefore] = useState(defaultNov.endDate)
  const [author, setAuthor] = useState<string>('')
  const [category, setCategory] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'synced'>('all')
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [activePreset, setActivePreset] = useState<'nov' | '7d' | '30d' | 'all' | 'custom'>('nov')

  // Metadata
  const [authors, setAuthors] = useState<WpUser[]>([])
  const [categories, setCategories] = useState<WpCategory[]>([])
  const [metaLoaded, setMetaLoaded] = useState(false)
  const [hasCredentials, setHasCredentials] = useState(true)
  const [targetName, setTargetName] = useState('Destino')
  const [targetUrl, setTargetUrl] = useState('')
  const [sourceName, setSourceName] = useState('Origem')

  // Results
  const [posts, setPosts] = useState<ScannedPost[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [pageSummary, setPageSummary] = useState<{ pending: number; synced: number }>({
    pending: 0,
    synced: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState<{
    type: 'success' | 'error'
    msg: string
    editUrl?: string | null
  } | null>(null)

  const scanAbortRef = useRef<AbortController | null>(null)

  // Selection & Quick Actions
  const [selectedMap, setSelectedMap] = useState<Record<number, SelectedItem>>({})
  const [quickSendStatus, setQuickSendStatus] = useState<'draft' | 'publish'>('draft')
  const [replicatingId, setReplicatingId] = useState<number | null>(null)
  const [collectingAll, setCollectingAll] = useState(false)

  // Batch Modal
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [batchItemsToSubmit, setBatchItemsToSubmit] = useState<SelectedItem[]>([])
  const [batchName, setBatchName] = useState('')
  const [batchStatus, setBatchStatus] = useState<'publish' | 'draft'>('draft')
  const [batchDateMode, setBatchDateMode] = useState<'now' | 'original' | 'custom'>('now')
  const [batchCustomDate, setBatchCustomDate] = useState('')
  const [batchStaggerMin, setBatchStaggerMin] = useState(0)
  const [batchRehostInline, setBatchRehostInline] = useState(true)
  const [batchError, setBatchError] = useState('')
  const [submittingBatch, setSubmittingBatch] = useState(false)

  // Load metadata once
  useEffect(() => {
    setBatchCustomDate(toBrazilDateTimeLocal(new Date()))
    fetch(apiUrl('/api/wp/metadata'), { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.sourceUsers)) setAuthors(d.sourceUsers)
        if (Array.isArray(d.sourceCategories)) setCategories(d.sourceCategories)
        if (d.sourceDefaultAuthorId) setAuthor(String(d.sourceDefaultAuthorId))
        else setAuthor('all')
        setHasCredentials(Boolean(d.hasCredentials))
        if (d.targetName) setTargetName(d.targetName)
        if (d.targetUrl) setTargetUrl(d.targetUrl)
        if (d.sourceName) setSourceName(d.sourceName)
        setMetaLoaded(true)
      })
      .catch(() => {
        setAuthor('all')
        setMetaLoaded(true)
      })
  }, [])

  const runScan = useCallback(
    async (pageNum: number, forceRefresh = false) => {
      if (!metaLoaded) return

      if (scanAbortRef.current) {
        scanAbortRef.current.abort()
      }
      const controller = new AbortController()
      scanAbortRef.current = controller

      setLoading(true)
      setError('')
      try {
        const qs = new URLSearchParams()
        if (after) qs.set('after', after)
        if (before) qs.set('before', before)
        if (author) qs.set('author', author)
        if (category && category !== 'all') qs.set('category', category)
        if (statusFilter !== 'all') qs.set('status', statusFilter)
        if (appliedSearch.trim()) qs.set('search', appliedSearch.trim())
        qs.set('page', String(pageNum))
        qs.set('perPage', '20')
        if (forceRefresh) qs.set('refresh', '1')

        const res = await fetch(apiUrl(`/api/scan?${qs.toString()}`), {
          cache: 'no-store',
          signal: controller.signal,
        })
        const data = await res.json()
        if (!res.ok) {
          throw new Error(data.error || 'Erro ao carregar matérias.')
        }
        setPosts(data.posts || [])
        setTotal(data.total || 0)
        setTotalPages(data.totalPages || 1)
        setPageSummary(data.pageSummary || { pending: 0, synced: 0 })
      } catch (err: any) {
        if (err?.name === 'AbortError') return
        setError(err?.message || 'Erro ao conectar no WordPress origem.')
      } finally {
        if (scanAbortRef.current === controller) {
          setLoading(false)
        }
      }
    },
    [metaLoaded, after, before, author, category, statusFilter, appliedSearch]
  )

  useEffect(() => {
    if (metaLoaded) {
      runScan(page)
    }
    return () => {
      scanAbortRef.current?.abort()
    }
  }, [metaLoaded, page, runScan])

  const applyPreset = (preset: 'nov' | '7d' | '30d' | 'all') => {
    setActivePreset(preset)
    setPage(1)
    const now = new Date()
    if (preset === 'nov') {
      const r = getNovemberUntilYesterdayRange()
      setAfter(r.startDate)
      setBefore(r.endDate)
    } else if (preset === '7d') {
      const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      setAfter(toBrazilDateOnly(start))
      setBefore(toBrazilDateOnly(now))
    } else if (preset === '30d') {
      const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
      setAfter(toBrazilDateOnly(start))
      setBefore(toBrazilDateOnly(now))
    } else {
      setAfter('')
      setBefore('')
    }
  }

  const toggleSelect = (post: ScannedPost) => {
    setSelectedMap((prev) => {
      const next = { ...prev }
      if (next[post.id]) {
        delete next[post.id]
      } else {
        next[post.id] = { id: post.id, title: post.title, date: post.date }
      }
      return next
    })
  }

  const pendingOnPage = posts.filter((p) => p.syncState === 'PENDING' || p.syncState === 'FAILED')
  const allPendingSelectedOnPage =
    pendingOnPage.length > 0 && pendingOnPage.every((p) => Boolean(selectedMap[p.id]))

  const toggleSelectPendingOnPage = () => {
    setSelectedMap((prev) => {
      const next = { ...prev }
      if (allPendingSelectedOnPage) {
        for (const p of pendingOnPage) delete next[p.id]
      } else {
        for (const p of pendingOnPage) {
          next[p.id] = { id: p.id, title: p.title, date: p.date }
        }
      }
      return next
    })
  }

  const clearSelection = () => setSelectedMap({})

  const handleQuickReplicate = async (post: ScannedPost) => {
    if (!hasCredentials) {
      setToast({
        type: 'error',
        msg: 'Configure a Senha de Aplicativo do destino em Configurações antes de enviar.',
      })
      return
    }

    const isSynced = post.syncState === 'SYNCED_PORTAL' || post.syncState === 'EXISTS_TARGET'
    if (isSynced) {
      const ok = window.confirm(
        `A matéria "${post.title}" já existe no ${targetName}. Deseja realmente criar uma nova cópia como ${
          quickSendStatus === 'draft' ? 'RASCUNHO' : 'PUBLICADA'
        }?`
      )
      if (!ok) return
    } else if (quickSendStatus === 'publish') {
      const ok = window.confirm(
        `Confirmar PUBLICAÇÃO IMEDIATA de "${post.title}" no ${targetName}? (Para revisar antes, mude o envio rápido para "Salvar como Rascunho".)`
      )
      if (!ok) return
    }

    setReplicatingId(post.id)
    setToast(null)
    try {
      const res = await fetch(apiUrl('/api/replicate/single'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourcePostId: post.id,
          dateMode: 'now',
          status: quickSendStatus,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao replicar matéria.')

      const editUrl = buildWpAdminEditUrl(targetUrl, data.result?.targetPostId)
      setToast({
        type: 'success',
        msg:
          quickSendStatus === 'draft'
            ? `Matéria "${post.title}" salva como RASCUNHO no ${targetName}!`
            : `Matéria "${post.title}" publicada no ${targetName}!`,
        editUrl,
      })
      setSelectedMap((prev) => {
        const next = { ...prev }
        delete next[post.id]
        return next
      })
      runScan(page, true)
    } catch (err: any) {
      setToast({ type: 'error', msg: err?.message || 'Erro ao replicar.' })
    } finally {
      setReplicatingId(null)
    }
  }

  const openSelectedBatchModal = () => {
    const items = Object.values(selectedMap)
    if (items.length === 0) return
    setBatchError('')
    setBatchItemsToSubmit(items)
    setBatchName(`Seleção manual (${items.length} matérias)`)
    setBatchCustomDate(toBrazilDateTimeLocal(new Date()))
    setBatchModalOpen(true)
  }

  const handleCollectAllPendingInPeriod = async () => {
    setCollectingAll(true)
    setToast(null)
    try {
      const res = await fetch(apiUrl('/api/scan/all-pending'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          after,
          before,
          author,
          category,
          search: appliedSearch.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao coletar pendentes.')

      if (!data.pending || data.pending.length === 0) {
        setToast({
          type: 'success',
          msg: `Todas as ${data.totalScanned} matérias desse filtro já existem no ${targetName}!`,
        })
        return
      }

      setBatchError('')
      setBatchItemsToSubmit(data.pending)
      const labelPeriod =
        after && before
          ? `${formatDateOnlyBr(after)} a ${formatDateOnlyBr(before)}`
          : 'Período filtrado'
      setBatchName(`Varredura ${labelPeriod} (${data.pending.length} pendentes)`)
      setBatchCustomDate(toBrazilDateTimeLocal(new Date()))
      setBatchModalOpen(true)
    } catch (err: any) {
      setToast({ type: 'error', msg: err?.message || 'Erro ao varrer pendentes.' })
    } finally {
      setCollectingAll(false)
    }
  }

  const handleConfirmBatch = async () => {
    if (batchItemsToSubmit.length === 0) return
    setBatchError('')

    if (batchDateMode === 'custom' && !batchCustomDate.trim()) {
      setBatchError('Informe a data e hora inicial para o modo personalizado.')
      return
    }

    setSubmittingBatch(true)
    try {
      const res = await fetch(apiUrl('/api/replicate/batch'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: batchName,
          items: batchItemsToSubmit,
          targetStatus: batchStatus,
          dateMode: batchDateMode,
          customStartDate: batchDateMode === 'custom' ? batchCustomDate : undefined,
          staggerMinutes: batchStaggerMin,
          rehostInlineImages: batchRehostInline,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao iniciar lote.')

      setBatchModalOpen(false)
      setSelectedMap({})
      router.push(`/lotes?id=${data.batch.id}`)
    } catch (err: any) {
      setBatchError(err?.message || 'Erro ao iniciar lote.')
    } finally {
      setSubmittingBatch(false)
    }
  }

  const selectedCount = Object.keys(selectedMap).length

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-24">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="font-archivo-black text-2xl text-editorial-black flex items-center gap-2">
            <Radar size={22} className="text-primary" />
            <span>Varredura & Replicação</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Explore as matérias de <strong>{sourceName}</strong>, edite se precisar ou selecione em lote para enviar ao <strong>{targetName}</strong>.
          </p>
        </div>

        <button
          type="button"
          data-tour="collect-all-btn"
          onClick={handleCollectAllPendingInPeriod}
          disabled={collectingAll || loading}
          className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-lg shadow transition-colors disabled:opacity-50"
        >
          {collectingAll ? (
            <>
              <Loader2 size={15} className="animate-spin" />
              <span>Varrendo todas as páginas...</span>
            </>
          ) : (
            <>
              <Sparkles size={15} className="text-amber-400" />
              <span>Coletar TODAS as pendentes do período</span>
            </>
          )}
        </button>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 size={16} className="shrink-0" />
            ) : (
              <AlertCircle size={16} className="shrink-0" />
            )}
            <span className="font-medium">{toast.msg}</span>
          </div>
          <div className="flex items-center gap-2">
            {toast.editUrl && (
              <a
                href={toast.editUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold hover:bg-emerald-800"
              >
                <FileEdit size={12} />
                <span>Abrir no WP-Admin</span>
              </a>
            )}
            <button type="button" onClick={() => setToast(null)} className="p-1">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Filter Panel */}
      <div
        data-tour="scan-filters"
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4"
      >
        {/* Quick Date Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
            Período rápido:
          </span>
          {[
            { id: 'nov', label: 'Novembro até ontem' },
            { id: '7d', label: 'Últimos 7 dias' },
            { id: '30d', label: 'Últimos 30 dias' },
            { id: 'all', label: 'Todas as datas' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                activePreset === p.id
                  ? 'bg-primary text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Filter Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Data Inicial
            </label>
            <input
              type="date"
              value={after}
              onChange={(e) => {
                setActivePreset('custom')
                setAfter(e.target.value)
                setPage(1)
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Data Final
            </label>
            <input
              type="date"
              value={before}
              onChange={(e) => {
                setActivePreset('custom')
                setBefore(e.target.value)
                setPage(1)
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Autor na Origem
            </label>
            <select
              value={author}
              onChange={(e) => {
                setAuthor(e.target.value)
                setPage(1)
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white focus:outline-none focus:border-primary"
            >
              <option value="all">Todos os autores</option>
              {authors.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name} (ID {u.id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Categoria
            </label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(1)
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white focus:outline-none focus:border-primary"
            >
              <option value="all">Todas categorias</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Status no Destino
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any)
                setPage(1)
              }}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white focus:outline-none focus:border-primary"
            >
              <option value="all">Todas</option>
              <option value="pending">Somente Pendentes</option>
              <option value="synced">Já no Destino</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Buscar título
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const trimmed = searchInput.trim()
                setPage(1)
                if (trimmed === appliedSearch) {
                  runScan(1)
                } else {
                  setAppliedSearch(trimmed)
                }
              }}
              className="flex gap-1.5"
            >
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  placeholder="Palavra-chave + Enter"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full min-w-0 rounded-lg border border-slate-300 pl-2.5 pr-7 py-2 text-xs focus:outline-none focus:border-primary"
                />
                {(searchInput || appliedSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('')
                      setAppliedSearch('')
                      setPage(1)
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
                    title="Limpar busca"
                    aria-label="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="p-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 shrink-0"
                title="Buscar"
              >
                <Search size={14} />
              </button>
            </form>
          </div>
        </div>

        {/* Summary Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-600">
            <span>
              Total no período: <strong className="text-slate-900">{total}</strong> matéria(s) ·
              Página <strong>{page}</strong> de <strong>{totalPages || 1}</strong>
            </span>
            {!loading && (pageSummary.pending > 0 || pageSummary.synced > 0) && (
              <span className="text-[11px] text-slate-500">
                (nesta página: <strong className="text-amber-700">{pageSummary.pending}</strong>{' '}
                pendente(s) · <strong className="text-emerald-700">{pageSummary.synced}</strong> já
                no destino)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              data-tour="quick-send-mode"
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold rounded-lg px-2.5 py-1 border ${
                quickSendStatus === 'publish'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <span>Envio rápido:</span>
              <select
                value={quickSendStatus}
                onChange={(e) => setQuickSendStatus(e.target.value as 'draft' | 'publish')}
                className={`bg-transparent font-bold focus:outline-none cursor-pointer ${
                  quickSendStatus === 'publish' ? 'text-amber-800' : 'text-primary'
                }`}
              >
                <option value="draft">Salvar como Rascunho (Padrão)</option>
                <option value="publish">Publicar direto</option>
              </select>
            </label>
            <button
              type="button"
              onClick={toggleSelectPendingOnPage}
              disabled={pendingOnPage.length === 0}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 disabled:opacity-40"
            >
              {allPendingSelectedOnPage
                ? 'Desmarcar pendentes desta página'
                : 'Marcar pendentes desta página'}
            </button>
            <button
              type="button"
              onClick={() => runScan(page, true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Reescanear</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => runScan(page, true)}
            className="px-3 py-1 rounded bg-rose-700 text-white font-bold hover:bg-rose-800"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Results List */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
            <Loader2 size={24} className="animate-spin text-primary" />
            <span>Varrendo matérias do WordPress e cruzando duplicados...</span>
          </div>
        ) : posts.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            {statusFilter === 'pending' && pageSummary.synced > 0 ? (
              <>
                <CheckCircle2 size={30} className="mx-auto text-emerald-500" />
                <p className="text-sm font-bold text-slate-700">
                  Todas as {pageSummary.synced} matérias da página {page} já estão no {targetName}!
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  O filtro &ldquo;Somente Pendentes&rdquo; ocultou os itens já replicados desta página. Você pode avançar para a próxima página ou clicar em &ldquo;Coletar TODAS as pendentes&rdquo; no topo.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {page < totalPages && (
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-dark"
                    >
                      <span>Ir para Página {page + 1}</span>
                      <ChevronRight size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Mostrar todas desta página
                  </button>
                </div>
              </>
            ) : statusFilter === 'synced' && pageSummary.pending > 0 ? (
              <>
                <Clock size={30} className="mx-auto text-amber-500" />
                <p className="text-sm font-bold text-slate-700">
                  Nenhuma matéria da página {page} foi replicada ainda ({pageSummary.pending}{' '}
                  pendente(s)).
                </p>
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Mostrar todas desta página
                </button>
              </>
            ) : (
              <p className="text-slate-500 text-sm">
                Nenhuma matéria encontrada com os filtros selecionados.
              </p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {posts.map((post) => {
              const checked = Boolean(selectedMap[post.id])
              const isSynced =
                post.syncState === 'SYNCED_PORTAL' || post.syncState === 'EXISTS_TARGET'
              const wpEditUrl = buildWpAdminEditUrl(targetUrl, post.targetPostId)
              return (
                <div
                  key={post.id}
                  className={`p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 transition-colors ${
                    checked ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                  }`}
                >
                  {/* Checkbox + Thumbnail */}
                  <div className="flex items-start sm:items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleSelect(post)}
                      className="mt-1 sm:mt-0 text-slate-400 hover:text-primary"
                      aria-label="Selecionar matéria"
                    >
                      {checked ? (
                        <CheckSquare size={20} className="text-primary" />
                      ) : (
                        <Square size={20} />
                      )}
                    </button>

                    <div className="w-24 h-16 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center">
                      {post.featuredImageUrl ? (
                        <img
                          src={post.featuredImageUrl}
                          alt=""
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon size={20} className="text-slate-300" />
                      )}
                    </div>
                  </div>

                  {/* Main Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      {post.syncState === 'SYNCED_PORTAL' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">
                          <CheckCircle2 size={11} /> Replicado (
                          {getWpStatusLabel(post.targetStatus)})
                        </span>
                      ) : post.syncState === 'EXISTS_TARGET' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-teal-100 text-teal-800">
                          <CheckCircle2 size={11} /> Já no Destino (
                          {getWpStatusLabel(post.targetStatus)})
                        </span>
                      ) : post.syncState === 'FAILED' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-100 text-rose-800">
                          <AlertCircle size={11} /> Erro anterior
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                          <Clock size={11} /> Pendente
                        </span>
                      )}

                      {post.categoryNames.slice(0, 3).map((cat, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>

                    <h3 className="font-source-serif font-bold text-sm sm:text-base text-editorial-black leading-snug">
                      {post.title}
                    </h3>

                    {post.syncState === 'FAILED' && post.errorMessage && (
                      <p className="text-[11px] text-rose-600 mt-0.5">{post.errorMessage}</p>
                    )}

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>ID #{post.id}</span>
                      <span>Publicado: {formatBrDateTime(post.date)}</span>
                      <span>Autor: {post.authorName}</span>
                      <a
                        href={post.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                      >
                        Ver na origem <ExternalLink size={10} />
                      </a>
                      {wpEditUrl && (
                        <a
                          href={wpEditUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline font-bold"
                        >
                          Editar no WP-Admin <FileEdit size={10} />
                        </a>
                      )}
                      {post.targetLink && (
                        <a
                          href={post.targetLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                        >
                          Ver no destino <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex items-center gap-2 shrink-0 sm:flex-col md:flex-row">
                    <Link
                      href={`/editar/${post.id}`}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 transition-colors"
                    >
                      <Edit3 size={13} />
                      <span>Editar & Enviar</span>
                    </Link>

                    <button
                      type="button"
                      disabled={replicatingId === post.id}
                      onClick={() => handleQuickReplicate(post)}
                      className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${
                        isSynced
                          ? 'border border-slate-300 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          : quickSendStatus === 'publish'
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                          : 'bg-primary hover:bg-primary-dark text-white shadow-sm'
                      }`}
                      title={
                        quickSendStatus === 'draft'
                          ? 'Enviar como rascunho no destino (não publica direto)'
                          : 'Publicar imediatamente no destino com a hora atual'
                      }
                    >
                      {replicatingId === post.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )}
                      <span>
                        {isSynced
                          ? 'Reenviar'
                          : quickSendStatus === 'draft'
                          ? 'Enviar Rascunho'
                          : 'Publicar'}
                      </span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft size={14} /> Anterior
            </button>
            <span className="text-xs font-semibold text-slate-600">
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Próxima <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Floating Bulk Selection Bar */}
      {selectedCount > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-3xl bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-primary font-archivo-black text-xs shrink-0">
              {selectedCount}
            </span>
            <div>
              <p className="font-bold">
                {selectedCount} matéria(s) selecionada(s) para replicação
              </p>
              <p className="text-[11px] text-slate-400">
                Você pode continuar navegando nas páginas e acumulando seleções.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={clearSelection}
              className="px-3 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={openSelectedBatchModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider shadow"
            >
              <Layers size={14} />
              <span>Replicar Selecionadas</span>
            </button>
          </div>
        </div>
      )}

      {/* Batch Configuration Modal */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h2 className="font-archivo-black text-base text-editorial-black">
                  Configurar Envio em Lote
                </h2>
                <p className="text-xs text-slate-500">
                  {batchItemsToSubmit.length} matéria(s) serão enfileiradas para o {targetName}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto">
              {batchError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{batchError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Nome do Lote
                </label>
                <input
                  type="text"
                  value={batchName}
                  onChange={(e) => setBatchName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-primary"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Status no Destino
                  </label>
                  <select
                    value={batchStatus}
                    onChange={(e) => setBatchStatus(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    <option value="draft">Salvar como Rascunho (Padrão)</option>
                    <option value="publish">Publicar imediatamente</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Data e Hora da Publicação
                  </label>
                  <select
                    value={batchDateMode}
                    onChange={(e) => setBatchDateMode(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    <option value="now">Hora do envio (Padrão)</option>
                    <option value="original">Manter data original do BRN</option>
                    <option value="custom">Personalizar data/hora inicial</option>
                  </select>
                </div>
              </div>

              {batchStatus === 'publish' && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Atenção:</strong> você selecionou <strong>Publicar imediatamente</strong>. Todas as {batchItemsToSubmit.length} matérias ficarão visíveis no {targetName} assim que o lote rodar. Para revisar antes, prefira <strong>Salvar como Rascunho</strong>.
                  </span>
                </div>
              )}

              {batchDateMode === 'custom' && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block font-bold uppercase text-slate-600">
                    Data e Hora Inicial (Horário de Brasília)
                  </label>
                  <input
                    type="datetime-local"
                    value={batchCustomDate}
                    onChange={(e) => setBatchCustomDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              )}

              {batchDateMode !== 'original' && (
                <div>
                  <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Intervalo entre matérias (opcional, em minutos)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={batchStaggerMin}
                    onChange={(e) => setBatchStaggerMin(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Use <strong>0</strong> para todas na hora do envio, ou ex. <strong>5</strong> para espaçar a cada 5 minutos.
                  </p>
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchRehostInline}
                  onChange={(e) => setBatchRehostInline(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary"
                />
                <div>
                  <span className="font-bold text-slate-800 block">
                    Re-hospedar imagens do corpo da matéria no {targetName}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    A imagem destacada sempre é enviada ao destino. Desmarcar esta opção acelera lotes muito grandes (500+ posts).
                  </span>
                </div>
              </label>

              <p className="text-[11px] text-slate-500 bg-blue-50/70 border border-blue-100 rounded-lg p-2.5">
                Proteção anti-duplicidade ativa: matérias que já existirem no {targetName} serão ignoradas automaticamente durante o processamento.
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingBatch}
                onClick={handleConfirmBatch}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-bold uppercase tracking-wider shadow disabled:opacity-50"
              >
                {submittingBatch ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Iniciando fila...</span>
                  </>
                ) : (
                  <>
                    <Layers size={14} />
                    <span>Iniciar Replicação em Lote</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
