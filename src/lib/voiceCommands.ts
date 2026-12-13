import type { Locale } from './i18n'

/**
 * Parser locale dei comandi vocali/testuali dell'assistente (nessun LLM,
 * nessun server): divide la frase in segmenti per intento e normalizza
 * voci di lista, task con data, eventi/promemoria, spesa/bolletta,
 * interrogazioni e navigazione. Euristico per costruzione: più sinonimi
 * e forme libere («compra…», «mi manca…», «ricordami di…», «nuova
 * bolletta…», «ho speso cinquanta euro per…», «un evento domani alle
 * 10»), ma l'interfaccia mostra sempre l'anteprima prima di eseguire le
 * azioni di scrittura.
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
  | { kind: 'addEvent'; title: string; date: string; time?: string }
  | { kind: 'addExpense'; title: string; amount: number; dueDate?: string }
  | { kind: 'queryTasksToday' }
  | { kind: 'queryAgendaToday' }
  | { kind: 'queryShoppingList' }
  | { kind: 'queryExpiring' }
  | { kind: 'queryMonthTotal' }
  | { kind: 'queryOpenTasks' }
  | { kind: 'navigate'; route: string }
  | { kind: 'unknown' }

const WORD_NUMBERS: Record<string, number> = {
  uno: 1, una: 1, un: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10,
  undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19, venti: 20,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12,
}

const IT_TENS: Record<string, number> = {
  venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90,
}
const EN_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}
const ES_TENS: Record<string, number> = {
  veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
}

const UNITS = new Set([
  'pz', 'pezzi', 'piece', 'pieces', 'kg', 'g', 'grammi', 'grams', 'l', 'litri',
  'litro', 'liters', 'litres', 'ml', 'confezioni', 'pacchi', 'bottiglie', 'scatole', 'packs', 'bottles', 'boxes', 'paquetes', 'botellas', 'cajas',
])

const ARTICLES = [
  "l'", 'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una',
  'the', 'a', 'an',
  'el', 'los', 'las',
]

const WEEKDAYS: Record<string, number> = {
  domenica: 0, lunedì: 1, lunedi: 1, martedì: 2, martedi: 2, mercoledì: 3, mercoledi: 3,
  giovedì: 4, giovedi: 4, venerdì: 5, venerdi: 5, sabato: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  domingo: 0, lunes: 1, martes: 2, miércoles: 3, miercoles: 3, jueves: 4, viernes: 5, sábado: 6, sabado: 6,
}

const MONTHS: Record<string, number> = {
  gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8,
  settembre: 9, ottobre: 10, novembre: 11, dicembre: 12,
  gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12,
  january: 1, february: 2, march: 3, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  enero: 1, febrero: 2, abril: 4, mayo: 5, junio: 6, julio: 7, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')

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

function validISODate(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return undefined
  const mm = String(m).padStart(2, '0')
  const dd = String(d).padStart(2, '0')
  return `${y}-${mm}-${dd}`
}

function parseWordNumber(token: string): number | undefined {
  const t = token.toLowerCase()
  if (WORD_NUMBERS[t] !== undefined) return WORD_NUMBERS[t]
  if (IT_TENS[t] !== undefined || EN_TENS[t] !== undefined || ES_TENS[t] !== undefined) {
    return IT_TENS[t] ?? EN_TENS[t] ?? ES_TENS[t]
  }
  // Composti: sessantadue (60+2), sixty-two gestito fuori (due token).
  for (const tens of [...Object.keys(IT_TENS), ...Object.keys(ES_TENS)].sort((a, b) => b.length - a.length)) {
    if (t.startsWith(tens)) {
      const rest = t.slice(tens.length)
      const unit = WORD_NUMBERS[rest]
      if (unit !== undefined && unit < 10) return (IT_TENS[tens] ?? ES_TENS[tens]) + unit
    }
  }
  return undefined
}

function parseNumberToken(token: string): number | undefined {
  const numeric = Number(token.replace(',', '.'))
  if (Number.isFinite(numeric)) return numeric
  return parseWordNumber(token)
}

/**
 * Data esplicita nel testo: numerica (20/12, 20-12-2026) o testuale
 * («il 20 dicembre», «20 dicembre 2027»). Senza anno: anno corrente, o
 * successivo se la data è già passata da oltre un mese.
 */
