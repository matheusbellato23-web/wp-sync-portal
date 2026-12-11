'use client'

import { useState, useEffect } from 'react'
import {
  Zap,
  Play,
  Save,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  Clock,
  FileText,
  Terminal,
} from 'lucide-react'
import { formatBrDateTime } from '@/lib/date'
import { apiUrl } from '@/lib/base-path'

export default function AutomacaoPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)

  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false)
  const [intervalMinutes, setIntervalMinutes] = useState(15)
  const [lookbackHours, setLookbackHours] = useState(48)
  const [defaultStatus, setDefaultStatus] = useState<'publish' | 'draft'>('publish')
  const [defaultDateMode, setDefaultDateMode] = useState<'now' | 'original'>('now')
  const [rehostInlineImages, setRehostInlineImages] = useState(true)
  const [lastRunAt, setLastRunAt] = useState<string | null>(null)
  const [lastStatus, setLastStatus] = useState<string | null>(null)
  const [lastMessage, setLastMessage] = useState<string | null>(null)
  const [hasCredentials, setHasCredentials] = useState(false)

  const [tab, setTab] = useState<'posts' | 'logs'>('posts')
  const [syncedPosts, setSyncedPosts] = useState<any[]>([])
  const [logs, setLogs] = useState<any[]>([])

  const loadAll = async () => {
    setLoading(true)
    try {
      const [cfgRes, histRes] = await Promise.all([
        fetch(apiUrl('/api/settings'), { cache: 'no-store' }),
        fetch(apiUrl('/api/history?limit=80'), { cache: 'no-store' }),
      ])
      if (cfgRes.ok) {
        const { config } = await cfgRes.json()
        setAutoSyncEnabled(Boolean(config.autoSyncEnabled))
        setIntervalMinutes(config.autoSyncIntervalMinutes || 15)
        setLookbackHours(config.autoSyncLookbackHours || 48)
        setDefaultStatus(config.defaultStatus === 'draft' ? 'draft' : 'publish')
        setDefaultDateMode(config.defaultDateMode === 'original' ? 'original' : 'now')
        setRehostInlineImages(Boolean(config.rehostInlineImages))
        setLastRunAt(config.autoSyncLastRunAt)
        setLastStatus(config.autoSyncLastStatus)
        setLastMessage(config.autoSyncLastMessage)
        setHasCredentials(Boolean(config.hasCredentials))
      }
      if (histRes.ok) {
        const h = await histRes.json()
        setSyncedPosts(h.posts || [])
        setLogs(h.logs || [])
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl('/api/settings'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          autoSyncEnabled,
          autoSyncIntervalMinutes: intervalMinutes,
          autoSyncLookbackHours: lookbackHours,
          defaultStatus,
          defaultDateMode,
          rehostInlineImages,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar.')
      setFeedback({ type: 'success', msg: 'Configurações de Auto-Sync salvas com sucesso!' })
      window.dispatchEvent(new Event('wpsync-config-updated'))
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err?.message || 'Erro ao salvar.' })
    } finally {
      setSaving(false)
    }
  }

  const handleRunNow = async () => {
    setRunning(true)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl('/api/auto-sync/run'), { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao executar.')
      const s = data.summary
      setFeedback({
        type: s.failed > 0 ? 'error' : 'success',
        msg: s.ran
          ? `Verificação concluída: ${s.checked} verificada(s), ${s.replicated} replicada(s), ${s.skipped} já existente(s), ${s.failed} erro(s).`
          : s.reason || 'Não executado.',
      })
      await loadAll()
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err?.message || 'Erro ao executar verificação.' })
    } finally {
      setRunning(false)
    }
  }

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
        <Loader2 size={24} className="animate-spin text-primary" />
        <span>Carregando automação e histórico...</span>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-archivo-black text-2xl text-editorial-black flex items-center gap-2">
            <Zap size={22} className="text-primary" />
            <span>Auto-Sync & Histórico</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Ative o modo automático para replicar novas matérias assim que forem publicadas na origem.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunNow}
          disabled={running || !hasCredentials}
          className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-lg shadow disabled:opacity-40"
        >
          {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
          <span>{running ? 'Verificando agora...' : 'Executar Verificação Agora'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={16} className="shrink-0" />
          ) : (
            <AlertCircle size={16} className="shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Auto-Sync Config Card */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                autoSyncEnabled
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <Zap size={20} />
            </div>
            <div>
              <h2 className="font-archivo-black text-base text-editorial-black">
                Replicação Automática Contínua
              </h2>
              <p className="text-xs text-slate-500">
                Quando ligada, o servidor verifica novas matérias da autora padrão na origem e publica automaticamente no destino sem duplicar.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-3 cursor-pointer shrink-0">
            <span className="text-xs font-bold text-slate-700">
              {autoSyncEnabled ? 'ATIVADO' : 'DESATIVADO'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={autoSyncEnabled}
              onClick={() => setAutoSyncEnabled((v) => !v)}
              className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                autoSyncEnabled ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  autoSyncEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">
              Verificar a cada (minutos)
            </label>
            <select
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value={5}>A cada 5 minutos</option>
              <option value={10}>A cada 10 minutos</option>
              <option value={15}>A cada 15 minutos (Recomendado)</option>
              <option value={30}>A cada 30 minutos</option>
              <option value={60}>A cada 1 hora</option>
            </select>
          </div>

          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">
              Janela de monitoramento
            </label>
            <select
              value={lookbackHours}
              onChange={(e) => setLookbackHours(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value={12}>Últimas 12 horas</option>
              <option value={24}>Últimas 24 horas</option>
              <option value={48}>Últimas 48 horas (Recomendado)</option>
              <option value={168}>Últimos 7 dias</option>
            </select>
          </div>

          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">
              Status padrão no destino
            </label>
            <select
              value={defaultStatus}
              onChange={(e) => setDefaultStatus(e.target.value as any)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="publish">Publicar direto</option>
              <option value="draft">Salvar como Rascunho</option>
            </select>
          </div>

          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">
              Horário padrão na publicação
            </label>
            <select
              value={defaultDateMode}
              onChange={(e) => setDefaultDateMode(e.target.value as any)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="now">Hora do envio (Padrão)</option>
              <option value="original">Data original da origem</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <label className="flex items-center gap-2 text-xs text-slate-700 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={rehostInlineImages}
              onChange={(e) => setRehostInlineImages(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-primary"
            />
            <span>Re-hospedar imagens internas do texto no destino automaticamente</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-bold uppercase tracking-wider shadow disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>Salvar Automação</span>
          </button>
        </div>

        {/* Last Run Info */}
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Clock size={14} className="text-slate-400" />
            <span>
              Última execução:{' '}
              <strong>{lastRunAt ? formatBrDateTime(lastRunAt) : 'Ainda não executada'}</strong>
            </span>
          </div>
          {lastMessage && (
            <span
              className={`font-medium ${
                lastStatus === 'ERROR'
                  ? 'text-rose-600'
                  : lastStatus === 'WARN'
                  ? 'text-amber-700'
                  : 'text-emerald-700'
              }`}
            >
              {lastMessage}
            </span>
          )}
        </div>
      </form>

      {/* History & Logs Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('posts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
              tab === 'posts'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            <FileText size={13} />
            <span>Matérias Replicadas ({syncedPosts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
              tab === 'logs' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Terminal size={13} />
            <span>Logs do Sistema ({logs.length})</span>
          </button>
        </div>

        {tab === 'posts' ? (
          <div className="divide-y divide-slate-100">
            {syncedPosts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Nenhuma matéria replicada registrada ainda.
              </div>
            ) : (
              syncedPosts.map((p) => (
                <div
                  key={p.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 truncate">{p.sourceTitle}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Origem #{p.sourcePostId} → Destino #{p.targetPostId || '—'} ·{' '}
                      {formatBrDateTime(p.updatedAt)} · Modo: <strong>{p.mode}</strong> ·{' '}
                      {p.rehostedImagesCount} foto(s)
                    </p>
                    {p.errorMessage && (
                      <p className="text-[11px] text-amber-700 mt-0.5">{p.errorMessage}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        p.status === 'SYNCED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {p.status}
                    </span>
                    {p.targetLink && (
                      <a
                        href={p.targetLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded text-slate-400 hover:text-primary hover:bg-slate-100"
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 font-mono text-xs">
            {logs.length === 0 ? (
              <div className="p-8 text-center text-slate-400 font-sans">Nenhum log registrado.</div>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="px-4 py-2.5 flex items-start gap-3">
                  <span className="text-[10px] text-slate-400 shrink-0 mt-0.5">
                    {formatBrDateTime(l.createdAt)}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      l.level === 'ERROR'
                        ? 'bg-rose-100 text-rose-700'
                        : l.level === 'WARN'
                        ? 'bg-amber-100 text-amber-800'
                        : l.level === 'SUCCESS'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {l.type}
                  </span>
                  <span className="text-slate-700 break-words">{l.message}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
