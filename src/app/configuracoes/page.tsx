'use client'

import { useState, useEffect } from 'react'
import {
  Settings,
  Save,
  PlugZap,
  CheckCircle2,
  AlertCircle,
  Loader2,
  HelpCircle,
  FolderTree,
  Lock,
  ShieldCheck,
  Eye,
  EyeOff,
  Compass,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'
import { dispatchStartOnboardingTour } from '@/components/OnboardingTour'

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

export default function ConfiguracoesPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)
  const [testResult, setTestResult] = useState<any>(null)
  const [showHelp, setShowHelp] = useState(false)

  // WP Config Fields
  const [sourceUrl, setSourceUrl] = useState('https://www.brasilrealnews.com.br')
  const [sourceName, setSourceName] = useState('Brasil Real News (BRN)')
  const [sourceDefaultAuthorId, setSourceDefaultAuthorId] = useState<string>('959')
  const [targetUrl, setTargetUrl] = useState('https://www.rabihnews.com.br')
  const [targetName, setTargetName] = useState('Rabih News (RN)')
  const [targetUsername, setTargetUsername] = useState('')
  const [targetAppPassword, setTargetAppPassword] = useState('')
  const [hasTargetAppPassword, setHasTargetAppPassword] = useState(false)
  const [fallbackCategoryId, setFallbackCategoryId] = useState<number>(1)
  const [alwaysIncludeFallback, setAlwaysIncludeFallback] = useState(true)
  const [syncTags, setSyncTags] = useState(true)
  const [categoryMapping, setCategoryMapping] = useState<Record<string, number>>({})

  // Metadata lists
  const [sourceUsers, setSourceUsers] = useState<WpUser[]>([])
  const [sourceCategories, setSourceCategories] = useState<WpCategory[]>([])
  const [targetCategories, setTargetCategories] = useState<WpCategory[]>([])

  // Account Password Change
  const [profileName, setProfileName] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showAppPass, setShowAppPass] = useState(false)
  const [showCurrentPass, setShowCurrentPass] = useState(false)
  const [showNewPass, setShowNewPass] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [resettingTour, setResettingTour] = useState(false)

  const reloadMetadata = () => {
    fetch(apiUrl('/api/wp/metadata'), { cache: 'no-store' })
      .then((r) => r.json())
      .then((metaData) => {
        if (Array.isArray(metaData.sourceUsers)) setSourceUsers(metaData.sourceUsers)
        if (Array.isArray(metaData.sourceCategories)) setSourceCategories(metaData.sourceCategories)
        if (Array.isArray(metaData.targetCategories)) setTargetCategories(metaData.targetCategories)
      })
      .catch(() => {})
  }

  useEffect(() => {
    Promise.all([
      fetch(apiUrl('/api/settings'), { cache: 'no-store' }).then((r) => r.json()),
      fetch(apiUrl('/api/wp/metadata'), { cache: 'no-store' }).then((r) => r.json()),
      fetch(apiUrl('/api/auth/me'), { cache: 'no-store' }).then((r) => r.json()),
    ])
      .then(([cfgData, metaData, meData]) => {
        if (cfgData.config) {
          const c = cfgData.config
          setSourceUrl(c.sourceUrl || '')
          setSourceName(c.sourceName || '')
          setSourceDefaultAuthorId(c.sourceDefaultAuthorId ? String(c.sourceDefaultAuthorId) : '')
          setTargetUrl(c.targetUrl || '')
          setTargetName(c.targetName || '')
          setTargetUsername(c.targetUsername || '')
          setHasTargetAppPassword(Boolean(c.hasTargetAppPassword))
          setFallbackCategoryId(c.fallbackCategoryId || 1)
          setAlwaysIncludeFallback(Boolean(c.alwaysIncludeFallback))
          setSyncTags(Boolean(c.syncTags))
          setCategoryMapping(c.categoryMapping || {})
        }
        if (Array.isArray(metaData.sourceUsers)) setSourceUsers(metaData.sourceUsers)
        if (Array.isArray(metaData.sourceCategories)) setSourceCategories(metaData.sourceCategories)
        if (Array.isArray(metaData.targetCategories)) setTargetCategories(metaData.targetCategories)
        if (meData.user?.name) setProfileName(meData.user.name)
      })
      .finally(() => setLoading(false))
  }, [])

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl('/api/settings'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceUrl,
          sourceName,
          sourceDefaultAuthorId: sourceDefaultAuthorId ? Number(sourceDefaultAuthorId) : null,
          targetUrl,
          targetName,
          targetUsername,
          ...(targetAppPassword.trim() ? { targetAppPassword: targetAppPassword.trim() } : {}),
          fallbackCategoryId,
          alwaysIncludeFallback,
          syncTags,
          categoryMapping,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar configurações.')
      setHasTargetAppPassword(Boolean(data.config?.hasTargetAppPassword))
      setTargetAppPassword('')
      setFeedback({ type: 'success', msg: 'Configurações salvas com sucesso!' })
      reloadMetadata()
      window.dispatchEvent(new Event('wpsync-config-updated'))
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err?.message || 'Erro ao salvar.' })
    } finally {
      setSaving(false)
    }
  }

  const handleTestConnection = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch(apiUrl('/api/wp/test-connection'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceUrl,
          targetUrl,
          targetUsername,
          targetAppPassword: targetAppPassword.trim() || undefined,
        }),
      })
      const data = await res.json()
      setTestResult(data)
    } catch {
      setTestResult({
        source: { ok: false, error: 'Erro de rede' },
        target: { ok: false, error: 'Erro de rede' },
      })
    } finally {
      setTesting(false)
    }
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)

    if (newPassword && !currentPassword) {
      setFeedback({ type: 'error', msg: 'Informe a senha atual para definir uma nova senha.' })
      return
    }
    if (newPassword && newPassword.length < 6) {
      setFeedback({ type: 'error', msg: 'A nova senha deve ter no mínimo 6 caracteres.' })
      return
    }

    setSavingProfile(true)
    try {
      const res = await fetch(apiUrl('/api/auth/me'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: profileName,
          ...(newPassword ? { currentPassword, newPassword } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar perfil.')
      setCurrentPassword('')
      setNewPassword('')
      setFeedback({ type: 'success', msg: 'Perfil e senha atualizados com sucesso!' })
      window.dispatchEvent(new Event('wpsync-config-updated'))
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err?.message || 'Erro ao atualizar perfil.' })
    } finally {
      setSavingProfile(false)
    }
  }

  const handleResetTour = async () => {
    setResettingTour(true)
    setFeedback(null)
    try {
      const res = await fetch(apiUrl('/api/auth/me'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onboardingDismissed: false }),
      })
      if (!res.ok) throw new Error('Erro ao reativar tutorial.')
      try {
        sessionStorage.removeItem('wpsync_tour_skipped_session')
      } catch {}
      setFeedback({
        type: 'success',
        msg: 'Tour de primeiro acesso reativado! Ele voltará a aparecer ao entrar, ou clique em "Abrir agora".',
      })
      window.dispatchEvent(new Event('wpsync-config-updated'))
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err?.message || 'Erro ao reativar tutorial.' })
    } finally {
      setResettingTour(false)
    }
  }

  const targetBySlug = new Map(targetCategories.map((c) => [c.slug.toLowerCase(), c]))

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
        <Loader2 size={24} className="animate-spin text-primary" />
        <span>Carregando configurações...</span>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      <div>
        <h1 className="font-archivo-black text-2xl text-editorial-black flex items-center gap-2">
          <Settings size={22} className="text-primary" />
          <span>Configurações & Conexões</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Conecte o WordPress de origem e destino e ajuste o mapeamento de categorias.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Main WP Connections Form */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Origin WordPress */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <h2 className="font-archivo-black text-xs uppercase tracking-wider text-primary border-b border-slate-100 pb-2">
              1. WordPress de Origem (Leitura)
            </h2>

            <div className="text-xs space-y-3">
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">
                  Nome de Exibição
                </label>
                <input
                  type="text"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">
                  URL do WordPress Origem
                </label>
                <input
                  type="url"
                  required
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://www.brasilrealnews.com.br"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">
                  Autor Padrão na Varredura / Auto-Sync
                </label>
                <select
                  value={sourceDefaultAuthorId}
                  onChange={(e) => setSourceDefaultAuthorId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Todos os autores</option>
                  {sourceUsers.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.name} (ID {u.id} · {u.slug})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Leitura feita via REST API pública — não exige login de admin na origem.
                </p>
              </div>
            </div>
          </div>

          {/* Target WordPress */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="font-archivo-black text-xs uppercase tracking-wider text-emerald-700">
                2. WordPress de Destino (Publicação)
              </h2>
              <button
                type="button"
                onClick={() => setShowHelp((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
              >
                <HelpCircle size={13} />
                <span>Como gerar a Senha de Aplicativo?</span>
              </button>
            </div>

            {showHelp && (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-blue-950 space-y-1.5">
                <p className="font-bold">Passo a passo no WordPress Destino (30 segundos):</p>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>
                    Acesse o painel <strong>/wp-admin</strong> do destino com seu login normal.
                  </li>
                  <li>
                    No menu lateral esquerdo, vá em <strong>Usuários → Perfil</strong>.
                  </li>
                  <li>
                    Role até o final da página na seção <strong>Senhas de aplicativo (Application Passwords)</strong>.
                  </li>
                  <li>
                    Digite um nome (ex.: <code>Sync Editorial</code>) e clique em <strong>Adicionar nova senha de aplicativo</strong>.
                  </li>
                  <li>
                    Copie a senha gerada (formato <code>xxxx xxxx xxxx xxxx xxxx xxxx</code>) e cole no campo abaixo!
                  </li>
                </ol>
              </div>
            )}

            <div className="text-xs space-y-3">
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">
                  Nome de Exibição
                </label>
                <input
                  type="text"
                  value={targetName}
                  onChange={(e) => setTargetName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">
                  URL do WordPress Destino
                </label>
                <input
                  type="url"
                  required
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://www.rabihnews.com.br"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">
                  Usuário ou E-mail no WordPress Destino
                </label>
                <input
                  type="text"
                  value={targetUsername}
                  onChange={(e) => setTargetUsername(e.target.value)}
                  placeholder="ex: kenner.wilk@gmail.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold uppercase text-slate-600">
                    Senha de Aplicativo (Application Password)
                  </label>
                  {hasTargetAppPassword && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      <ShieldCheck size={11} /> Salva no banco
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showAppPass ? 'text' : 'password'}
                    value={targetAppPassword}
                    onChange={(e) => setTargetAppPassword(e.target.value)}
                    placeholder={
                      hasTargetAppPassword
                        ? '•••••••• (deixe em branco para manter a atual)'
                        : 'Cole a Application Password gerada no WP-Admin'
                    }
                    className="w-full rounded-lg border border-slate-300 pl-3 pr-9 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAppPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    aria-label={showAppPass ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showAppPass ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Test Connection Bar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              Teste a comunicação e as permissões de publicação e upload de mídia antes de replicar.
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={testing}
                onClick={handleTestConnection}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800"
              >
                {testing ? <Loader2 size={14} className="animate-spin" /> : <PlugZap size={14} />}
                <span>Testar Conexões</span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-bold uppercase tracking-wider shadow"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>Salvar Tudo</span>
              </button>
            </div>
          </div>

          {testResult && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
              <div
                className={`p-3 rounded-lg border ${
                  testResult.source?.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <p className="font-bold">
                  Origem: {testResult.source?.ok ? 'Conectada com sucesso' : 'Falha na conexão'}
                </p>
                <p className="text-[11px] mt-0.5">
                  {testResult.source?.ok
                    ? `${testResult.source.name} — REST API wp/v2 ativa`
                    : testResult.source?.error}
                </p>
              </div>

              <div
                className={`p-3 rounded-lg border ${
                  testResult.target?.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <p className="font-bold">
                  Destino:{' '}
                  {testResult.target?.ok ? 'Autenticado e pronto para publicar!' : 'Falha na autenticação'}
                </p>
                <p className="text-[11px] mt-0.5">
                  {testResult.target?.ok
                    ? `Usuário: ${testResult.target.user?.name} (${(testResult.target.user?.roles || []).join(', ')}) · Publicar: ${testResult.target.user?.canPublish ? 'Sim' : 'Não'} · Mídia: ${testResult.target.user?.canUpload ? 'Sim' : 'Não'}`
                    : testResult.target?.error}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Category Mapping */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-archivo-black text-xs uppercase tracking-wider text-editorial-black flex items-center gap-1.5">
                <FolderTree size={15} className="text-primary" />
                <span>Mapeamento de Categorias ({sourceName} → {targetName})</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Categorias com o mesmo slug já casam automaticamente. Personalize abaixo as categorias extras da origem.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pb-3 border-b border-slate-100">
            <div>
              <label className="block font-bold uppercase text-slate-600 mb-1">
                Categoria Fallback no Destino
              </label>
              <select
                value={fallbackCategoryId}
                onChange={(e) => setFallbackCategoryId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                {targetCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (ID {c.id})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-5">
              <input
                type="checkbox"
                checked={alwaysIncludeFallback}
                onChange={(e) => setAlwaysIncludeFallback(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-primary"
              />
              <span className="font-semibold text-slate-700">
                Sempre incluir categoria geral (Todas Noticias)
              </span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer pt-5">
              <input
                type="checkbox"
                checked={syncTags}
                onChange={(e) => setSyncTags(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-primary"
              />
              <span className="font-semibold text-slate-700">Sincronizar tags das matérias</span>
            </label>
          </div>

          {sourceCategories.length > 0 && targetCategories.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto pr-1">
              {sourceCategories.map((sc) => {
                const autoMatch = targetBySlug.get(sc.slug.toLowerCase())
                const explicit = categoryMapping[String(sc.id)]
                return (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 truncate">{sc.name}</p>
                      <p className="text-[10px] text-slate-500">
                        slug: {sc.slug} ({sc.count})
                      </p>
                    </div>
                    <select
                      value={explicit ? String(explicit) : ''}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        setCategoryMapping((prev) => {
                          const next = { ...prev }
                          if (!val) delete next[String(sc.id)]
                          else next[String(sc.id)] = val
                          return next
                        })
                      }}
                      className="w-44 rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] shrink-0"
                    >
                      <option value="">
                        {autoMatch
                          ? `Auto → ${autoMatch.name}`
                          : `Fallback (ID ${fallbackCategoryId})`}
                      </option>
                      {targetCategories.map((tc) => (
                        <option key={tc.id} value={String(tc.id)}>
                          {tc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </form>

      {/* Portal Account Security */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4"
      >
        <h2 className="font-archivo-black text-xs uppercase tracking-wider text-editorial-black border-b border-slate-100 pb-2 flex items-center gap-1.5">
          <Lock size={14} className="text-slate-600" />
          <span>Acesso ao Portal (Minha Conta)</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">Nome</label>
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">
              Senha atual (para trocar)
            </label>
            <div className="relative">
              <input
                type={showCurrentPass ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 pl-3 pr-9 py-2"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                aria-label={showCurrentPass ? 'Ocultar senha atual' : 'Mostrar senha atual'}
              >
                {showCurrentPass ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">Nova senha</label>
            <div className="relative">
              <input
                type={showNewPass ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-lg border border-slate-300 pl-3 pr-9 py-2"
              />
              <button
                type="button"
                onClick={() => setShowNewPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                aria-label={showNewPass ? 'Ocultar nova senha' : 'Mostrar nova senha'}
              >
                {showNewPass ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => dispatchStartOnboardingTour()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-primary text-xs font-bold"
            >
              <Compass size={13} />
              <span>Abrir Tutorial Agora</span>
            </button>
            <button
              type="button"
              disabled={resettingTour}
              onClick={handleResetTour}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-50"
            >
              <span>Reativar no próximo acesso</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
          >
            {savingProfile ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            <span>Atualizar Conta</span>
          </button>
        </div>
      </form>
    </div>
  )
}