export function parseExplicitDate(segmentLower: string, todayISO: string): string | undefined {
  const mk = (d: number, m: number, yRaw?: string) => {
    let y = yRaw ? (yRaw.length <= 2 ? 2000 + Number(yRaw) : Number(yRaw)) : Number(todayISO.slice(0, 4))
    let iso = validISODate(y, m, d)
    if (iso && !yRaw && iso < todayISO) {
      const daysPast = Math.round((isoToDate(todayISO).getTime() - isoToDate(iso).getTime()) / 86400000)
      if (daysPast > 30) iso = validISODate(y + 1, m, d)
    }
    return iso
  }
  const numeric = segmentLower.match(/(?<![\d])(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{4}|\d{2}))?(?![\d])/)
  if (numeric) {
    const iso = mk(Number(numeric[1]), Number(numeric[2]), numeric[3])
    if (iso) return iso
  }
  const textual = new RegExp(
    `(?<![\\p{L}\\d])(\\d{1,2})\\s+(${MONTH_RE})(?![\\p{L}])\\s*(\\d{4})?`,
    'iu',
  ).exec(segmentLower)
  if (textual) {
    const month = MONTHS[textual[2].toLowerCase()]
    if (month) return mk(Number(textual[1]), month, textual[3])
  }
  return undefined
}

/** Data per task/eventi: esplicita, poi tra N giorni, domani, giorno della settimana, altrimenti oggi. */
export function parseTaskDate(segmentLower: string, todayISO: string): string {
  const explicit = parseExplicitDate(segmentLower, todayISO)
  if (explicit) return explicit
  const tra = segmentLower.match(/\btra\s+(\d+|[a-zàèéìòù]+(?:-[a-zàèéìòù]+)?)\s+(giorni|days|días|dias)\b/)
  if (tra) {
    const token = tra[1].split('-').reduce<number | undefined>(
      (sum, part, i) => (i === 0 ? parseNumberToken(part) : sum !== undefined && parseNumberToken(part) !== undefined ? sum + (parseNumberToken(part) ?? 0) : undefined),
      undefined,
    )
    if (token !== undefined) return addDaysISO(todayISO, Math.max(0, Math.floor(token)))
  }
  if (/(?<![\p{L}])(domani|tomorrow|mañana|manana)(?![\p{L}])/iu.test(segmentLower)) return addDaysISO(todayISO, 1)
  for (const [name, weekday] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, 'iu').test(segmentLower)) {
      const delta = (weekday - isoToDate(todayISO).getDay() + 7) % 7
      return addDaysISO(todayISO, delta)
    }
  }
  return todayISO
}

/** Ora nel testo: «alle 10», «ore 18:30», «at 9», «a las diez» → "HH:MM". */
export function parseTimeOfDay(segmentLower: string): string | undefined {
  const numeric = segmentLower.match(/(?<![\p{L}])(?:alle|ore|at|a las|a la)\s+(\d{1,2})(?:[:.](\d{2}))?(?![\d])/u)
  if (numeric) {
    const h = Number(numeric[1])
    const min = numeric[2] ? Number(numeric[2]) : 0
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
    }
  }
  const word = segmentLower.match(/(?<![\p{L}])(?:alle|ore|at|a las|a la)\s+([a-zàèéìòù]+)(?![\p{L}])/u)
  if (word) {
    const h = parseWordNumber(word[1])
    if (h !== undefined && h >= 0 && h <= 23) return `${String(h).padStart(2, '0')}:00`
  }
  return undefined
}

function findAmount(segment: string): { amount: number; matched: string } | undefined {
  const numeric =
    segment.match(/(\d+(?:[.,]\d+)?)\s*(€|euro|eur|dollari|dollars|dolares)\b/i) ??
    segment.match(/(\d+[.,]\d+)\s*(€|euro)?/i)
  if (numeric) {
    const amount = Number(numeric[1].replace(',', '.'))
    if (Number.isFinite(amount)) return { amount, matched: numeric[0] }
  }
  // Importo a parole: "cinquanta euro", "sessantadue euro", "sixty two euros", "sesenta euros".
  const words = segment.match(
    /([a-zàèéìòù]+(?:\s+[a-zàèéìòù]+)?)\s*(euro|euros|€|dollari|dollars|dolares)\b/i,
  )
  if (words) {
    const phrase = words[1].trim().toLowerCase()
    const parts = phrase.split(/\s+/)
    let amount = parseWordNumber(parts[parts.length - 1]) ?? parseWordNumber(phrase.replace(/\s+/g, ''))
    if (amount === undefined && parts.length === 2) {
      const tens = EN_TENS[parts[0]] ?? ES_TENS[parts[0]] ?? IT_TENS[parts[0]]
      const unit = WORD_NUMBERS[parts[1]]
      if (tens !== undefined && unit !== undefined) amount = tens + unit
    }
    if (amount !== undefined) return { amount, matched: words[0] }
  }
  return undefined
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
    text = text.replace(/^(di|del|della|dei|delle|of|de)\s+/i, '')
  }

  const name = cleanItemName(text)
  if (!name) return null
  return { name: name.charAt(0).toUpperCase() + name.slice(1), quantity, unit }
}

