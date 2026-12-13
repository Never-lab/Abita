/**
 * Aggregazione eventi per il calendario interno: task (con ricorrenze),
 * scadenze dispensa/documenti, bollette (expenses con due_date, pagate a
 * paid_at), fine validità volantini, pasti pianificati e note/promemoria.
 * Modulo puro (nessun import dal DOM): testabile con Node come nutrition.
 */

export type CalendarEventType =
  | 'task'
  | 'expense'
  | 'document'
  | 'pantry'
  | 'flyer'
  | 'meal'
  | 'note'

export interface CalendarEvent {
  /** Univoco: per le ricorrenze include la data dell'occorrenza. */
  id: string
  date: string // YYYY-MM-DD
  type: CalendarEventType
  title: string
  subtitle?: string
  /** Solo per gli eventi expense: true se la spesa risulta pagata. */
  paid?: boolean
}

interface TaskLike {
  id: string
  title: string
  next_due_date?: string
  frequency_type?: string
  frequency_value?: number
  weekday?: number
  is_active?: boolean
}
interface PantryLike {
  id: string
  name: string
  expiry_date?: string
  quantity?: number
  unit?: string
}
interface DocumentLike {
  id: string
  title: string
  expiry_date?: string
  category?: string
}
interface ExpenseLike {
  id: string
  title: string
  amount?: number
  due_date?: string
  paid_at?: string
}
interface FlyerLike {
  id: string
  supermarket: string
  valid_until?: string
}
interface MealLike {
  id: string
  title: string
  entry_date?: string
  slot?: string
}
interface NoteLike {
  id: string
  title: string
  note?: string
  date?: string
}

export interface CalendarSources {
  tasks?: TaskLike[]
  pantryItems?: PantryLike[]
  documents?: DocumentLike[]
  expenses?: ExpenseLike[]
  flyers?: FlyerLike[]
  meals?: MealLike[]
  notes?: NoteLike[]
}

export interface BuildCalendarOptions {
  formatAmount?: (value: number) => string
}

const TYPE_ORDER: Record<CalendarEventType, number> = {
  note: 0,
  expense: 1,
  task: 2,
  document: 3,
  pantry: 4,
  flyer: 5,
  meal: 6,
}

function datePart(value?: string): string {
  if (!value) return ''
  const part = value.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(part)) return ''
  // Respinge anche le date impossibili (es. 2026-02-31) che il semplice
  // controllo di formato lascerebbe passare.
  const [y, m, d] = part.split('-').map(Number)
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1)
  return dt.getFullYear() === y && dt.getMonth() === (m ?? 1) - 1 && dt.getDate() === d
    ? part
    : ''
}

function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

