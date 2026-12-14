export function buildWpAdminEditUrl(
  targetUrl: string | null | undefined,
  postId: number | null | undefined
): string | null {
  if (!targetUrl || !postId || postId <= 0) return null
  const clean = targetUrl.trim().replace(/\/+$/, '')
  if (!clean) return null
  return `${clean}/wp-admin/post.php?post=${postId}&action=edit`
}

export function formatDateOnlyBr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return isoDate
  return `${m[3]}/${m[2]}/${m[1]}`
}

export function getBatchStatusMeta(status: string): { label: string; badgeClass: string } {
  switch (status) {
    case 'COMPLETED':
      return { label: 'Concluído', badgeClass: 'bg-emerald-100 text-emerald-700' }
    case 'RUNNING':
      return { label: 'Em andamento', badgeClass: 'bg-blue-100 text-blue-700' }
    case 'QUEUED':
      return { label: 'Na fila', badgeClass: 'bg-sky-100 text-sky-700' }
    case 'PAUSED':
      return { label: 'Interrompido', badgeClass: 'bg-amber-100 text-amber-800' }
    case 'CANCELLED':
      return { label: 'Cancelado', badgeClass: 'bg-slate-200 text-slate-700' }
    case 'FAILED':
      return { label: 'Falhou', badgeClass: 'bg-rose-100 text-rose-700' }
    default:
      return { label: status, badgeClass: 'bg-slate-100 text-slate-700' }
  }
}

export function getWpStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'draft':
      return 'Rascunho'
    case 'publish':
      return 'Publicado'
    case 'future':
      return 'Agendado'
    case 'pending':
      return 'Pendente'
    case 'private':
      return 'Privado'
    default:
      return status || '—'
  }
}

export function getSyncModeLabel(mode: string | null | undefined): string {
  switch (mode) {
    case 'MANUAL':
      return 'Manual'
    case 'BATCH':
      return 'Em Lote'
    case 'AUTO':
      return 'Auto-Sync'
    case 'MANUAL_EXTERNAL':
      return 'Direto no WP'
    default:
      return mode || '—'
  }
}