function parseItemList(segment: string): VoiceItemInput[] {
  const trimmed = segment.replace(/\s+(e|and|y)\s*$/i, '').trim()
  return trimmed
    .split(/\s*,\s*|\s+\be\b\s+|\s+\band\b\s+|\s+\by\b\s+/i)
    .map((p) => parseItem(p))
    .filter((p): p is VoiceItemInput => p !== null)
}

const LIST_PHRASES = [
  'alla lista della spesa', 'alla lista', 'lista della spesa', 'in lista', 'nella lista', 'alla spesa',
  'to the shopping list', 'to the list', 'shopping list',
  'a la lista de la compra', 'a la lista', 'lista de la compra', 'en la lista',
]
const PANTRY_PHRASES = ['alla dispensa', 'in dispensa', 'in the pantry', 'to the pantry', 'to pantry', 'a la despensa', 'en la despensa']
const TASK_WORDS = /(?<![\p{L}])(task|attività|attivita|compito|activity|activities|tarea|tareas)(?![\p{L}])/iu
const EVENT_WORDS = /(?<![\p{L}])(evento|event|appuntamento|appointment|promemoria|reminder|recordatorio|cita)(?![\p{L}])/iu
const EXPENSE_WORDS = /(?<![\p{L}])(bolletta|fattura|bill|invoice|bolletta|factura|recibo)(?![\p{L}])/iu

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

const ADD_VERBS =
  /\b(aggiungi|aggiungere|add|añade|agrega|metti|mettere|put|inserisci|inserire|registra|registrare|crea|creare|create|compra|comprare|prendi|prendere|segna|segnare|speso|pagato|ricordami|ricorda)\b/gi
const QUERY_TASKS_RE =
  /(?<![\p{L}])(quali|che|cosa|what|which|cuáles|cuales|qué)(?![\p{L}])[^.!?]{0,50}?(?<![\p{L}])(task|attività|attivita|compito|activities|tareas?)(?![\p{L}])|(?<![\p{L}])(task|attività|attivita)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(oggi|today|hoy)(?![\p{L}])/giu
