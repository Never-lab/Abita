import type { PantryItem } from './pb'

export interface FoodGroup {
  id: string
  icon: string
}

// Etichette e nome "da spesa" vivono nei dizionari YAML (groups.<id>.label /
// groups.<id>.shoppingName), così cambiano con la lingua dell'interfaccia.
export const FOOD_GROUPS: FoodGroup[] = [
  { id: 'verdura', icon: '🥦' },
  { id: 'frutta', icon: '🍎' },
  { id: 'cereali', icon: '🌾' },
  { id: 'proteine', icon: '🍗' },
  { id: 'latticini', icon: '🥛' },
  { id: 'grassi', icon: '🫒' },
  { id: 'dolci', icon: '🍫' },
  { id: 'bevande', icon: '🧃' },
]

export const groupById = (id?: string): FoodGroup | undefined =>
  FOOD_GROUPS.find((g) => g.id === id)

interface Rule {
  group: string
  tags: string[]
  keywords: string[]
}

// L'ordine conta: una cioccolata ha tag "milk" ma deve finire nei dolci, ecc.
const RULES: Rule[] = [
  {
    group: 'dolci',
    tags: ['dessert', 'sweet', 'chocolate', 'confection', 'biscuit', 'cake', 'ice-cream', 'spread', 'candy'],
    keywords: ['cioccolat', 'biscott', 'merendin', 'caramell', 'torta', 'gelato', 'miele', 'zucchero', 'dolce', 'nutella', 'marmellata'],
  },
  {
    group: 'latticini',
    tags: ['cheese', 'milk', 'yogurt', 'butter', 'dairy'],
    keywords: ['latte', 'yogurt', 'formaggio', 'mozzarella', 'parmigiano', 'grana', 'burro', 'panna', 'ricotta', 'mascarpone', 'caciotta'],
  },
  {
    group: 'bevande',
    tags: ['beverage', 'drink', 'juice', 'tea', 'coffee', 'soda', 'beer', 'wine'],
    keywords: ['succo', 'caffè', 'caffe', 'acqua', 'birra', 'vino', 'bibita', 'spremuta'],
  },
  {
    group: 'grassi',
    tags: ['olive-oil', 'vegetal-oil', 'oil', 'nuts', 'seeds'],
    keywords: ['olio', 'mandorl', 'noci', 'nocciole', 'semi di', 'avocado', 'arachidi'],
  },
  {
    group: 'frutta',
    tags: ['fruit'],
    keywords: ['frutt', 'mela', 'pera', 'banana', 'arancia', 'kiwi', 'pesca', 'albicocc', 'uva', 'fragol', 'ananas', 'mango', 'limon', 'melone', 'cilieg'],
  },
  {
    group: 'verdura',
    tags: ['vegetab', 'salad'],
    keywords: ['verdura', 'insalat', 'carot', 'spinac', 'zucchin', 'cavol', 'melanzan', 'peperon', 'pomodor', 'cipoll', 'patat', 'zucca', 'broccol', 'pisell', 'fungh'],
  },
  {
    group: 'proteine',
    tags: ['meat', 'fish', 'egg', 'legume', 'bean', 'lentil', 'chickpea', 'tofu', 'seafood', 'poultry'],
    keywords: ['carne', 'pollo', 'manzo', 'maiale', 'prosciutto', 'pesce', 'tonno', 'salmone', 'merluzzo', 'uova', 'fagiol', 'lenticch', 'ceci', 'tofu', 'wurstel', 'salsiccia', 'legumi'],
  },
  {
    group: 'cereali',
    tags: ['cereal', 'pasta', 'rice', 'bread', 'flour', 'oat'],
    keywords: ['pasta', 'riso', 'pane', 'farina', 'fiocchi', 'couscous', 'orzo', 'avena', 'grano', 'farro', 'fette biscottate'],
  },
]

