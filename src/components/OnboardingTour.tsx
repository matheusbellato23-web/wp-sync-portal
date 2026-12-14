'use client'

import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  X,
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Compass,
} from 'lucide-react'
import { apiUrl } from '@/lib/base-path'

export interface TourStep {
  id: string
  route: string
  selector?: string
  mobileSelector?: string
  badge: string
  attention?: boolean
  title: string
  description: string
  tip?: string
}

interface Rect {
  top: number
  left: number
  width: number
  height: number
}

interface OnboardingTourProps {
  userName?: string | null
  userEmail?: string | null
  initialDismissed?: boolean
  ready: boolean
}

const SESSION_SKIP_KEY = 'wpsync_tour_skipped_session'

export function dispatchStartOnboardingTour() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('wpsync-start-tour'))
  }
}

function isElementVisibleInViewport(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false
  }
  const r = el.getBoundingClientRect()
  if (r.width < 4 || r.height < 4) return false
  // Reject off-canvas elements (e.g. collapsed mobile sidebar translated to -100%)
  if (r.right <= 8 || r.left >= window.innerWidth - 8) return false
  return true
}

export default function OnboardingTour({
  userName,
  userEmail,
  initialDismissed = false,
  ready,
}: OnboardingTourProps) {
  const pathname = usePathname()
  const router = useRouter()

  const firstName = (() => {
    const raw = (userName || '').trim()
    if (!raw || raw.toLowerCase() === 'redação' || raw.toLowerCase() === 'administrador') {
      return 'Shirlei'
    }
    return raw.split(' ')[0]
  })()

  const steps: TourStep[] = [
    {
      id: 'welcome',
      route: '/',
      badge: 'Primeiro Acesso',
      title: `Bem-vinda, ${firstName}!`,
      description:
        'Este é o seu portal para trazer matérias do Brasil Real News (BRN) para o Rabih News de forma rápida, segura e sem retrabalho. Vamos fazer um tour rápido de 1 minuto pelos pontos principais?',
      tip: 'Nada é publicado automaticamente sem a sua escolha — o padrão seguro sempre salva como Rascunho.',
    },
    {
      id: 'dashboard-kpis',
      route: '/',
      selector: '[data-tour="dashboard-kpis"]',
      badge: 'Visão Geral',
      title: 'Resumo em tempo real',
      description:
        'Aqui você acompanha quantas matérias já publicou no BRN no período, quantas já estão no Rabih News, quantas ainda faltam e se o Auto-Sync está ligado ou desligado.',
    },
    {
      id: 'sidebar-nav',
      route: '/',
      selector: '[data-tour="sidebar-nav"]',
      mobileSelector: '[data-tour="mobile-menu-btn"]',
      badge: 'Navegação',
      title: 'Suas 5 áreas do portal',
      description:
        'Use o menu para alternar entre Visão Geral, Varredura & Envio (onde você escolhe as matérias), Lotes & Fila (progresso de envios em massa), Auto-Sync & Logs e Configurações.',
    },
    {
      id: 'scan-filters',
      route: '/varredura',
      selector: '[data-tour="scan-filters"]',
      badge: 'Varredura Inteligente',
      title: 'Filtros prontos — Novembro até ontem',
      description:
        'A varredura já abre filtrada no seu usuário (Redação BRN) e no período de novembro até ontem. O sistema cruza tudo com o Rabih News e marca automaticamente o que já existe para nunca duplicar matérias.',
    },
    {
      id: 'quick-send-mode',
      route: '/varredura',
      selector: '[data-tour="quick-send-mode"]',
      badge: 'Ponto de Atenção',
      attention: true,
      title: 'Você decide: Rascunho ou Publicar',
      description:
        'Por segurança, o portal nunca publica direto sem sua autorização: o padrão é "Salvar como Rascunho". Você pode mudar aqui quando quiser, ou clicar em "Editar & Enviar" em qualquer matéria para alterar texto, HTML, fotos e horário antes de mandar.',
      tip: 'As matérias vão por padrão com a hora atual de Brasília, mas no editor você pode personalizar dia e hora.',
    },
    {
      id: 'collect-all-btn',
      route: '/varredura',
      selector: '[data-tour="collect-all-btn"]',
      badge: 'Envio em Lote',
      title: 'Replicar todas as pendentes de uma vez',
      description:
        'Você pode selecionar matérias uma por uma nas caixinhas ou clicar neste botão para coletar todas as pendentes do período em um único lote. O envio roda em segundo plano sem travar o navegador.',
    },
    {
      id: 'autosync-panel',
      route: '/automacao',
      selector: '[data-tour="autosync-panel"]',
      badge: 'Ponto de Atenção',
      attention: true,
      title: 'Sincronismo Automático e por quanto tempo',
      description:
        'Aqui você escolhe se quer ligar ou desligar o Auto-Sync e define por quanto tempo ele fica ativo (24h, 3 dias, 7 dias, 15 dias, 30 dias, data personalizada ou sem prazo). Quando o prazo termina, ele desliga sozinho.',
      tip: 'Você também escolhe aqui se o Auto-Sync deve enviar as novas matérias como Rascunho ou Publicar direto.',
    },
    {
      id: 'tour-reopen',
      route: '/',
      selector: '[data-tour="tour-reopen-btn"]',
      mobileSelector: '[data-tour="tour-reopen-mobile"]',
      badge: 'Sempre à Mão',
      title: `Tudo pronto, ${firstName}!`,
      description:
        'Sempre que quiser rever este passo a passo, basta clicar no botão "Tutorial" aqui em cima (ou no menu lateral). Bom trabalho!',
    },
  ]

  const [open, setOpen] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [dontShowAgain, setDontShowAgain] = useState(false)
  const [targetRect, setTargetRect] = useState<Rect | null>(null)
  const [viewport, setViewport] = useState({ w: 1280, h: 800 })
  const [cardHeight, setCardHeight] = useState(320)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const autoOpenedRef = useRef(false)

  const currentStep = steps[stepIndex] || steps[0]

  // Open automatically on first access if not dismissed in DB or skipped in current session
  useEffect(() => {
    if (!ready || autoOpenedRef.current) return
    autoOpenedRef.current = true

    let skippedSession = false
    try {
      skippedSession = sessionStorage.getItem(SESSION_SKIP_KEY) === '1'
    } catch {}

    if (!initialDismissed && !skippedSession) {
      const timer = setTimeout(() => {
        setStepIndex(0)
        setOpen(true)
      }, 450)
      return () => clearTimeout(timer)
    }
  }, [ready, initialDismissed])

  // Allow reopening the tour from any button ("Ver Tutorial")
  useEffect(() => {
    const handleReopen = () => {
      setStepIndex(0)
      setDontShowAgain(false)
      setOpen(true)
    }
    window.addEventListener('wpsync-start-tour', handleReopen)
    return () => window.removeEventListener('wpsync-start-tour', handleReopen)
  }, [])

  // Persist "don't show again" permanently in DB + notify PortalShell
  const persistDismiss = useCallback(
    async (permanent: boolean) => {
      try {
        sessionStorage.setItem(SESSION_SKIP_KEY, '1')
        if (permanent && userEmail) {
          localStorage.setItem(`wpsync_tour_dismissed_v1_${userEmail}`, '1')
        }
      } catch {}

      if (permanent) {
        window.dispatchEvent(new Event('wpsync-tour-dismissed'))
        fetch(apiUrl('/api/auth/me'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ onboardingDismissed: true }),
        }).catch(() => {})
      }
    },
    [userEmail]
  )

  const handleClose = useCallback(
    (permanent = false) => {
      setOpen(false)
      setTargetRect(null)
      persistDismiss(permanent || dontShowAgain)
    },
    [dontShowAgain, persistDismiss]
  )

  const handleFinish = useCallback(() => {
    setOpen(false)
    setTargetRect(null)
    persistDismiss(true)
  }, [persistDismiss])

  const handleNext = useCallback(() => {
    if (stepIndex >= steps.length - 1) {
      handleFinish()
    } else {
      setStepIndex((i) => i + 1)
    }
  }, [stepIndex, steps.length, handleFinish])

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1))
  }, [])

  // Keyboard shortcuts (Escape, ArrowRight, ArrowLeft)
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose(false)
      else if (e.key === 'ArrowRight') handleNext()
      else if (e.key === 'ArrowLeft') handlePrev()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, handleClose, handleNext, handlePrev])

  // Track viewport size
  useEffect(() => {
    if (typeof window === 'undefined') return
    const updateVp = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    updateVp()
    window.addEventListener('resize', updateVp)
    return () => window.removeEventListener('resize', updateVp)
  }, [])

  // Measure actual rendered card height so popover NEVER overlaps spotlight or clips offscreen
  useLayoutEffect(() => {
    if (!open || !cardRef.current) return
    const updateHeight = () => {
      if (cardRef.current) {
        setCardHeight(Math.ceil(cardRef.current.getBoundingClientRect().height))
      }
    }
    updateHeight()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight)
      ro.observe(cardRef.current)
      return () => ro.disconnect()
    }
  }, [open, stepIndex, viewport.w])

  // Navigate to step's route if needed, then locate and spotlight the target element
  useEffect(() => {
    if (!open) return

    if (currentStep.route && pathname !== currentStep.route) {
      setTargetRect(null)
      router.push(currentStep.route)
      return
    }

    const activeSelector =
      viewport.w < 768 && currentStep.mobileSelector
        ? currentStep.mobileSelector
        : currentStep.selector

    if (!activeSelector) {
      setTargetRect(null)
      return
    }

    let cancelled = false
    let attempts = 0
    const maxAttempts = 30
    let observedEl: HTMLElement | null = null
    let resizeObserver: ResizeObserver | null = null

    const applyRect = (el: HTMLElement) => {
      if (cancelled || !isElementVisibleInViewport(el)) return false
      const fresh = el.getBoundingClientRect()
      const pad = 8
      const top = Math.max(6, fresh.top - pad)
      const left = Math.max(6, fresh.left - pad)
      const maxWidth = window.innerWidth - left - 6
      const maxHeight = window.innerHeight - top - 6
      setTargetRect({
        top,
        left,
        width: Math.max(24, Math.min(maxWidth, fresh.width + pad * 2)),
        height: Math.max(24, Math.min(maxHeight, fresh.height + pad * 2)),
      })
      return true
    }

    const measure = (shouldScroll: boolean): boolean => {
      const el = document.querySelector(activeSelector) as HTMLElement | null
      if (!el || !isElementVisibleInViewport(el)) return false

      if (shouldScroll) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      }
      const ok = applyRect(el)
      if (ok && el !== observedEl && typeof ResizeObserver !== 'undefined') {
        if (resizeObserver) resizeObserver.disconnect()
        observedEl = el
        resizeObserver = new ResizeObserver(() => applyRect(el))
        resizeObserver.observe(el)
      }
      return ok
    }

    // Immediate measure + retry while route/data renders and smooth scroll finishes
    measure(true)
    const poll = setInterval(() => {
      if (cancelled) return
      attempts++
      const found = measure(attempts === 2)
      if (found && attempts >= 10) {
        clearInterval(poll)
      } else if (!found && attempts >= maxAttempts) {
        setTargetRect(null)
        clearInterval(poll)
      }
    }, 120)

    const onScrollOrResize = () => measure(false)
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)

    return () => {
      cancelled = true
      clearInterval(poll)
      if (resizeObserver) resizeObserver.disconnect()
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [
    open,
    stepIndex,
    pathname,
    currentStep.route,
    currentStep.selector,
    currentStep.mobileSelector,
    viewport.w,
    router,
  ])

  if (!open) return null

  const isFirst = stepIndex === 0
  const isLast = stepIndex === steps.length - 1
  const progressPct = Math.round(((stepIndex + 1) / steps.length) * 100)

  // Compute smart popover position using actual measured card height
  const cardWidth = Math.min(410, viewport.w - 24)
  const effectiveHeight = Math.min(cardHeight, viewport.h - 24)
  let cardStyle: React.CSSProperties = {}

  if (!targetRect) {
    cardStyle = {
      position: 'fixed',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: Math.min(470, viewport.w - 24),
      maxHeight: 'calc(100vh - 24px)',
    }
  } else {
    const gap = 16
    const spaceBelow = viewport.h - (targetRect.top + targetRect.height)
    const spaceAbove = targetRect.top
    const spaceRight = viewport.w - (targetRect.left + targetRect.width)
    const spaceLeft = targetRect.left

    let top = 16
    let left = 16

    if (spaceBelow >= effectiveHeight + gap) {
      top = targetRect.top + targetRect.height + gap
      left = targetRect.left + targetRect.width / 2 - cardWidth / 2
    } else if (spaceAbove >= effectiveHeight + gap) {
      top = targetRect.top - effectiveHeight - gap
      left = targetRect.left + targetRect.width / 2 - cardWidth / 2
    } else if (spaceRight >= cardWidth + gap) {
      left = targetRect.left + targetRect.width + gap
      top = Math.min(Math.max(16, targetRect.top + 12), viewport.h - effectiveHeight - 16)
    } else if (spaceLeft >= cardWidth + gap) {
      left = targetRect.left - cardWidth - gap
      top = Math.min(Math.max(16, targetRect.top + 12), viewport.h - effectiveHeight - 16)
    } else {
      top = Math.max(12, viewport.h - effectiveHeight - 12)
      left = (viewport.w - cardWidth) / 2
    }

    left = Math.max(12, Math.min(left, viewport.w - cardWidth - 12))
    top = Math.max(12, Math.min(top, viewport.h - effectiveHeight - 12))

    cardStyle = {
      position: 'fixed',
      top,
      left,
      width: cardWidth,
      maxHeight: 'calc(100vh - 24px)',
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100]"
      role="dialog"
      aria-modal="true"
      aria-label="Tour guiado do portal"
    >
      {/* Dimmed full backdrop when there is no spotlight cutout */}
      {!targetRect && (
        <div
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-[2px] transition-opacity duration-300"
          onClick={() => handleClose(false)}
        />
      )}

      {/* Spotlight Cutout (dims everything outside the focused element!) */}
      {targetRect && (
        <>
          <div className="fixed inset-0 bg-transparent" />

          <div
            className={`fixed rounded-xl pointer-events-none transition-all duration-300 ease-out ${
              currentStep.attention
                ? 'ring-4 ring-amber-400/90 border-2 border-amber-300'
                : 'ring-4 ring-blue-400/80 border-2 border-white'
            }`}
            style={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
              boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.78)',
            }}
          >
            <div
              className={`absolute -top-3 left-3 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shadow-md ${
                currentStep.attention
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-primary text-white'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full animate-ping ${
                  currentStep.attention ? 'bg-slate-950' : 'bg-white'
                }`}
              />
              <span>{currentStep.attention ? 'Ponto de Atenção' : 'Em Foco'}</span>
            </div>
          </div>
        </>
      )}

      {/* Floating Modal / Popover Card */}
      <div
        ref={cardRef}
        style={cardStyle}
        className="z-[102] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-y-auto transition-all duration-300"
      >
        {/* Top Progress Bar */}
        <div className="h-1.5 w-full bg-slate-100">
          <div
            className={`h-full transition-all duration-300 ${
              currentStep.attention ? 'bg-amber-500' : 'bg-primary'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-5 space-y-3.5">
          {/* Header Row */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  currentStep.attention
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-primary/10 text-primary'
                }`}
              >
                {currentStep.attention ? (
                  <AlertTriangle size={11} />
                ) : isFirst ? (
                  <Sparkles size={11} />
                ) : isLast ? (
                  <CheckCircle2 size={11} />
                ) : (
                  <Compass size={11} />
                )}
                <span>{currentStep.badge}</span>
              </span>

              <span className="text-[11px] font-semibold text-slate-400">
                Passo {stepIndex + 1} de {steps.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleClose(false)}
              className="p-1 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title="Fechar tutorial"
              aria-label="Fechar tutorial"
            >
              <X size={16} />
            </button>
          </div>

          {/* Title & Body */}
          <div>
            <h3 className="font-archivo-black text-lg text-editorial-black leading-snug">
              {currentStep.title}
            </h3>
            <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed mt-1.5">
              {currentStep.description}
            </p>
          </div>

          {/* Optional Callout Tip */}
          {currentStep.tip && (
            <div
              className={`p-3 rounded-xl text-[11px] leading-relaxed border ${
                currentStep.attention
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-blue-50/80 border-blue-200 text-slate-800'
              }`}
            >
              <strong className="font-bold">Dica importante:</strong> {currentStep.tip}
            </div>
          )}

          {/* Clickable Step Dots */}
          <div className="flex items-center justify-center gap-1.5 pt-0.5">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Ir para passo ${idx + 1}: ${s.title}`}
                title={`${idx + 1}. ${s.title}`}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIndex
                    ? s.attention
                      ? 'w-6 bg-amber-500'
                      : 'w-6 bg-primary'
                    : idx < stepIndex
                    ? 'w-2 bg-primary/40 hover:bg-primary/70'
                    : 'w-2 bg-slate-200 hover:bg-slate-300'
                }`}
              />
            ))}
          </div>

          {/* Footer Controls */}
          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {!isFirst ? (
                  <button
                    type="button"
                    onClick={handlePrev}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
                  >
                    <ArrowLeft size={13} />
                    <span>Voltar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleClose(false)}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                  >
                    Pular agora
                  </button>
                )}

                {!isFirst && !isLast && (
                  <button
                    type="button"
                    onClick={() => handleClose(false)}
                    className="px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                  >
                    Pular
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleNext}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-bold uppercase tracking-wider shadow transition-colors ${
                  currentStep.attention
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-primary hover:bg-primary-dark'
                }`}
              >
                <span>
                  {isFirst ? 'Começar Tour' : isLast ? 'Concluir' : 'Próximo'}
                </span>
                {isLast ? <CheckCircle2 size={14} /> : <ArrowRight size={14} />}
              </button>
            </div>

            {/* Don't show again control */}
            {!isLast && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-500 cursor-pointer select-none hover:text-slate-700">
                  <input
                    type="checkbox"
                    checked={dontShowAgain}
                    onChange={(e) => setDontShowAgain(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-primary"
                  />
                  <span>Não mostrar automaticamente novamente</span>
                </label>

                <button
                  type="button"
                  onClick={() => handleClose(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-600 transition-colors"
                  title="Fechar e não exibir novamente ao entrar"
                >
                  <EyeOff size={12} />
                  <span>Não ver mais</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
