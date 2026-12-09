export const BRAZIL_TIMEZONE = 'America/Sao_Paulo'

/**
 * Formata uma data no fuso horário oficial de Brasília (America/Sao_Paulo).
 */
export function formatBrDateTime(
  dateInput: Date | string | null | undefined,
  includeTime = true
): string {
  if (!dateInput) return '—'
  const raw = typeof dateInput === 'string' ? normalizeWpDateToIso(dateInput) : dateInput
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return String(dateInput)
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    timeZone: BRAZIL_TIMEZONE,
  })
}

/**
 * WordPress retorna `date` no fuso local do site sem offset (ex: 2026-12-07T18:56:40).
 * Interpreta como horário de Brasília (-03:00) caso não tenha offset explícito.
 */
export function normalizeWpDateToIso(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) return trimmed
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00-03:00`
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}-03:00`
  return trimmed
}

/**
 * Converte Date ou string para `YYYY-MM-DDTHH:mm` no fuso America/Sao_Paulo
 * para uso em campos <input type="datetime-local" />.
 */
export function toBrazilDateTimeLocal(dateInput: Date | string = new Date()): string {
  const raw = typeof dateInput === 'string' ? normalizeWpDateToIso(dateInput) : dateInput
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: BRAZIL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

/**
 * Converte Date ou string para `YYYY-MM-DDTHH:mm:ss` no fuso America/Sao_Paulo
 * (formato ideal para enviar no campo `date` da WordPress REST API).
 */
export function toWpBrazilDateTime(dateInput: Date | string = new Date()): string {
  const raw = typeof dateInput === 'string' ? normalizeWpDateToIso(dateInput) : dateInput
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: BRAZIL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`
}

/**
 * Converte string YYYY-MM-DDTHH:mm (horário de Brasília) para objeto Date UTC.
 */
export function fromBrazilDateTimeLocal(raw?: string | null): Date | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const iso = normalizeWpDateToIso(trimmed)
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Retorna YYYY-MM-DD no fuso de Brasília.
 */
export function toBrazilDateOnly(dateInput: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: BRAZIL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dateInput)
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
  return `${get('year')}-${get('month')}-${get('day')}`
}

/**
 * Calcula o intervalo padrão pedido pela cliente:
 * 1º de novembro do ano corrente (ou anterior se estivermos antes de novembro) até ontem.
 */
export function getNovemberUntilYesterdayRange(): { startDate: string; endDate: string } {
  const now = new Date()
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const todayStr = toBrazilDateOnly(now)
  const [yearStr, monthStr] = todayStr.split('-')
  const year = parseInt(yearStr, 10)
  const month = parseInt(monthStr, 10)
  const novYear = month >= 11 ? year : year - 1

  return {
    startDate: `${novYear}-11-01`,
    endDate: toBrazilDateOnly(yesterday),
  }
}