/**
 * Classifica un prodotto in un gruppo alimentare usando i tag OpenFoodFacts
 * (se disponibili) e parole chiave sul nome. Ritorna '' se non classificabile.
 */
export function mapFoodGroup(input: {
  categoriesTags?: string[]
  name?: string
}): string {
  const tags = (input.categoriesTags ?? []).map((t) => t.toLowerCase())
  const name = (input.name ?? '').toLowerCase()
  for (const rule of RULES) {
    if (tags.some((t) => rule.tags.some((substr) => t.includes(substr)))) return rule.group
    if (rule.keywords.some((k) => name.includes(k))) return rule.group
  }
  return ''
}

/**
 * Durata tipica indicativa in giorni per gruppo alimentare, usata SOLO come
 * suggerimento rapido nel modulo (chip "+7 giorni" ecc.): la scadenza vera è
 * quella stampata sulla confezione — per i freschi vale sempre quella.
 * I testi esplicativi vivono nei dizionari YAML (shelfHints.<gruppo>).
 */
export const SHELF_LIFE_DAYS: Record<string, number> = {
  verdura: 7,
  frutta: 7,
  latticini: 14,
  proteine: 5,
  cereali: 180,
  grassi: 270,
  dolci: 180,
  bevande: 180,
}

export function shelfLifeDays(groupId?: string): number | undefined {
  return groupId ? SHELF_LIFE_DAYS[groupId] : undefined
}

/** Gruppo suggerito lato spesa: dal gruppo alimentare al reparto del supermercato. */
export const GROUP_TO_CATEGORY_NAME: Record<string, string> = {
  verdura: 'produce',
  frutta: 'produce',
  cereali: 'pantry',
  proteine: 'meat',
  latticini: 'dairy',
  grassi: 'pantry',
  dolci: 'pantry',
  bevande: 'drinks',
}

export interface RoleAssignment {
  group: string
  weight: number
}

export interface ProductSignals {
  categoriesTags?: string[]
  pnns1?: string
  pnns2?: string
  name?: string
  nutriments?: Record<string, number>
  nutriscore?: string
}

export type QualityLevel = 'good' | 'mixed' | 'poor' | 'unknown'

function signalNum(nutriments: Record<string, number> | undefined, keys: string[]) {
  if (!nutriments) return undefined
  for (const k of keys) {
    const v = nutriments[k]
    if (typeof v === 'number' && Number.isFinite(v)) return v
  }
  return undefined
}

/**
 * Valutazione qualitativa semplice e spiegabile dai dati di etichetta:
 * Nutri-Score se presente, altrimenti soglie pubbliche per 100g
 * (fibre ≥6g e zuccheri ≤15g = buono; zuccheri >22.5g = scarso).
 */
export function assessQuality(s: ProductSignals): QualityLevel {
  const grade = s.nutriscore?.trim().toLowerCase()
  if (grade === 'a' || grade === 'b') return 'good'
  if (grade === 'd' || grade === 'e') return 'poor'
  const fiber = signalNum(s.nutriments, ['fiber_100g'])
  const sugars = signalNum(s.nutriments, ['sugars_100g'])
  const proteins = signalNum(s.nutriments, ['proteins_100g'])
  if (fiber !== undefined && sugars !== undefined && fiber >= 6 && sugars <= 15) return 'good'
  if (sugars !== undefined && sugars <= 5 && ((fiber ?? 0) >= 3 || (proteins ?? 0) >= 5)) {
    return 'good'
  }
  if (grade === 'c') return 'mixed'
  if (sugars !== undefined && sugars > 22.5) return 'poor'
  if (fiber !== undefined || sugars !== undefined || proteins !== undefined) return 'mixed'
  return 'unknown'
}

/**
 * Classificazione a ruoli multipli: un prodotto può contribuire a più gruppi
 * (una barretta ai frutti rossi è cereale E frutta, ma resta uno snack
 * zuccherato). Segnali: tassonomia PNNS2 (autoritaria), PNNS1, tag,
 * nutrienti per 100g, parole chiave sul nome. Peso 1 = ruolo primario,
 * 0.5–0.9 = secondario. Il ruolo dolci viene declassato a 0.4 quando la
 * qualità complessiva è buona (es. snack alla frutta senza zuccheri aggiunti).
 */
