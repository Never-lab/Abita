import type { Task } from './pb'
import { localeTag, translateStatic } from './i18n'

export function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayISO(): string {
  return toISODate(new Date())
}

export function addDaysISO(baseISO: string, days: number): string {
  const d = parseISODate(baseISO)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function parseISODate(iso: string): Date {
  // accetta sia "2026-01-31" sia il datetime PocketBase "2026-01-31 12:00:00.000Z"
  const datePart = iso.slice(0, 10)
  const [y, m, d] = datePart.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

/** PocketBase accetta le date come datetime: mezzogiorno UTC evita slittamenti per fuso orario. */
export function dateFieldValue(isoDate: string): string {
  return `${isoDate.slice(0, 10)} 12:00:00.000Z`
}

export function dateFromField(value?: string): string {
  return value ? value.slice(0, 10) : ''
}

export function daysUntil(isoDate: string): number {
  const today = parseISODate(todayISO()).getTime()
  const target = parseISODate(isoDate).getTime()
  return Math.round((target - today) / 86400000)
}

export function formatDateIT(isoDate: string): string {
  if (!isoDate) return '—'
  return parseISODate(isoDate).toLocaleDateString(localeTag(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

export function relativeDueLabel(isoDate: string): string {
  const days = daysUntil(isoDate)
  if (days < 0)
    return days === -1
      ? translateStatic('dates.yesterday')
      : translateStatic('dates.daysAgo', { days: -days })
  if (days === 0) return translateStatic('dates.today')
  if (days === 1) return translateStatic('dates.tomorrow')
  if (days < 7) return translateStatic('dates.inDays', { days })
  return formatDateIT(isoDate)
}

export function expiryLabel(isoDate: string): string {
  const days = daysUntil(isoDate)
  if (days < 0)
    return days === -1
      ? translateStatic('dates.expiredYesterday')
      : translateStatic('dates.expiredDaysAgo', { days: -days })
  if (days === 0) return translateStatic('dates.expiresToday')
  if (days === 1) return translateStatic('dates.expiresTomorrow')
  if (days <= 7) return translateStatic('dates.expiresInDays', { days })
  return formatDateIT(isoDate)
}

export function isExpiringSoon(isoDate: string, withinDays = 3): boolean {
  if (!isoDate) return false
  const days = daysUntil(isoDate)
  return days >= 0 && days <= withinDays
}

export function isExpired(isoDate: string): boolean {
  if (!isoDate) return false
  return daysUntil(isoDate) < 0
}

/**
 * Calcola la prossima scadenza dopo un completamento.
 * Parte SEMPRE dalla data di completamento (niente arretrati a raffica).
 * Ritorna null per i task una tantum completati.
 */
export function computeNextDue(task: Task, completedISODate: string): string | null {
  const base = parseISODate(completedISODate)
  switch (task.frequency_type) {
    case 'days': {
      const n = Math.max(1, task.frequency_value ?? 1)
      base.setDate(base.getDate() + n)
      return toISODate(base)
    }
    case 'weekly': {
      const target = task.weekday ?? base.getDay()
      for (let i = 1; i <= 7; i++) {
        const candidate = new Date(base)
        candidate.setDate(base.getDate() + i)
        if (candidate.getDay() === target) return toISODate(candidate)
      }
      base.setDate(base.getDate() + 7)
      return toISODate(base)
    }
    case 'monthly': {
      const dayOfMonth = Math.min(28, Math.max(1, task.frequency_value ?? 1))
      const candidate = new Date(base.getFullYear(), base.getMonth(), dayOfMonth)
      if (candidate.getTime() <= base.getTime()) {
        candidate.setMonth(candidate.getMonth() + 1)
      }
      return toISODate(candidate)
    }
    case 'once':
    default:
      return null
  }
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase()
}

export function greeting(): string {
  const h = new Date().getHours()
  if (h < 12) return translateStatic('dates.greetingMorning')
  if (h < 18) return translateStatic('dates.greetingAfternoon')
  return translateStatic('dates.greetingEvening')
}

export function todayLongIT(): string {
  return new Date().toLocaleDateString(localeTag(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

export function initials(name?: string, email?: string): string {
  const source = (name || email || '?').trim()
  const parts = source.split(/[\s@]+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

export function formatQuantity(q?: number, unit?: string): string {
  if (q === undefined || q === null || q === 0) return unit ?? ''
  const n = new Intl.NumberFormat(localeTag()).format(q)
  return unit ? `${n} ${unit}` : n
}
