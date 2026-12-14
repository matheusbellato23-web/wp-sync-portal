'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  Radar,
  CheckCircle2,
  Clock,
  AlertTriangle,
  AlertCircle,
  Zap,
  Layers,
  ExternalLink,
  RefreshCw,
  ArrowRight,
  Settings,
  FileEdit,
} from 'lucide-react'
import { formatBrDateTime } from '@/lib/date'
import { apiUrl } from '@/lib/base-path'
import {
  buildWpAdminEditUrl,
  formatDateOnlyBr,
  getBatchStatusMeta,
  getSyncModeLabel,
  getWpStatusLabel,
} from '@/lib/wp-urls'

interface DashboardData {
  config: {
    sourceUrl: string
    sourceName: string
    targetUrl: string
    targetName: string
    hasCredentials: boolean
    autoSyncEnabled: boolean
    autoSyncIntervalMinutes: number
    autoSyncDurationPreset?: string
    autoSyncExpiresAt?: string | null
    autoSyncLastRunAt: string | null
    autoSyncLastStatus: string | null
    autoSyncLastMessage: string | null
    rehostInlineImages: boolean
  }
  novRange: { startDate: string; endDate: string }
  stats: {
    novSourceTotal: number
    novTargetTotal: number
    estimatedPending: number
    totalSyncedByPortal: number
    totalFailedByPortal: number
  }
  recentSynced: Array<{
    id: string
    sourcePostId: number
    sourceTitle: string
    targetPostId: number | null
    targetLink: string | null
    targetStatus: string
    status: string
    mode: string
    rehostedImagesCount: number
    updatedAt: string
  }>
  recentBatches: Array<{
    id: string
    name: string
    status: string
    totalItems: number
    processedItems: number
    successItems: number
    skippedItems: number
    failedItems: number
    createdAt: string
  }>
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const loadDashboard = async () => {
    setLoading(true)
    setLoadError('')
    try {
      const res = await fetch(apiUrl('/api/dashboard'), { cache: 'no-store' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || 'Não foi possível carregar os indicadores.')
      }
      setData(json)
    } catch (err: any) {
      setLoadError(err?.message || 'Erro de conexão ao carregar a Visão Geral.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboard()
  }, [])

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-archivo-black text-2xl text-editorial-black">Visão Geral</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Acompanhe a sincronização entre{' '}
            <strong className="text-slate-700">{data?.config.sourceName || 'Origem'}</strong> e{' '}
            <strong className="text-slate-700">{data?.config.targetName || 'Destino'}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Atualizar</span>
          </button>

          <Link
            href="/varredura"
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary-dark text-white text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-lg shadow transition-colors"
          >
            <Radar size={15} />
            <span>Abrir Varredura de Novembro</span>
          </Link>
        </div>
      </div>

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-bold hover:bg-rose-800"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Warning banner if target credentials not set */}
      {data && !data.config.hasCredentials && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950">
              <p className="font-bold text-sm">
                Falta conectar a Senha de Aplicativo do WordPress destino ({data.config.targetName})
              </p>
              <p className="mt-0.5 text-amber-800">
                Você já consegue varrer e visualizar todas as matérias da origem, mas para enviar ao destino precisa informar o usuário e a <strong>Application Password</strong> em Configurações.
              </p>
            </div>
          </div>
          <Link
            href="/configuracoes"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0"
          >
            <Settings size={14} />
            <span>Configurar Agora</span>
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <div data-tour="dashboard-kpis" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Origem (Nov → Ontem)
            </span>
            <Radar size={18} className="text-primary" />
          </div>
          <p className="font-archivo-black text-3xl text-editorial-black mt-2">
            {loading && !data ? '…' : data?.stats.novSourceTotal ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Matérias no BRN ({formatDateOnlyBr(data?.novRange.startDate)} até{' '}
            {formatDateOnlyBr(data?.novRange.endDate)})
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Já no Destino
            </span>
            <CheckCircle2 size={18} className="text-emerald-600" />
          </div>
          <p className="font-archivo-black text-3xl text-emerald-700 mt-2">
            {loading && !data ? '…' : data?.stats.novTargetTotal ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Matérias no {data?.config.targetName || 'destino'} desde novembro
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Pendentes Estimadas
            </span>
            <Clock size={18} className="text-amber-600" />
          </div>
          <p className="font-archivo-black text-3xl text-amber-600 mt-2">
            {loading && !data ? '…' : data?.stats.estimatedPending ?? 0}
          </p>
          <Link
            href="/varredura"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline mt-1"
          >
            <span>Selecionar e replicar agora</span>
            <ArrowRight size={11} />
          </Link>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Auto-Sync
            </span>
            <Zap
              size={18}
              className={data?.config.autoSyncEnabled ? 'text-emerald-600' : 'text-slate-400'}
            />
          </div>
          <div className="flex items-center gap-2 mt-2">
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                data?.config.autoSyncEnabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {data?.config.autoSyncEnabled
                ? `Ativo (${data.config.autoSyncIntervalMinutes} min)`
                : 'Desativado'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 truncate">
              {data?.config.autoSyncEnabled && data?.config.autoSyncExpiresAt
                ? `Até ${formatBrDateTime(data.config.autoSyncExpiresAt)}`
                : data?.config.autoSyncEnabled
                ? 'Sem prazo definido'
                : 'Desligado (manual)'}
            </span>
            <Link
              href="/automacao"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline shrink-0"
            >
              <span>Configurar</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Split: Recent Batches + Recent Synced */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Batches */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-archivo-black text-xs uppercase tracking-wider text-editorial-black flex items-center gap-2">
              <Layers size={15} className="text-primary" />
              <span>Lotes Recentes</span>
            </h2>
            <Link href="/lotes" className="text-xs font-bold text-primary hover:underline">
              Ver todos
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {!data || data.recentBatches.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Nenhum lote iniciado ainda. Use a aba <strong>Varredura & Envio</strong> para replicar várias matérias de uma vez.
              </div>
            ) : (
              data.recentBatches.map((b) => {
                const pct =
                  b.totalItems > 0 ? Math.round((b.processedItems / b.totalItems) * 100) : 0
                const st = getBatchStatusMeta(b.status)
                return (
                  <Link
                    key={b.id}
                    href={`/lotes?id=${b.id}`}
                    className="block px-5 py-3.5 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-800 truncate">{b.name}</p>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                    </div>
                    <div className="mt-2 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-primary h-1.5 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {b.successItems} ok · {b.skippedItems} ignoradas · {b.failedItems} erros
                      </span>
                      <span>
                        {b.processedItems}/{b.totalItems}
                      </span>
                    </div>
                  </Link>
                )
              })
            )}
          </div>
        </div>

        {/* Recent Synced Posts */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-archivo-black text-xs uppercase tracking-wider text-editorial-black flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-600" />
              <span>Últimas Replicações</span>
            </h2>
            <Link href="/automacao" className="text-xs font-bold text-primary hover:underline">
              Histórico completo
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {!data || data.recentSynced.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Nenhuma matéria replicada pelo portal ainda.
              </div>
            ) : (
              data.recentSynced.map((item) => {
                const wpEditUrl = buildWpAdminEditUrl(data.config.targetUrl, item.targetPostId)
                return (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 truncate">{item.sourceTitle}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {formatBrDateTime(item.updatedAt)} · {getWpStatusLabel(item.targetStatus)} ·{' '}
                        {getSyncModeLabel(item.mode)} · {item.rehostedImagesCount} img(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          item.status === 'SYNCED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {item.status === 'SYNCED' ? 'OK' : 'ERRO'}
                      </span>
                      {wpEditUrl && (
                        <a
                          href={wpEditUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded text-primary hover:bg-blue-50"
                          title="Editar no WP-Admin do destino"
                        >
                          <FileEdit size={13} />
                        </a>
                      )}
                      {item.targetLink && (
                        <a
                          href={item.targetLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded text-slate-400 hover:text-primary hover:bg-slate-100"
                          title="Abrir link no destino"
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