export function classifyProduct(s: ProductSignals): RoleAssignment[] {
  const tags = [...(s.categoriesTags ?? [])].join(' ').toLowerCase()
  const p1 = (s.pnns1 ?? '').toLowerCase()
  const p2 = (s.pnns2 ?? '').toLowerCase()
  const name = (s.name ?? '').toLowerCase()
  const sugars = signalNum(s.nutriments, ['sugars_100g'])
  const proteins = signalNum(s.nutriments, ['proteins_100g'])
  const fiber = signalNum(s.nutriments, ['fiber_100g'])

  const weights = new Map<string, number>()
  const add = (group: string, weight: number) => {
    if (weight > (weights.get(group) ?? 0)) weights.set(group, weight)
  }
  const has = (subs: string[]) => subs.some((x) => tags.includes(x) || p1.includes(x) || p2.includes(x))

  // PNNS (tassonomia Open Food Facts)
  if (p2.includes('fruit')) add('frutta', 1)
  if (p2.includes('vegetable')) add('verdura', 1)
  if (p1.includes('starchy')) add('cereali', 1)
  if (['bread', 'pasta', 'rice', 'cereal', 'flour', 'breakfast'].some((x) => p2.includes(x))) {
    add('cereali', 0.9)
  }
  if (p1.includes('protein')) add('proteine', 1)
  if (['meat', 'fish', 'egg', 'legume', 'bean', 'lentil', 'chickpea', 'tofu', 'seafood'].some((x) => p2.includes(x))) {
    add('proteine', 0.9)
  }
  if (p1.includes('dairy')) add('latticini', 1)
  if (['milk', 'cheese', 'yogurt', 'butter'].some((x) => p2.includes(x))) add('latticini', 0.9)
  if (p1.includes('fat')) add('grassi', 1)
  if (['olive oil', 'oil', 'nuts', 'seeds'].some((x) => p2.includes(x)) && !p2.includes('donut')) {
    add('grassi', 0.9)
  }
  if (p1.includes('sugary')) add('dolci', 1)
  if (['biscuit', 'cake', 'dessert', 'chocolate', 'sweet', 'spread', 'confection'].some((x) => p2.includes(x))) {
    add('dolci', 0.9)
  }
  if (p1.includes('drink') || p1.includes('beverage')) add('bevande', 1)

  // Tag Open Food Facts (en:...)
  if (has(['en:fruits', 'en:fruit-'])) add('frutta', 0.8)
  if (has(['en:vegetables', 'en:vegetable', 'en:salads'])) add('verdura', 0.8)
  if (has(['en:cereals', 'en:cereal-', 'en:pasta', 'en:rice', 'en:bread', 'en:flour', 'en:oats'])) {
    add('cereali', 0.8)
  }
  if (has(['en:meats', 'en:fish', 'en:eggs', 'en:legumes', 'en:beans', 'en:lentils', 'en:chickpeas', 'en:tofu', 'en:seafood'])) {
    add('proteine', 0.8)
  }
  if (has(['en:cheeses', 'en:milks', 'en:yogurts', 'en:dairy', 'en:butter'])) add('latticini', 0.8)
  if (has(['en:olive-oils', 'en:vegetal-oils', 'en:nuts', 'en:seeds', 'nut-butters'])) add('grassi', 0.8)
  if (has(['en:desserts', 'en:sweet-snacks', 'en:chocolates', 'en:confectionary', 'en:biscuits', 'en:cakes', 'en:ice-creams', 'en:sweet-spreads'])) {
    add('dolci', 0.8)
  }
  if (has(['en:beverages', 'en:drinks', 'en:juices', 'en:teas', 'en:coffees'])) add('bevande', 0.8)

  // Parole chiave sul nome (prodotti manuali o senza tag ricchi)
  for (const rule of RULES) {
    if (rule.group === 'dolci') continue
    if (rule.keywords.some((k) => name.includes(k))) add(rule.group, 0.6)
  }
  const dolciRule = RULES.find((r) => r.group === 'dolci')
  if (dolciRule && dolciRule.keywords.some((k) => name.includes(k))) {
    if (sugars === undefined || sugars >= 10) add('dolci', 0.7)
  }

  // Segnali dai nutrienti per 100g
  if (sugars !== undefined && sugars > 22.5) add('dolci', 0.9)
  if (proteins !== undefined && proteins >= 10) add('proteine', 0.6)
  if (fiber !== undefined && fiber >= 3 && weights.has('cereali')) {
    add('cereali', Math.max(weights.get('cereali') ?? 0, 0.7))
  }

  // Un dolce di buona qualità pesa meno come "dolci" nella copertura
  if (assessQuality(s) === 'good' && weights.has('dolci')) {
    weights.set('dolci', Math.min(weights.get('dolci') ?? 0, 0.4))
  }

  if (weights.size === 0) {
    const fallback = mapFoodGroup({ name: s.name })
    if (fallback) weights.set(fallback, 1)
  }

  return [...weights.entries()]
    .map(([group, weight]) => ({ group, weight }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
}

/**
 * Ruoli da usare per un prodotto: se ci sono segnali ricchi (tag/PNNS o
 * nutrienti) si ricalcolano con l'algoritmo corrente — così i miglioramenti
 * della classificazione si applicano anche ai prodotti salvati prima.
 * Senza segnali si usano i ruoli salvati (o il fallback per nome).
 */
export function rolesForSignals(
  s: ProductSignals & { roles?: RoleAssignment[] },
): RoleAssignment[] {
  // PocketBase restituisce null (non undefined) per i JSON vuoti: != null copre entrambi.
  const hasSignals =
    (s.nutriments != null && Object.keys(s.nutriments).length > 0) ||
    (Array.isArray(s.categoriesTags) && s.categoriesTags.length > 0) ||
    !!s.pnns2
  if (hasSignals) return classifyProduct(s)
  if (s.roles && s.roles.length > 0) return s.roles
  return classifyProduct(s)
}

export interface CoverageGroup {
  group: FoodGroup
  count: number
  goodCount: number
  poorCount: number
  examples: string[]
  status: 'good' | 'present' | 'missing'
  /** Media per 100g sui prodotti del gruppo con etichetta (undefined se nessuno). */
  avgFiber?: number
  avgSalt?: number
}

export interface Coverage {
  counts: Record<string, number>
  missing: FoodGroup[]
  present: FoodGroup[]
  groups: CoverageGroup[]
}

const QUALITY_RANK: Record<QualityLevel, number> = {
  good: 0,
  mixed: 1,
  unknown: 2,
  poor: 3,
}

export function computeCoverage(items: PantryItem[]): Coverage {
  const perGroup = new Map(
    FOOD_GROUPS.map((g) => [
      g.id,
      {
        group: g,
        count: 0,
        goodCount: 0,
        poorCount: 0,
        entries: [] as Array<{
          name: string
          quality: QualityLevel
          weight: number
          fiber?: number
          salt?: number
        }>,
      },
    ]),
  )
  for (const item of items) {
    const roles = rolesForSignals({
      roles: item.roles,
      name: item.name,
      nutriments: item.nutriments,
      nutriscore: item.nutriscore,
    })
    const quality = assessQuality({ nutriments: item.nutriments, nutriscore: item.nutriscore })
    for (const role of roles) {
      if (role.weight < 0.5) continue
      const entry = perGroup.get(role.group)
      if (!entry) continue
      entry.count++
      if (quality === 'good') entry.goodCount++
      if (quality === 'poor') entry.poorCount++
      entry.entries.push({
        name: item.name,
        quality,
        weight: role.weight,
        fiber: signalNum(item.nutriments, ['fiber_100g']),
        salt: signalNum(item.nutriments, ['salt_100g']),
      })
    }
  }
  const groups: CoverageGroup[] = FOOD_GROUPS.map((g) => {
    const entry = perGroup.get(g.id)!
    const examples = [...entry.entries]
      .sort(
        (a, b) =>
          QUALITY_RANK[a.quality] - QUALITY_RANK[b.quality] || b.weight - a.weight,
      )
      .slice(0, 3)
      .map((e) => e.name)
    const avgOf = (pick: (e: (typeof entry.entries)[number]) => number | undefined) => {
      const values = entry.entries.map(pick).filter((v): v is number => v !== undefined)
      if (values.length === 0) return undefined
      return Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10
    }
    return {
      group: g,
      count: entry.count,
      goodCount: entry.goodCount,
      poorCount: entry.poorCount,
      examples,
      status: entry.count === 0 ? 'missing' : entry.goodCount > 0 ? 'good' : 'present',
      avgFiber: avgOf((e) => e.fiber),
      avgSalt: avgOf((e) => e.salt),
    }
  })
  const counts: Record<string, number> = {}
  for (const g of groups) counts[g.group.id] = g.count
  return {
    counts,
    groups,
    missing: groups.filter((g) => g.status === 'missing').map((g) => g.group),
    present: groups.filter((g) => g.count > 0).map((g) => g.group),
  }
}

function numFrom(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === 'number' && Number.isFinite(v)) return v
  }
  return undefined
}