const QUERY_AGENDA_RE =
  /(?<![\p{L}])(cosa ho|che cosa ho|what do i have|what'?s on my agenda|qué tengo|programa de hoy|agenda de hoy)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(oggi|today|hoy|programma|agenda|schedule)(?![\p{L}])|(?<![\p{L}])(programma|agenda|schedule)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(oggi|today|hoy|del giorno)(?![\p{L}])/giu
const QUERY_SHOPPING_RE =
  /(?<![\p{L}])(cosa c'è|cose ci sono|what's on|what is on|qué hay|cual hay)(?![\p{L}])[^.!?]{0,50}?(?<![\p{L}])(lista|list|shopping|compra)(?![\p{L}])|(?<![\p{L}])(lista|shopping list|lista de la compra)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(contiene|have|hay|è|c'è)(?![\p{L}])/giu
const QUERY_EXPIRING_RE =
  /(?<![\p{L}])(cosa scade|scadenze|what'?s expiring|what is expiring|expiring soon|qué caduca|próximos vencimientos|proximos vencimientos|garanzia in scadenza|documenti in scadenza)(?![\p{L}])/giu
const QUERY_MONTH_TOTAL_RE =
  /(?<![\p{L}])(quanto ho speso|quanto è il totale|totale del mese|spesa del mese|how much[^.!?]{0,30}?(spent|this month)|cuánto he gastado|total del mes)(?![\p{L}])/giu
const QUERY_OPEN_TASKS_RE =
  /(?<![\p{L}])(quanti task|how many (open )?tasks|cuántas tareas|quanti compiti)(?![\p{L}])/giu
const NAVIGATE_RE =
  /(?<![\p{L}])(vai|apri|portami|go to|open|ve a|abre|llévame|llevame)(?![\p{L}])[^.!?]{0,30}?(?<![\p{L}])(dispensa|spesa|calendario|task|menu|spese|contatti|home|oggi|pantry|shopping|calendar|expenses|contacts|despensa|compra|gastos|contactos|inicio|lista|list)(?![\p{L}])/giu
// Oggetti senza verbo: "nuova bolletta …", "un promemoria: …", "un evento …"
const OBJECT_NOUN_RE =
  /(?<![\p{L}])(nuova|nuovo|new|nuevo|un|una|il|lo|la)?\s*(bolletta|fattura|bill|invoice|factura|promemoria|reminder|recordatorio|evento|event|appuntamento|appointment)(?![\p{L}])/giu

const ROUTE_BY_KEYWORD: Record<string, string> = {
  dispensa: '/dispensa', pantry: '/dispensa', despensa: '/dispensa',
  spesa: '/spesa', shopping: '/spesa', compra: '/spesa', lista: '/spesa', list: '/spesa',
  calendario: '/calendario', calendar: '/calendario',
  task: '/task', menu: '/menu', menú: '/menu',
  spese: '/expenses', expenses: '/expenses', gastos: '/expenses',
  contatti: '/contacts', contacts: '/contacts', contactos: '/contacts',
  home: '/', oggi: '/', inicio: '/',
}

interface Boundary {
  index: number
  kind:
    | 'add'
    | 'queryTasks'
    | 'queryAgenda'
    | 'queryShopping'
    | 'queryExpiring'
    | 'queryMonthTotal'
    | 'queryOpenTasks'
    | 'navigate'
  route?: string
}

function collectBoundaries(lower: string): Boundary[] {
  const out: Boundary[] = []
  for (const m of lower.matchAll(ADD_VERBS)) out.push({ index: m.index ?? 0, kind: 'add' })
  for (const m of lower.matchAll(QUERY_TASKS_RE)) out.push({ index: m.index ?? 0, kind: 'queryTasks' })
  for (const m of lower.matchAll(QUERY_AGENDA_RE)) out.push({ index: m.index ?? 0, kind: 'queryAgenda' })
  for (const m of lower.matchAll(QUERY_SHOPPING_RE)) out.push({ index: m.index ?? 0, kind: 'queryShopping' })
  for (const m of lower.matchAll(QUERY_EXPIRING_RE)) out.push({ index: m.index ?? 0, kind: 'queryExpiring' })
  for (const m of lower.matchAll(QUERY_MONTH_TOTAL_RE)) out.push({ index: m.index ?? 0, kind: 'queryMonthTotal' })
  for (const m of lower.matchAll(QUERY_OPEN_TASKS_RE)) out.push({ index: m.index ?? 0, kind: 'queryOpenTasks' })
  for (const m of lower.matchAll(OBJECT_NOUN_RE)) {
    // Solo se a inizio segmento (fine frase): evita di spezzare le aggiunte normali.
    const before = lower.slice(Math.max(0, (m.index ?? 0) - 3), m.index ?? 0)
    if ((m.index ?? 0) === 0 || /\b(e|and|y|,|poi|then)\.? ?$/i.test(before) || before.trim() === '') {
      out.push({ index: m.index ?? 0, kind: 'add' })
    }
  }
  for (const m of lower.matchAll(NAVIGATE_RE)) {
    const keyword = Object.keys(ROUTE_BY_KEYWORD).find((k) =>
      new RegExp(`(?<![\\p{L}])${escapeRegExp(k)}(?![\\p{L}])`, 'iu').test(m[0].toLowerCase()),
    )
    if (keyword) out.push({ index: m.index ?? 0, kind: 'navigate', route: ROUTE_BY_KEYWORD[keyword] })
  }
  out.sort((a, b) => a.index - b.index)
  const deduped = out.filter((b, i) => i === 0 || b.index > out[i - 1].index)
  // Un secondo verbo d'aggiunta poco dopo una parola-oggetto ("crea task
  // comprare…", "segna un promemoria…comprare…") è il contenuto dello
  // stesso comando, non un comando nuovo.
  // Niente "spesa/gasto": compaiono in "lista della spesa" e fonderebbero
  // due aggiunte legittime consecutive in una sola.
  const OBJECT_GAP = /\b(task|attività|attivita|compito|evento|promemoria|bolletta|reminder|event|appointment|appuntamento|bill|invoice|activity|tarea|factura|recordatorio|cita)\b/i
  const merged = deduped.filter((b, i) => {
    if (b.kind !== 'add') return true
    const prevAdd = [...deduped.slice(0, i)].reverse().find((x) => x.kind === 'add')
    if (!prevAdd) return true
    if (b.index - prevAdd.index > 90) return true
    return !OBJECT_GAP.test(lower.slice(prevAdd.index, b.index))
  })
  // Un verbo d'aggiunta dentro una frase-interrogazione ("quanto ho speso…")
  // è sintassi della domanda, non un secondo comando — a meno che una
  // congiunzione lo separi davvero ("…e aggiungi latte").
  return merged.filter((b, i) => {
    if (b.kind !== 'add') return true
    const prev = merged[i - 1]
    if (!prev || prev.kind === 'add') return true
    if (b.index - prev.index > 90) return true
    return /\b(e|and|y|poi|then|también|tambien)\s|\s,\s/.test(lower.slice(prev.index, b.index))
  })
}

function stripSegmentPrefix(segment: string): string {
  return segment
    .replace(/^\s*(e|and|y|,|poi|then|también|tambien)\s+/i, '')
    .replace(/^[^a-zàèéìòù0-9]+/i, '')
    .trim()
}

function cleanTitle(raw: string): string {
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/(?<![\p{L}])(oggi|domani|today|tomorrow|hoy|mañana|manana)(?![\p{L}])/giu, ' ')
    .replace(/\btra\s+(uno|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|\d+)\s+(giorni|days|días|dias)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?;:]+$/, '')
  const title = stripLeadingArticles(cleaned.replace(/^(di|del|della|dei|delle|of|de)\s+/i, ''))
  return title.charAt(0).toUpperCase() + title.slice(1)
}

function parseAddSegment(rawSegment: string, todayISO: string): VoiceAction {
  const segment = rawSegment
    .replace(/^(aggiungi|aggiungere|add|añade|agrega|metti|mettere|put|inserisci|inserire|registra|registrare|crea|creare|create|compra|comprare|prendi|prendere|segna|segnare|speso|pagato|ricordami|ricorda)\b[\s:]*/i, '')
    .trim()
  // La classificazione guarda anche il verbo originale ("ho speso…").
  const lower = rawSegment.toLowerCase()

  // Evento/promemoria: parola-oggetto evento/promemoria, oppure "ricordami"
  // con un quando esplicito (data/ora/domani/giorno). "Ricordami di fare X"
  // senza quando è un task per oggi, non un evento.
  const remindTest = /(?<![\p{L}])(ricordami|ricorda|remind me|recuérdame|recuerdame)(?![\p{L}])/iu.test(lower)
  const hasWhen =
    parseTimeOfDay(lower) !== undefined ||
    parseExplicitDate(lower, todayISO) !== undefined ||
    /\b(domani|tomorrow|mañana|manana)\b|tra\s+\S+\s+(giorni|days|días|dias)\b/i.test(lower) ||
    Object.keys(WEEKDAYS).some((w) => new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, 'iu').test(lower))
  const isEvent = EVENT_WORDS.test(lower) || (remindTest && hasWhen)
  if (isEvent && !TASK_WORDS.test(lower)) {
    const date = parseTaskDate(lower, todayISO)
    const time = parseTimeOfDay(lower)
    let title = segment
      .replace(EVENT_WORDS, ' ')
      .replace(/\b(alle|ore|at|a las|a la)\s+(\d{1,2}([:.]\d{2})?|[a-zàèéìòù]+)\b/gi, ' ')
      .replace(/\b\d{1,2}[/.\-]\d{1,2}([/.\-]\d{2,4})?\b/g, ' ')
    const textualDate = new RegExp(`(?<![\\p{L}\\d])(\\d{1,2})\\s+(${MONTH_RE})(?![\\p{L}])\\s*(\\d{4})?`, 'giu')
    title = title.replace(textualDate, ' ')
    title = cleanTitle(title)
    if (title) return { kind: 'addEvent', title, date, ...(time ? { time } : {}) }
  }

  if (TASK_WORDS.test(lower) || (remindTest && !isEvent)) {
    const date = parseTaskDate(lower, todayISO)
    let title = segment.replace(TASK_WORDS, ' ')
    title = cleanTitle(title)
    for (const weekday of Object.keys(WEEKDAYS)) {
      title = title.replace(new RegExp(`(?<![\\p{L}])${weekday}(?![\\p{L}])`, 'iu'), ' ').trim()
    }
    if (title) return { kind: 'addTask', title, date }
  }

  const amountFound = findAmount(segment)
  const isExpense =
    EXPENSE_WORDS.test(lower) ||
    (amountFound !== undefined &&
      !/\blista\b/.test(lower) &&
      /\b(spesa|speso|pagato|pagare|gasto|factura|bolletta)\b/i.test(lower))
  if (isExpense && amountFound) {
    let title = segment
      .replace(amountFound.matched, ' ')
      .replace(/\b(da pagare|to pay|por pagar)\b/gi, ' ')
      .replace(/\s+(entro|scade|due|vencimiento|pagar antes)\b.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    title = stripLeadingArticles(title.replace(/^(per|di|del|della)\s+/i, ''))
    if (!title) title = 'Spesa'
    const wantsDue =
      /\b(da pagare|scade|entro|due|vencimiento|pagar antes)\b/i.test(lower) ||
      parseExplicitDate(lower, todayISO) !== undefined
    const dueDate = wantsDue ? parseTaskDate(lower, todayISO) : undefined
    return {
      kind: 'addExpense',
      title: title.charAt(0).toUpperCase() + title.slice(1),
      amount: amountFound.amount,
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

  // Forme senza verbo d'ordine: "mi manca il latte", "me falta la leche".
  const manca =
    clean.match(/^mi\s+(manca|mancano)\s+(.+)$/i) ??
    clean.match(/^me\s+(falta|faltan)\s+(.+)$/i) ??
    clean.match(/^i\s+need\s+(.+)$/i)
  if (manca) {
    const items = parseItemList(manca[manca.length - 1])
    if (items.length > 0) return [{ kind: 'addShopping', items }]
  }
  if (!/\b(aggiungi|add|añade|agrega|compra|prendi)\b/.test(lower)) {
    const suffix = clean.match(/^(.+?)\s+(alla lista(?: della spesa)?|in lista|to the (?:shopping )?list|a la lista(?: de la compra)?)\b/i)
    // "vai alla lista" è navigazione, non un prodotto di nome "vai".
    const loneNavVerb = /^(vai|apri|portami|go|open|ve|abre)$/i.test(suffix?.[1].trim() ?? '')
    if (suffix && !loneNavVerb) {
      const items = parseItemList(suffix[1])
      if (items.length > 0) return [{ kind: 'addShopping', items }]
    }
  }
  // "non dimenticare il latte" (oggetto) vs "non dimenticare di chiamare…" (task).
  const forget = clean.match(/^non\s+dimenticare\s+(di\s+)?(.+)$/i)
  if (forget) {
    const rest = forget[2].trim()
    const actionVerbs =
      /^(chiamare|comprare|pagare|portare|prendere|buttare|lavare|pulire|fare|andare|prenotare|stampare|consegnare|aggiustare|controllare|verificare|compra|chiama|paga|porta|lava|pulisci|fa'|vai|prenota|stampa|controlla)/i
    if (actionVerbs.test(rest) || forget[1]) {
      return [{ kind: 'addTask', title: cleanTitle(rest), date: parseTaskDate(rest.toLowerCase(), todayISO) }]
    }
    const items = parseItemList(rest)
    if (items.length > 0) return [{ kind: 'addShopping', items }]
  }

  const boundaries = collectBoundaries(lower)
  if (boundaries.length === 0) return [{ kind: 'unknown' }]

  const actions: VoiceAction[] = []
  for (let i = 0; i < boundaries.length; i++) {
    const boundary = boundaries[i]
    const end = i + 1 < boundaries.length ? boundaries[i + 1].index : clean.length
    const segment = stripSegmentPrefix(clean.slice(boundary.index, end))
    switch (boundary.kind) {
      case 'queryTasks':
        actions.push({ kind: 'queryTasksToday' })
        break
      case 'queryAgenda':
        actions.push({ kind: 'queryAgendaToday' })
        break
      case 'queryShopping':
        actions.push({ kind: 'queryShoppingList' })
        break
      case 'queryExpiring':
        actions.push({ kind: 'queryExpiring' })
        break
      case 'queryMonthTotal':
        actions.push({ kind: 'queryMonthTotal' })
        break
      case 'queryOpenTasks':
        actions.push({ kind: 'queryOpenTasks' })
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
