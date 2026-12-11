'use client'

import { useState, useEffect, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  Layers,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  SkipForward,
  ExternalLink,
  StopCircle,
  RotateCcw,
  Loader2,
  Radar,
} from 'lucide-react'
import { formatBrDateTime } from '@/lib/date'
import { apiUrl } from '@/lib/base-path'

interface BatchSummary {
  id: string
  name: string
  status: string
  totalItems: number
  processedItems: number
  successItems: number
  skippedItems: number
  failedItems: number
  targetStatus: string
  dateMode: string
  rehostInlineImages: boolean
  createdAt: string
  finishedAt: string | null
}

interface BatchItem {
  id: string
  sourcePostId: number
  sourceTitle: string
  sourceDate: string
  status: string
  targetPostId: number | null
  targetLink: string | null
  scheduledDate: string | null
  errorMessage: string | null
  processedAt: string | null
}

interface BatchDetail extends BatchSummary {
  items: BatchItem[]
}

function LotesContent() {
  const searchParams = useSearchParams()
  const initialId = searchParams.get('id')

  const [batches, setBatches] = useState<BatchSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(initialId)
  const [detail, setDetail] = useState<BatchDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)

  const loadBatches = useCallback(async () => {
    const res = await fetch(apiUrl('/api/replicate/batch'), { cache: 'no-store' })
    if (res.ok) {
      const data = await res.json()
      const list: BatchSummary[] = data.batches || []
      setBatches(list)
      if (!selectedId && list.length > 0) {
        setSelectedId(list[0].id)
      }
    }
    setLoading(false)
  }, [selectedId])

  const loadDetail = useCallback(async (id: string) => {
    const res = await fetch(apiUrl(`/api/replicate/batch/${id}`), { cache: 'no-store' })
    if (res.ok) {
      const data = await res.json()
      setDetail(data.batch || null)
    }
  }, [])

  useEffect(() => {
    loadBatches()
  }, [loadBatches])

  useEffect(() => {
    if (selectedId) loadDetail(selectedId)
  }, [selectedId, loadDetail])

  // Auto-poll every 2.5s while any batch or selected batch is RUNNING / QUEUED
  useEffect(() => {
    const isRunning =
      detail?.status === 'RUNNING' ||
      detail?.status === 'QUEUED' ||
      batches.some((b) => b.status === 'RUNNING' || b.status === 'QUEUED')

    if (!isRunning) return
    const timer = setInterval(() => {
      loadBatches()
      if (selectedId) loadDetail(selectedId)
    }, 2500)
    return () => clearInterval(timer)
  }, [detail?.status, batches, selectedId, loadBatches, loadDetail])

  const handleCancel = async (id: string) => {
    if (!confirm('Deseja cancelar o processamento restante deste lote?')) return
    setActionLoading(true)
    try {
      await fetch(apiUrl(`/api/replicate/batch/${id}`), { method: 'DELETE' })
      await Promise.all([loadBatches(), loadDetail(id)])
    } finally {
      setActionLoading(false)
    }
  }

  const handleRetryFailed = async (id: string) => {
    setActionLoading(true)
    try {
      const res = await fetch(apiUrl(`/api/replicate/batch/${id}`), { method: 'POST' })
      if (res.ok) {
        await Promise.all([loadBatches(), loadDetail(id)])
      }
    } finally {
      setActionLoading(false)
    }
  }

  const pct =
    detail && detail.totalItems > 0
      ? Math.round((detail.processedItems / detail.totalItems) * 100)
      : 0

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-archivo-black text-2xl text-editorial-black flex items-center gap-2">
            <Layers size={22} className="text-primary" />
            <span>Lotes & Fila em Tempo Real</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Acompanhe envios em massa rodando em segundo plano sem travar o navegador.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadBatches()
              if (selectedId) loadDetail(selectedId)
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={14} />
            <span>Atualizar</span>
          </button>
          <Link
            href="/varredura"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-bold uppercase tracking-wider shadow"
          >
            <Radar size={14} />
            <span>Novo Lote</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
          <Loader2 size={24} className="animate-spin text-primary" />
          <span>Carregando lotes...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
          <Layers size={32} className="mx-auto text-slate-300" />
          <p className="text-sm font-bold text-slate-700">Nenhum lote criado ainda</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Vá em <strong>Varredura & Envio</strong>, selecione matérias (ou clique em &ldquo;Coletar TODAS as pendentes do período&rdquo;) para iniciar seu primeiro lote.
          </p>
          <Link
            href="/varredura"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-white text-xs font-bold uppercase"
          >
            Ir para Varredura
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Batch List */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h2 className="font-archivo-black text-xs uppercase tracking-wider text-slate-700">
                Histórico de Lotes ({batches.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 max-h-[650px] overflow-y-auto">
              {batches.map((b) => {
                const active = selectedId === b.id
                const bPct =
                  b.totalItems > 0 ? Math.round((b.processedItems / b.totalItems) * 100) : 0
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedId(b.id)}
                    className={`w-full text-left p-3.5 transition-colors ${
                      active ? 'bg-blue-50/90 border-l-4 border-primary' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800 truncate">{b.name}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                          b.status === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : b.status === 'RUNNING' || b.status === 'QUEUED'
                            ? 'bg-blue-100 text-blue-700'
                            : b.status === 'CANCELLED'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                    <div className="mt-2 w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-primary h-1.5 rounded-full transition-all"
                        style={{ width: `${bPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {b.processedItems}/{b.totalItems} ({bPct}%)
                      </span>
                      <span>{formatBrDateTime(b.createdAt)}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Batch Details */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            {!detail ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Selecione um lote à esquerda para ver o progresso detalhado.
              </div>
            ) : (
              <div>
                <div className="p-5 border-b border-slate-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-archivo-black text-lg text-editorial-black">
                        {detail.name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Criado em {formatBrDateTime(detail.createdAt)} · Status destino:{' '}
                        <strong>{detail.targetStatus}</strong> · Imagens inline:{' '}
                        <strong>{detail.rehostInlineImages ? 'Re-hospedar' : 'Apenas capa'}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {(detail.status === 'RUNNING' || detail.status === 'QUEUED') && (
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleCancel(detail.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100"
                        >
                          <StopCircle size={14} />
                          <span>Cancelar</span>
                        </button>
                      )}
                      {detail.failedItems > 0 &&
                        detail.status !== 'RUNNING' &&
                        detail.status !== 'QUEUED' && (
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleRetryFailed(detail.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
                          >
                            <RotateCcw size={14} />
                            <span>Reenviar {detail.failedItems} erro(s)</span>
                          </button>
                        )}
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                      <span className="text-slate-700">
                        Progresso: {detail.processedItems} de {detail.totalItems}
                      </span>
                      <span className="text-primary">{pct}%</span>
                    </div>
                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-3 bg-primary rounded-full transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Counters */}
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                      <p className="text-lg font-archivo-black text-emerald-700">
                        {detail.successItems}
                      </p>
                      <p className="text-[10px] font-bold uppercase text-emerald-700">Replicadas</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200">
                      <p className="text-lg font-archivo-black text-slate-700">
                        {detail.skippedItems}
                      </p>
                      <p className="text-[10px] font-bold uppercase text-slate-600">
                        Ignoradas (já existiam)
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                      <p className="text-lg font-archivo-black text-rose-700">
                        {detail.failedItems}
                      </p>
                      <p className="text-[10px] font-bold uppercase text-rose-700">Erros</p>
                    </div>
                  </div>
                </div>

                {/* Items List */}
                <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                  {detail.items.map((it) => (
                    <div
                      key={it.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {it.status === 'SUCCESS' ? (
                          <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                        ) : it.status === 'PROCESSING' ? (
                          <Loader2 size={15} className="text-primary animate-spin shrink-0 mt-0.5" />
                        ) : it.status === 'SKIPPED' ? (
                          <SkipForward size={15} className="text-slate-400 shrink-0 mt-0.5" />
                        ) : it.status === 'FAILED' ? (
                          <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                        ) : (
                          <Clock size={15} className="text-amber-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">
                            #{it.sourcePostId} — {it.sourceTitle || 'Carregando título...'}
                          </p>
                          {it.errorMessage && (
                            <p
                              className={`text-[11px] mt-0.5 ${
                                it.status === 'FAILED' ? 'text-rose-600' : 'text-slate-500'
                              }`}
                            >
                              {it.errorMessage}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {it.targetLink && (
                          <a
                            href={it.targetLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                          >
                            Ver <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function LotesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-slate-500 text-sm">Carregando fila de lotes...</div>
      }
    >
      <LotesContent />
    </Suspense>
  )
}
