'use client'

import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useState, useEffect } from 'react'
import { apiUrl } from '@/lib/base-path'
import OnboardingTour, { dispatchStartOnboardingTour } from '@/components/OnboardingTour'
import {
  LayoutDashboard,
  Radar,
  Layers,
  Zap,
  Settings,
  LogOut,
  ExternalLink,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  UserCircle,
  RefreshCw,
  HelpCircle,
} from 'lucide-react'

const NAV_ITEMS = [
  { label: 'Visão Geral', href: '/', icon: LayoutDashboard },
  { label: 'Varredura & Envio', href: '/varredura', icon: Radar },
  { label: 'Lotes & Fila', href: '/lotes', icon: Layers },
  { label: 'Auto-Sync & Logs', href: '/automacao', icon: Zap },
  { label: 'Configurações', href: '/configuracoes', icon: Settings },
]

interface CurrentUser {
  id: string
  email: string
  name: string
  role: string
  onboardingDismissed?: boolean
}

interface NavConfig {
  portalName: string
  sourceUrl: string
  sourceName: string
  targetUrl: string
  targetName: string
  autoSyncEnabled: boolean
  hasCredentials: boolean
}

export default function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [navConfig, setNavConfig] = useState<NavConfig | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(true)

  const isLoginPage = pathname === '/login'

  useEffect(() => {
    try {
      const saved = localStorage.getItem('wpsync_sidebar_collapsed')
      if (saved !== null) setCollapsed(saved === 'true')
    } catch {}
  }, [])

  useEffect(() => {
    if (isLoginPage) {
      setCheckingAuth(false)
      return
    }

    let active = true
    const loadSession = async () => {
      try {
        const res = await fetch(apiUrl('/api/auth/me'), { cache: 'no-store' })
        if (res.status === 401) {
          if (active) {
            setCheckingAuth(false)
            router.replace('/login')
          }
          return
        }
        if (res.ok) {
          const data = await res.json()
          if (active) setUser(data.user)
        }
        const cfgRes = await fetch(apiUrl('/api/settings'), { cache: 'no-store' })
        if (cfgRes.ok) {
          const cfgData = await cfgRes.json()
          if (active && cfgData.config) {
            setNavConfig({
              portalName: cfgData.config.portalName,
              sourceUrl: cfgData.config.sourceUrl,
              sourceName: cfgData.config.sourceName,
              targetUrl: cfgData.config.targetUrl,
              targetName: cfgData.config.targetName,
              autoSyncEnabled: cfgData.config.autoSyncEnabled,
              hasCredentials: cfgData.config.hasCredentials,
            })
          }
        }
      } catch {
        // Ignore transient errors
      } finally {
        if (active) setCheckingAuth(false)
      }
    }

    loadSession()
    const onConfigUpdated = () => loadSession()
    const onTourDismissed = () => {
      setUser((prev) => (prev ? { ...prev, onboardingDismissed: true } : prev))
    }
    window.addEventListener('wpsync-config-updated', onConfigUpdated)
    window.addEventListener('wpsync-tour-dismissed', onTourDismissed)
    return () => {
      active = false
      window.removeEventListener('wpsync-config-updated', onConfigUpdated)
      window.removeEventListener('wpsync-tour-dismissed', onTourDismissed)
    }
  }, [isLoginPage, router])

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('wpsync_sidebar_collapsed', String(next))
      } catch {}
      return next
    })
  }

  const handleLogout = async () => {
    try {
      await fetch(apiUrl('/api/auth/logout'), { method: 'POST' })
    } finally {
      router.replace('/login')
      router.refresh()
    }
  }

  if (isLoginPage) {
    return <>{children}</>
  }

  if (checkingAuth || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-500 text-sm gap-2">
        <RefreshCw size={16} className="animate-spin text-primary" />
        <span>Verificando sessão...</span>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col md:flex-row overflow-x-hidden">
      {/* Mobile Header */}
      <header className="md:hidden h-14 bg-slate-900 text-white px-4 flex items-center justify-between sticky top-0 z-40 shadow-sm shrink-0">
        <Link href="/" className="flex items-center gap-2">
          <span className="font-archivo-black text-base text-white">SYNC</span>
          <span className="font-archivo-black text-base text-blue-400">EDITORIAL</span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-tour="tour-reopen-mobile"
            onClick={() => dispatchStartOnboardingTour()}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300"
            title="Ver tutorial passo a passo"
            aria-label="Ver tutorial"
          >
            <HelpCircle size={17} />
          </button>
          {navConfig && (
            <Link
              href="/automacao"
              className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                navConfig.autoSyncEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  navConfig.autoSyncEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                }`}
              />
              Auto
            </Link>
          )}
          <button
            type="button"
            data-tour="mobile-menu-btn"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
            className="p-2 -mr-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-slate-900 text-slate-300 flex flex-col justify-between transition-all duration-300 md:static md:z-auto shrink-0 ${
          collapsed ? 'md:w-16' : 'md:w-64'
        } ${
          mobileOpen
            ? 'translate-x-0 w-72 max-w-[85vw] shadow-2xl'
            : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="overflow-y-auto">
          {/* Brand */}
          <div
            className={`p-4 border-b border-slate-800 flex items-center ${
              collapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5"
              title="Sync Editorial — Painel"
            >
              <div className="w-8 h-8 rounded-lg bg-primary text-white flex items-center justify-center font-archivo-black text-xs shrink-0 shadow-sm">
                WP
              </div>
              {!collapsed && (
                <div className="overflow-hidden">
                  <div className="flex items-baseline leading-none">
                    <span className="font-archivo-black text-sm text-white">SYNC</span>
                    <span className="font-archivo-black text-sm text-blue-400 ml-1">EDITORIAL</span>
                  </div>
                  <span className="text-[10px] text-slate-400 truncate block mt-0.5">
                    Replicador WordPress
                  </span>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Fechar menu"
            >
              <X size={18} />
            </button>
          </div>

          {/* Nav Links */}
          <nav data-tour="sidebar-nav" className="p-2 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center rounded-lg text-xs font-archivo font-semibold transition-colors ${
                    collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                  } ${
                    isActive
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon size={18} className="shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              )
            })}
          </nav>

          {/* Connected Sites Quick Links */}
          {!collapsed && navConfig && (
            <div className="mx-3 mt-4 p-3 rounded-xl bg-slate-800/70 border border-slate-700/60 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Fluxo Configurado
              </p>
              <a
                href={navConfig.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between text-[11px] text-slate-200 hover:text-blue-300 transition-colors"
              >
                <span className="truncate">Origem: {navConfig.sourceName}</span>
                <ExternalLink size={11} className="shrink-0 ml-1" />
              </a>
              <a
                href={navConfig.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between text-[11px] text-slate-200 hover:text-emerald-300 transition-colors"
              >
                <span className="truncate">Destino: {navConfig.targetName}</span>
                <ExternalLink size={11} className="shrink-0 ml-1" />
              </a>
            </div>
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="p-2 border-t border-slate-800 space-y-1">
          {user && (
            <Link
              href="/configuracoes"
              onClick={() => setMobileOpen(false)}
              title={collapsed ? `${user.name} (${user.email})` : undefined}
              className={`flex items-center rounded-lg text-xs text-slate-200 hover:bg-slate-800 hover:text-white transition-colors mb-1 ${
                collapsed ? 'justify-center p-2' : 'gap-2.5 px-3 py-2'
              }`}
            >
              <UserCircle size={18} className="text-blue-400 shrink-0" />
              {!collapsed && (
                <div className="min-w-0">
                  <p className="font-semibold truncate">{user.name}</p>
                  <p className="text-[10px] text-slate-400 truncate">{user.email}</p>
                </div>
              )}
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false)
              dispatchStartOnboardingTour()
            }}
            title={collapsed ? 'Ver Tutorial (Passo a Passo)' : undefined}
            className={`w-full flex items-center rounded text-xs text-blue-300 hover:bg-slate-800 hover:text-white transition-colors ${
              collapsed ? 'justify-center p-2' : 'gap-2.5 px-3 py-2 text-left'
            }`}
          >
            <HelpCircle size={16} className="shrink-0" />
            {!collapsed && <span>Ver Tutorial</span>}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Encerrar Sessão' : undefined}
            className={`w-full flex items-center rounded text-xs text-rose-400 hover:bg-rose-950/30 hover:text-rose-300 transition-colors ${
              collapsed ? 'justify-center p-2' : 'gap-2.5 px-3 py-2 text-left'
            }`}
          >
            <LogOut size={16} className="shrink-0" />
            {!collapsed && <span>Encerrar Sessão</span>}
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            className={`hidden md:flex w-full items-center rounded text-xs text-slate-400 hover:bg-slate-800 hover:text-white transition-colors border-t border-slate-800/80 pt-2 ${
              collapsed ? 'justify-center p-2' : 'gap-2 px-3 py-2 text-left'
            }`}
          >
            {collapsed ? (
              <ChevronRight size={16} className="shrink-0 text-slate-300" />
            ) : (
              <>
                <ChevronLeft size={16} className="shrink-0 text-slate-300" />
                <span className="text-[11px] font-medium">Recolher menu</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto overflow-x-hidden">
        {/* Desktop Topbar */}
        <div className="hidden md:flex items-center justify-between bg-white border-b border-slate-200 px-8 py-3.5 sticky top-0 z-30 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Central de Replicação WordPress
            </span>
            {navConfig && (
              <>
                <span className="text-slate-300">|</span>
                <span className="text-xs text-slate-700 font-bold truncate">
                  {navConfig.sourceName} → {navConfig.targetName}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              data-tour="tour-reopen-btn"
              onClick={() => dispatchStartOnboardingTour()}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border border-blue-200 bg-blue-50 text-primary hover:bg-blue-100 transition-colors"
              title="Rever o tutorial passo a passo do portal"
            >
              <HelpCircle size={14} />
              <span>Tutorial</span>
            </button>

            {navConfig && (
              <Link
                href="/automacao"
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border transition-colors ${
                  navConfig.autoSyncEnabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    navConfig.autoSyncEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`}
                />
                <span>Auto-Sync: {navConfig.autoSyncEnabled ? 'Ativo' : 'Pausado'}</span>
              </Link>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 transition-colors"
            >
              <LogOut size={14} />
              <span>Sair</span>
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-6 md:p-8 flex-1">{children}</div>
      </main>

      <OnboardingTour
        userName={user?.name}
        userEmail={user?.email}
        initialDismissed={Boolean(user?.onboardingDismissed)}
        ready={!checkingAuth && Boolean(user)}
      />
    </div>
  )
}
