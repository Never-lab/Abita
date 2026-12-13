import type { Locale } from './i18n'

/**
 * Parser locale dei comandi vocali/testuali dell'assistente (nessun LLM,
 * nessun server): divide la frase in segmenti per intento e normalizza
 * voci di lista, task con data, spesa/bolletta, interrogazioni e
 * navigazione. Euristico per costruzione: l'interfaccia mostra sempre
 * l'anteprima prima di eseguire le azioni di scrittura.
 */

export interface VoiceItemInput {
  name: string
  quantity?: number
  unit?: string
}

export type VoiceAction =
  | { kind: 'addShopping'; items: VoiceItemInput[] }
  | { kind: 'addPantry'; items: VoiceItemInput[] }
  | { kind: 'addTask'; title: string; date: string }
  | { kind: 'addExpense'; title: string; amount: number; dueDate?: string }
  | { kind: 'queryTasksToday' }
  | { kind: 'queryShoppingList' }
  | { kind: 'queryExpiring' }
  | { kind: 'navigate'; route: string }
  | { kind: 'unknown' }

const WORD_NUMBERS: Record<string, number> = {
  uno: 1, una: 1, un: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
}

const UNITS = new Set([
  'pz', 'pezzi', 'piece', 'pieces', 'kg', 'g', 'grammi', 'grams', 'l', 'litri',
  'litro', 'liters', 'litres', 'ml', 'confezioni', 'pacchi', 'bottiglie', 'scatole', 'packs', 'bottles', 'boxes', 'paquetes', 'botellas', 'cajas',
])

const ARTICLES = [
  "l'", "il", 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una',
  'the', 'a', 'an',
  'el', 'los', 'las',
]

const WEEKDAYS: Record<string, number> = {
  domenica: 0, lunedì: 1, lunedi: 1, martedì: 2, martedi: 2, mercoledì: 3, mercoledi: 3,
  giovedì: 4, giovedi: 4, venerdì: 5, venerdi: 5, sabato: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  domingo: 0, lunes: 1, martes: 2, miércoles: 3, miercoles: 3, jueves: 4, viernes: 5, sábado: 6, sabado: 6,
}

function isoToDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

