/**
 * Estrazione "best effort" di supermercato e validità dal testo di un
 * volantino (PDF con livello di testo). Euristica dichiarata: i valori
 * trovati precompilano il modulo e l'utente li conferma/corregge prima
 * del salvataggio. Date supportate: numeriche (12/12/2026, 12-12-26),
 * testuali italiane ("dal 12 dicembre al 24 dicembre 2026", "12 - 24
 * dicembre", "valido fino al 24 dicembre").
 */

export interface FlyerInfo {
  supermarket?: string
  validFrom?: string
  validUntil?: string
}

const MONTHS: Record<string, number> = {
  gennaio: 1,
  febbraio: 2,
  marzo: 3,
  aprile: 4,
  maggio: 5,
  giugno: 6,
  luglio: 7,
  agosto: 8,
  settembre: 9,
  ottobre: 10,
  novembre: 11,
  dicembre: 12,
  gen: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mag: 5,
  giu: 6,
  lug: 7,
  ago: 8,
  set: 9,
  ott: 10,
  nov: 11,
  dic: 12,
}
const MONTH_RE = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join('|')

const CHAINS = [
  'Penny Market',
  'Esselunga',
  'Carrefour',
  'Eurospin',
  'Interspar',
  'Tigros',
  'Famila',
  'Despar',
  'Conad',
  'Coop',
  'Lidl',
  'Aldi',
  'Penny',
  'Selex',
  'Crai',
  'Sigma',
  'Auchan',
  'Iper',
  'MD',
]

export function detectSupermarket(cleanText: string): string | undefined {
  const lower = ` ${cleanText.toLowerCase()} `
  let best: { name: string; index: number } | undefined
  for (const chain of CHAINS) {
    const needle = ` ${chain.toLowerCase()} `
    const idx = lower.indexOf(needle)
    if (idx >= 0 && (!best || idx < best.index || (idx === best.index && chain.length > best.name.length))) {
      best = { name: chain, index: idx }
    }
  }
  return best?.name
}

function isoDate(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return undefined
  const mm = String(m).padStart(2, '0')
  const dd = String(d).padStart(2, '0')
  return `${y}-${mm}-${dd}`
}

function parseYear(raw?: string): number | undefined {
  if (!raw) return undefined
  const n = Number(raw)
  if (!Number.isFinite(n)) return undefined
  if (raw.length <= 2) return n <= 69 ? 2000 + n : 1900 + n
  return n
}

interface Candidate {
  from?: string
  until?: string
  index: number
  score: number
}