function gramsOf(item: PantryItem): number | undefined {
  const qty = item.quantity
  if (!qty || qty <= 0) return undefined
  const unit = (item.unit ?? '').trim().toLowerCase()
  if (unit === 'g' || unit === 'grammi') return qty
  if (unit === 'kg') return qty * 1000
  if (unit === 'ml') return qty
  if (unit === 'cl') return qty * 10
  if (unit === 'l' || unit === 'lt') return qty * 1000
  return undefined
}

export interface NutritionTotals {
  kcal: number
  proteinG: number
  counted: number
}

/**
 * Stima indicativa delle scorte energetiche/proteiche in dispensa:
 * nutrienti per 100g (etichetta) × quantità del prodotto.
 * Conta solo i prodotti con etichetta valida e quantità in peso/volume.
 */
export function estimateTotals(items: PantryItem[]): NutritionTotals {
  let kcal = 0
  let proteinG = 0
  let counted = 0
  for (const item of items) {
    const nutriments = item.nutriments as Record<string, unknown> | undefined
    if (!nutriments || typeof nutriments !== 'object') continue
    const grams = gramsOf(item)
    if (!grams) continue
    let kcal100 = numFrom(nutriments, ['energy-kcal_100g', 'energy-kcal-value'])
    if (kcal100 === undefined) {
      const kj = numFrom(nutriments, ['energy_100g', 'energy'])
      if (kj !== undefined) kcal100 = kj / 4.184
    }
    const protein100 = numFrom(nutriments, ['proteins_100g', 'proteins'])
    if (kcal100 === undefined && protein100 === undefined) continue
    if (kcal100 !== undefined) kcal += (kcal100 / 100) * grams
    if (protein100 !== undefined) proteinG += (protein100 / 100) * grams
    counted++
  }
  return { kcal: Math.round(kcal), proteinG: Math.round(proteinG), counted }
}

export function kcalPer100g(item: PantryItem): number | undefined {
  const nutriments = item.nutriments as Record<string, unknown> | undefined
  if (!nutriments || typeof nutriments !== 'object') return undefined
  let v = numFrom(nutriments, ['energy-kcal_100g'])
  if (v === undefined) {
    const kj = numFrom(nutriments, ['energy_100g'])
    if (kj !== undefined) v = kj / 4.184
  }
  return v !== undefined ? Math.round(v) : undefined
}