function addDaysISO(iso: string, days: number): string {
  const dt = isoToDate(iso)
  dt.setDate(dt.getDate() + days)
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${dt.getFullYear()}-${mm}-${dd}`
}

function parseNumberToken(token: string): number | undefined {
  const numeric = Number(token.replace(',', '.'))
  if (Number.isFinite(numeric)) return numeric
  return WORD_NUMBERS[token.toLowerCase()]
}

/** Data per un task descritta nel segmento (oggi/domani/tra N giorni/giorno settimana). */
export function parseTaskDate(segmentLower: string, todayISO: string): string {
  const tra = segmentLower.match(/\btra\s+(\d+|[a-zàèéìòù]+)\s+(giorni|days|días|dias)\b/)
  if (tra) {
    const n = parseNumberToken(tra[1])
    if (n !== undefined) return addDaysISO(todayISO, Math.max(0, Math.floor(n)))
  }
  if (/\b(domani|tomorrow|mañana|manana)\b/.test(segmentLower)) return addDaysISO(todayISO, 1)
  for (const [name, weekday] of Object.entries(WEEKDAYS)) {
    // Niente \b: con lettere accentate (lunedì, miércoles) il confine ASCII fallisce.
    if (new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, 'iu').test(segmentLower)) {
      const todayWeekday = isoToDate(todayISO).getDay()
      const delta = (weekday - todayWeekday + 7) % 7
      return addDaysISO(todayISO, delta)
    }
  }
  return todayISO
}

function stripLeadingArticles(text: string): string {
  let out = text.trim()
  let changed = true
  while (changed) {
    changed = false
    for (const article of ARTICLES) {
      const prefix = `${article} `
      if (out.toLowerCase().startsWith(prefix)) {
        out = out.slice(prefix.length).trim()
        changed = true
        break
      }
    }
  }
  return out
}

function cleanItemName(raw: string): string {
  return stripLeadingArticles(raw.replace(/[.!?;]+$/, '').trim())
}

function parseItem(raw: string): VoiceItemInput | null {
  let text = cleanItemName(raw)
  if (!text) return null
  let quantity: number | undefined
  let unit: string | undefined

  const suffixQty = text.match(/^(.*?)\s*(?:x|×)\s*(\d+(?:[.,]\d+)?)$/i)
  if (suffixQty && suffixQty[1].trim()) {
    text = suffixQty[1].trim()
    quantity = Number(suffixQty[2].replace(',', '.'))
  }

  const words = text.split(/\s+/)
  const firstNumber = quantity === undefined && words.length > 1 ? parseNumberToken(words[0]) : undefined
  if (firstNumber !== undefined) {
    quantity = firstNumber
    const rest = words.slice(1)
    if (rest.length > 1 && UNITS.has(rest[0].toLowerCase())) {
      unit = rest[0]
      text = rest.slice(1).join(' ')
    } else {
      text = rest.join(' ')
    }
    // "2 litri di latte" -> dopo l'unità resta la preposizione.
    text = text.replace(/^(di|del|della|dei|delle|of|de)\s+/i, '')
  }

  const name = cleanItemName(text)
  if (!name) return null
  return { name: name.charAt(0).toUpperCase() + name.slice(1), quantity, unit }
}

function parseItemList(segment: string): VoiceItemInput[] {
  const trimmed = segment.replace(/\s+(e|and|y)\s*$/i, '').trim()
  const parts = trimmed
    .split(/\s*,\s*|\s+\be\b\s+|\s+\band\b\s+|\s+\by\b\s+/i)
    .map((p) => parseItem(p))
    .filter((p): p is VoiceItemInput => p !== null)
  return parts
}

const LIST_PHRASES = [
  'alla lista della spesa',
  'alla lista',
  'lista della spesa',
  'in lista',
  'alla spesa',
  'to the shopping list',
  'to the list',
  'shopping list',
  'a la lista de la compra',
  'a la lista',
  'lista de la compra',
  'en la lista',
]
const PANTRY_PHRASES = ['alla dispensa', 'in dispensa', 'to the pantry', 'to pantry', 'a la despensa', 'en la despensa']
const TASK_WORDS = /(?<![\p{L}])(task|attività|attivita|compito|activity|activities|tarea|tareas)(?![\p{L}])/iu
const EXPENSE_WORDS = /(?<![\p{L}])(bolletta|fattura|bill|invoice|factura|recibo)(?![\p{L}])/iu

function removePhrases(text: string, phrases: string[]): string {
  let out = text
  for (const phrase of phrases) {
    out = out.replace(new RegExp(escapeRegExp(phrase), 'gi'), ' ')
  }
  return out.replace(/\s+/g, ' ').trim()
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const ADD_VERBS = /\b(aggiungi|aggiungere|add|añade|agrega|metti|mettere|put|inserisci|inserire|registra|registrare|crea|creare|create)\b/gi
// Confini con lookaround Unicode invece di \b: dopo lettere accentate
// (attività, c'è, qué) il confine \b ASCII non scatta.
const QUERY_TASKS_RE =
  /(?<![\p{L}])(quali|che|cosa|what|which|cuáles|cuales|qué)(?![\p{L}])[^.!?]{0,50}?(?<![\p{L}])(task|attività|attivita|compito|activities|tareas?)(?![\p{L}])|(?<![\p{L}])(task|attività|attivita)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(oggi|today|hoy)(?![\p{L}])/giu
const QUERY_SHOPPING_RE =
  /(?<![\p{L}])(cosa c'è|cose ci sono|what's on|what is on|qué hay|cual hay)(?![\p{L}])[^.!?]{0,50}?(?<![\p{L}])(lista|list|shopping|compra)(?![\p{L}])|(?<![\p{L}])(lista|shopping list|lista de la compra)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(contiene|have|hay|è|c'è)(?![\p{L}])/giu
const QUERY_EXPIRING_RE =
  /(?<![\p{L}])(cosa scade|scadenze|what'?s expiring|what is expiring|expiring soon|qué caduca|próximos vencimientos|proximos vencimientos)(?![\p{L}])/giu
const NAVIGATE_RE =
  /(?<![\p{L}])(vai|apri|portami|go to|open|ve a|abre|llévame|llevame)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(dispensa|spesa|calendario|task|menu|spese|contatti|home|oggi|pantry|shopping|calendar|expenses|contacts|despensa|compra|gastos|contactos|inicio)(?![\p{L}])/giu

const ROUTE_BY_KEYWORD: Record<string, string> = {
  dispensa: '/dispensa',
  pantry: '/dispensa',
  despensa: '/dispensa',
  spesa: '/spesa',
  shopping: '/spesa',
  compra: '/spesa',
  calendario: '/calendario',
  calendar: '/calendario',
  task: '/task',
  menu: '/menu',
  menú: '/menu',
  spese: '/expenses',
  expenses: '/expenses',
  gastos: '/expenses',
  contatti: '/contacts',
  contacts: '/contacts',
  contactos: '/contacts',
  home: '/',
  oggi: '/',
  inicio: '/',
}

interface Boundary {
  index: number
  kind: 'add' | 'queryTasks' | 'queryShopping' | 'queryExpiring' | 'navigate'
  route?: string
}

function collectBoundaries(lower: string): Boundary[] {
  const out: Boundary[] = []
  for (const m of lower.matchAll(ADD_VERBS)) out.push({ index: m.index ?? 0, kind: 'add' })
  for (const m of lower.matchAll(QUERY_TASKS_RE)) out.push({ index: m.index ?? 0, kind: 'queryTasks' })
  for (const m of lower.matchAll(QUERY_SHOPPING_RE)) out.push({ index: m.index ?? 0, kind: 'queryShopping' })
  for (const m of lower.matchAll(QUERY_EXPIRING_RE)) out.push({ index: m.index ?? 0, kind: 'queryExpiring' })
  for (const m of lower.matchAll(NAVIGATE_RE)) {
    const keyword = Object.keys(ROUTE_BY_KEYWORD).find((k) =>
      new RegExp(`(?<![\\p{L}])${escapeRegExp(k)}(?![\\p{L}])`, 'iu').test(m[0].toLowerCase()),
    )
    if (keyword) out.push({ index: m.index ?? 0, kind: 'navigate', route: ROUTE_BY_KEYWORD[keyword] })
  }
  out.sort((a, b) => a.index - b.index)
  // Deduplica sovrapposizioni ravvicinate (stesso inizio o annidate).
  return out.filter((b, i) => i === 0 || b.index > out[i - 1].index)
}

function stripSegmentPrefix(segment: string): string {
  return segment
    .replace(/^\s*(e|and|y|,|poi|then|también|tambien)\s+/i, '')
    .replace(/^[^a-zàèéìòù0-9]+/i, '')
    .trim()
}

function parseAddSegment(rawSegment: string, todayISO: string): VoiceAction {
  // Via il verbo d'ordine iniziale: il resto del segmento è il contenuto.
  const segment = rawSegment
    .replace(/^(aggiungi|aggiungere|add|añade|agrega|metti|mettere|put|inserisci|inserire|registra|registrare|crea|creare|create)\b[\s:]*/i, '')
    .trim()
  const lower = segment.toLowerCase()

  if (TASK_WORDS.test(lower)) {
    const date = parseTaskDate(lower, todayISO)
    let title = segment
      .replace(TASK_WORDS, ' ')
      .replace(/\btra\s+(uno|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|\d+)\s+(giorni|days|días|dias)\b/gi, ' ')
      .replace(/(?<![\p{L}])(oggi|domani|today|tomorrow|hoy|mañana|manana)(?![\p{L}])/giu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    for (const weekday of Object.keys(WEEKDAYS)) {
      title = title.replace(new RegExp(`(?<![\\p{L}])${weekday}(?![\\p{L}])`, 'iu'), ' ')
    }
    title = stripLeadingArticles(title.replace(/\s+/g, ' ').trim())
    if (title) return { kind: 'addTask', title: title.charAt(0).toUpperCase() + title.slice(1), date }
  }

  const amountMatch =
    segment.match(/(\d+(?:[.,]\d+)?)\s*(€|euro|eur|dollari|dollars|dolares)\b/i) ??
    segment.match(/(\d+[.,]\d+)\b/)
  const isExpense =
    EXPENSE_WORDS.test(lower) ||
    (/\bspesa\b/.test(lower) && amountMatch !== null && !/\blista\b/.test(lower))
  if (isExpense && amountMatch) {
    const amount = Number(amountMatch[1].replace(',', '.'))
    let title = segment
      .replace(/^(aggiungi|aggiungere|add|añade|agrega|registra|registrare|crea|create)\b[^a-zàèéìòù0-9]*/i, '')
      .replace(amountMatch[0], ' ')
      .replace(/\b(da pagare|to pay|por pagar)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    title = stripLeadingArticles(title) || 'Spesa'
    const wantsDue = /\b(da pagare|scade|entro|due|vencimiento)\b/i.test(lower)
    const dueDate = wantsDue ? parseTaskDate(lower, todayISO) : undefined
    return {
      kind: 'addExpense',
      title: title.charAt(0).toUpperCase() + title.slice(1),
      amount,
      ...(dueDate && dueDate > todayISO ? { dueDate } : {}),
    }
  }

  const isPantry = PANTRY_PHRASES.some((p) => lower.includes(p))
  const cleaned = removePhrases(segment, isPantry ? PANTRY_PHRASES : LIST_PHRASES)
  const items = parseItemList(cleaned)
  if (items.length === 0) return { kind: 'unknown' }
  return { kind: isPantry ? 'addPantry' : 'addShopping', items }
}

export function parseVoiceCommand(text: string, _locale: Locale, todayISO: string): VoiceAction[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return [{ kind: 'unknown' }]
  const lower = clean.toLowerCase()

  // Forma "X alla lista (della spesa)" senza verbo iniziale.
  if (!/\b(aggiungi|add|añade|agrega)\b/.test(lower)) {
    const suffix = clean.match(/^(.+?)\s+(alla lista(?: della spesa)?|in lista|to the (?:shopping )?list|a la lista(?: de la compra)?)\b/i)
    if (suffix) {
      const items = parseItemList(suffix[1])
      if (items.length > 0) return [{ kind: 'addShopping', items }]
    }
  }

  const boundaries = collectBoundaries(lower)
  if (boundaries.length === 0) return [{ kind: 'unknown' }]

  const actions: VoiceAction[] = []
  for (let i = 0; i < boundaries.length; i++) {
    const boundary = boundaries[i]
    const end = i + 1 < boundaries.length ? boundaries[i + 1].index : clean.length
    const rawSegment = clean.slice(boundary.index, end)
    const segment = stripSegmentPrefix(rawSegment)
    switch (boundary.kind) {
      case 'queryTasks':
        actions.push({ kind: 'queryTasksToday' })
        break
      case 'queryShopping':
        actions.push({ kind: 'queryShoppingList' })
        break
      case 'queryExpiring':
        actions.push({ kind: 'queryExpiring' })
        break
      case 'navigate':
        if (boundary.route) actions.push({ kind: 'navigate', route: boundary.route })
        break
      case 'add': {
        const action = parseAddSegment(segment, todayISO)
        if (action.kind !== 'unknown') actions.push(action)
        break
      }
    }
  }
  return actions.length > 0 ? actions : [{ kind: 'unknown' }]
}