function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1)
  dt.setDate(dt.getDate() + days)
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${dt.getFullYear()}-${mm}-${dd}`
}

function plausiblePair(from: string, until: string, today: string): boolean {
  if (from > until) return false
  const spanDays = Math.round(
    (new Date(until).getTime() - new Date(from).getTime()) / 86400000,
  )
  if (spanDays > 120) return false
  // Finestra generosa intorno a oggi: volantini recenti o in arrivo.
  return until >= addDaysISO(today, -90) && until <= addDaysISO(today, 370)
}

function plausibleSingle(iso: string, today: string): boolean {
  return iso >= addDaysISO(today, -90) && iso <= addDaysISO(today, 370)
}

function contextScore(clean: string, index: number): number {
  const before = clean.slice(Math.max(0, index - 60), index).toLowerCase()
  let score = 0
  if (/\b(dal|dalla|fino|entro|valid[oa]|offert\w*|promoz\w*)\b/.test(before)) score += 3
  if (index < 1500) score += 2
  return score
}

function resolvePairYears(
  d1: number,
  m1: number,
  y1: number | undefined,
  d2: number,
  m2: number,
  y2: number | undefined,
  today: string,
): { from: string; until: string } | undefined {
  const thisYear = Number(today.slice(0, 4))
  let startYear = y1 ?? thisYear
  let endYear = y2 ?? thisYear
  if (y1 === undefined && y2 !== undefined && m1 > m2) startYear = endYear - 1
  if (y2 === undefined && y1 !== undefined && m2 < m1) endYear = startYear + 1
  if (y1 === undefined && y2 === undefined && m1 > m2) {
    // Es. "28 dicembre - 6 gennaio" letto a gennaio: inizio anno prima.
    const endThisYear = isoDate(thisYear, m2, d2)
    if (endThisYear && endThisYear < fromDaysAgo(today, 60)) {
      startYear = thisYear - 1
    } else if (m1 === 12 && m2 === 1) {
      startYear = thisYear - 1
      endYear = thisYear
    }
  }
  const from = isoDate(startYear, m1, d1)
  const until = isoDate(endYear, m2, d2)
  if (!from || !until) return undefined
  if (from > until) {
    // Unico aggiustamento sensato: l'inizio appartiene all'anno precedente.
    const shifted = isoDate(startYear - 1, m1, d1)
    if (shifted && shifted <= until) return { from: shifted, until }
    return undefined
  }
  return { from, until }
}

function fromDaysAgo(today: string, days: number): string {
  return addDaysISO(today, -days)
}

export function extractFlyerInfo(text: string): FlyerInfo {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return {}
  const today = (() => {
    const now = new Date()
    return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate()) ?? ''
  })()

  const candidates: Candidate[] = []
  const pushPair = (index: number, pair?: { from: string; until: string }) => {
    if (pair && plausiblePair(pair.from, pair.until, today)) {
      candidates.push({ from: pair.from, until: pair.until, index, score: contextScore(clean, index) })
    }
  }

  // 1) Intervalli testuali completi: "12 dicembre 2026 - 24 dicembre 2026",
  //    "dal 12 dicembre al 24 dicembre 2026" (anno solo sulla seconda data).
  const fullTextual = new RegExp(
    `(\\d{1,2})\\s+(${MONTH_RE})\\.?\\s+(\\d{4})?\\s*(?:-|–|—|a|al|fino\\s+al|e)\\s*(\\d{1,2})\\s+(${MONTH_RE})\\.?\\s*(\\d{4})?`,
    'gi',
  )
  for (const m of clean.matchAll(fullTextual)) {
    const d1 = Number(m[1])
    const mo1 = MONTHS[m[2].toLowerCase()]
    const d2 = Number(m[4])
    const mo2 = MONTHS[m[5].toLowerCase()]
    if (!mo1 || !mo2) continue
    pushPair(
      m.index ?? 0,
      resolvePairYears(d1, mo1, parseYear(m[3]), d2, mo2, parseYear(m[6]), today),
    )
  }

  // 2) Stesso mese testuale: "12 - 24 dicembre 2026", "dal 12 al 24 dicembre".
  const sameMonth = new RegExp(
    `(\\d{1,2})\\s*(?:-|–|—|a|al)\\s*(\\d{1,2})\\s+(${MONTH_RE})\\.?\\s*(\\d{4})?`,
    'gi',
  )
  for (const m of clean.matchAll(sameMonth)) {
    const mo = MONTHS[m[3].toLowerCase()]
    if (!mo) continue
    pushPair(
      m.index ?? 0,
      resolvePairYears(Number(m[1]), mo, parseYear(m[4]), Number(m[2]), mo, parseYear(m[4]), today),
    )
  }

  // 3) Date numeriche accoppiate da un separatore breve: "12/12/2026 - 24/12/2026".
  const numericRe = /(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{4}|\d{2}))?/g
  const found: Array<{ index: number; end: number; d: number; mo: number; y?: number }> = []
  for (const m of clean.matchAll(numericRe)) {
    const d = Number(m[1])
    const mo = Number(m[2])
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue
    found.push({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, d, mo, y: parseYear(m[3]) })
  }
  for (let i = 0; i + 1 < found.length; i++) {
    const a = found[i]
    const b = found[i + 1]
    const gap = clean.slice(a.end, b.index)
    if (gap.length > 30) continue
    if (!/^\W{0,4}(-|–|—|a|al|fino(\s+(al|alla))?|entro(\s+il)?|e)\W{0,4}$/i.test(gap)) continue
    pushPair(
      a.index,
      resolvePairYears(a.d, a.mo, a.y, b.d, b.mo, b.y, today),
    )
  }

  // 4) Inizio numerico scoperto + fine numerica completa: "12 - 24/12/2026".
  const numericSameMonth = /(\d{1,2})\s*(?:-|–|—|a|al)\s*(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{4}|\d{2}))?/g
  for (const m of clean.matchAll(numericSameMonth)) {
    const mo2 = Number(m[3])
    if (mo2 < 1 || mo2 > 12) continue
    const y = parseYear(m[4])
    pushPair(
      m.index ?? 0,
      resolvePairYears(Number(m[1]), mo2, y, Number(m[2]), mo2, y, today),
    )
  }

  candidates.sort((a, b) => b.score - a.score || a.index - b.index)
  const bestPair = candidates[0]

  // 5) Singole date con parola chiave: "fino al …" (fine), "dal …" (inizio).
  const singleUntil: Array<{ iso: string; index: number }> = []
  const singleFrom: Array<{ iso: string; index: number }> = []
  const collectSingles = (
    re: RegExp,
    kind: 'until' | 'from',
  ) => {
    for (const m of clean.matchAll(re)) {
      const day = Number(m[2])
      const month = MONTHS[m[3]?.toLowerCase() ?? ''] ?? Number(m[3])
      if (!month) continue
      const y = parseYear(m[4]) ?? Number(today.slice(0, 4))
      const iso = isoDate(y, month, day)
      if (iso && plausibleSingle(iso, today)) {
        ;(kind === 'until' ? singleUntil : singleFrom).push({ iso, index: m.index ?? 0 })
      }
    }
  }
  collectSingles(
    new RegExp(
      `(fino\\s+al|entro\\s+il|scade\\s+il|valid[oa]\\s+fino\\s+al|fino\\s+alla)\\s+(\\d{1,2})\\s+(${MONTH_RE})\\.?\\s*(\\d{4})?`,
      'gi',
    ),
    'until',
  )
  collectSingles(
    /(fino\s+al|entro\s+il|scade\s+il)\s+(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{4}|\d{2}))?/gi,
    'until',
  )
  collectSingles(
    new RegExp(`(?:^|\\W)(dal|dalla|da)\\s+(\\d{1,2})\\s+(${MONTH_RE})\\.?\\s*(\\d{4})?`, 'gi'),
    'from',
  )
  collectSingles(
    /(?:^|\W)(dal|dalla|da)\s+(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{4}|\d{2}))?/gi,
    'from',
  )

  const info: FlyerInfo = {}
  const supermarket = detectSupermarket(clean)
  if (supermarket) info.supermarket = supermarket
  if (bestPair) {
    info.validFrom = bestPair.from
    info.validUntil = bestPair.until
    return info
  }
  singleUntil.sort((a, b) => a.index - b.index)
  singleFrom.sort((a, b) => a.index - b.index)
  if (singleUntil[0]) info.validUntil = singleUntil[0].iso
  if (singleFrom[0] && (!info.validUntil || singleFrom[0].iso <= info.validUntil)) {
    info.validFrom = singleFrom[0].iso
  }
  return info
}