function addDaysISO(iso: string, days: number): string {
  const dt = parseISODate(iso)
  dt.setDate(dt.getDate() + days)
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${dt.getFullYear()}-${mm}-${dd}`
}

/** Prossima occorrenza dopo `currentISO` per un task ricorrente. */
function nextOccurrence(currentISO: string, task: TaskLike): string | undefined {
  const current = parseISODate(currentISO)
  switch (task.frequency_type) {
    case 'days': {
      const step = Math.max(1, Math.floor(task.frequency_value ?? 1) || 1)
      return addDaysISO(currentISO, step)
    }
    case 'weekly': {
      const target = task.weekday ?? current.getDay()
      let delta = (target - current.getDay() + 7) % 7
      if (delta === 0) delta = 7
      return addDaysISO(currentISO, delta)
    }
    case 'monthly': {
      const day = Math.min(28, current.getDate())
      const next = new Date(current.getFullYear(), current.getMonth() + 1, day)
      const mm = String(next.getMonth() + 1).padStart(2, '0')
      const dd = String(next.getDate()).padStart(2, '0')
      return `${next.getFullYear()}-${mm}-${dd}`
    }
    default:
      return undefined
  }
}

export function buildCalendarEvents(
  sources: CalendarSources,
  rangeStart: string,
  rangeEnd: string,
  opts: BuildCalendarOptions = {},
): CalendarEvent[] {
  const formatAmount = opts.formatAmount ?? ((n: number) => String(n))
  const inRange = (d: string) => d !== '' && d >= rangeStart && d <= rangeEnd
  const events: CalendarEvent[] = []

  for (const task of sources.tasks ?? []) {
    if (task.is_active === false) continue
    let current = datePart(task.next_due_date)
    if (!current) continue
    // Espandi le ricorrenze dentro la finestra (guardia anti-cicli infiniti).
    for (let guard = 0; guard < 500; guard++) {
      if (current > rangeEnd) break
      if (inRange(current)) {
        events.push({ id: `${task.id}@${current}`, date: current, type: 'task', title: task.title })
      }
      const next = nextOccurrence(current, task)
      if (!next || next <= current) break
      current = next
    }
  }

  for (const item of sources.pantryItems ?? []) {
    const date = datePart(item.expiry_date)
    if (!inRange(date)) continue
    const qty =
      item.quantity !== undefined && item.quantity !== 0
        ? `${item.quantity}${item.unit ? ` ${item.unit}` : ''}`
        : undefined
    events.push({ id: item.id, date, type: 'pantry', title: item.name, subtitle: qty })
  }

  for (const doc of sources.documents ?? []) {
    const date = datePart(doc.expiry_date)
    if (!inRange(date)) continue
    events.push({ id: doc.id, date, type: 'document', title: doc.title, subtitle: doc.category })
  }

  for (const expense of sources.expenses ?? []) {
    const due = datePart(expense.due_date)
    const paidDate = datePart(expense.paid_at)
    const amountLabel = expense.amount !== undefined ? formatAmount(expense.amount) : undefined
    if (inRange(due)) {
      events.push({
        id: `${expense.id}@${due}`,
        date: due,
        type: 'expense',
        title: expense.title,
        subtitle: amountLabel,
        paid: paidDate !== '',
      })
    }
    if (inRange(paidDate) && paidDate !== due) {
      events.push({
        id: `${expense.id}-paid@${paidDate}`,
        date: paidDate,
        type: 'expense',
        title: expense.title,
        subtitle: amountLabel,
        paid: true,
      })
    }
  }

  for (const flyer of sources.flyers ?? []) {
    const date = datePart(flyer.valid_until)
    if (!inRange(date)) continue
    events.push({ id: flyer.id, date, type: 'flyer', title: flyer.supermarket })
  }

  for (const meal of sources.meals ?? []) {
    const date = datePart(meal.entry_date)
    if (!inRange(date)) continue
    events.push({ id: meal.id, date, type: 'meal', title: meal.title, subtitle: meal.slot })
  }

  for (const note of sources.notes ?? []) {
    const date = datePart(note.date)
    if (!inRange(date)) continue
    events.push({ id: note.id, date, type: 'note', title: note.title, subtitle: note.note })
  }

  events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
      a.title.localeCompare(b.title),
  )
  return events
}

export function groupEventsByDate(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>()
  for (const event of events) {
    const list = map.get(event.date)
    if (list) list.push(event)
    else map.set(event.date, [event])
  }
  return map
}

/** Le prossime scadenze a partire da oggi (per la sezione in Home/Calendario). */
export function nearestUpcoming(
  events: CalendarEvent[],
  todayISO: string,
  limit = 7,
): CalendarEvent[] {
  return events.filter((e) => e.date >= todayISO).slice(0, limit)
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function icsDateStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
}

/** Esporta gli eventi in formato iCalendar (.ics), un evento per riga-giorno. */
export function eventsToIcs(events: CalendarEvent[], now: Date): string {
  const stamp = icsDateStamp(now)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Abita//Calendario//IT',
    'CALSCALE:GREGORIAN',
  ]
  for (const event of events) {
    const day = event.date.replace(/-/g, '')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@abita`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day}`,
      `SUMMARY:${escapeIcsText(event.title)}`,
      `DESCRIPTION:${escapeIcsText(event.subtitle ?? event.type)}`,
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
