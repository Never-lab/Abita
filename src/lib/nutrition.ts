import type { PantryItem } from './pb'

export interface FoodGroup {
  id: string
  label: string
  icon: string
  /** Nome con cui proporre l'acquisto in spesa quando il gruppo manca */
  shoppingName: string
}

export const FOOD_GROUPS: FoodGroup[] = [
  { id: 'verdura', label: 'Verdura', icon: '🥦', shoppingName: 'Verdura fresca' },
  { id: 'frutta', label: 'Frutta', icon: '🍎', shoppingName: 'Frutta fresca' },
  { id: 'cereali', label: 'Cereali', icon: '🌾', shoppingName: 'Pane, pasta e cereali' },
  { id: 'proteine', label: 'Proteine', icon: '🍗', shoppingName: 'Carne, pesce, uova o legumi' },
  { id: 'latticini', label: 'Latticini', icon: '🥛', shoppingName: 'Latte e latticini' },
  { id: 'grassi', label: 'Grassi e oli', icon: '🫒', shoppingName: 'Olio e grassi' },
  { id: 'dolci', label: 'Dolci', icon: '🍫', shoppingName: 'Dolci' },
  { id: 'bevande', label: 'Bevande', icon: '🧃', shoppingName: 'Bevande' },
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
    keywords: ['frutta', 'mela', 'pera', 'banana', 'arancia', 'kiwi', 'pesca', 'albicocc', 'uva', 'fragol', 'ananas', 'mango', 'limon', 'melone', 'cilieg'],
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

export interface ShelfLifeHint {
  days: number
  label: string
}

/**
 * Durata tipica indicativa per gruppo alimentare, usata SOLO come suggerimento
 * rapido nel modulo (chip "+7 giorni" ecc.): la scadenza vera è quella stampata
 * sulla confezione — per i freschi vale sempre quella.
 */
export const SHELF_LIFE_HINTS: Record<string, ShelfLifeHint> = {
  verdura: { days: 7, label: 'le verdure fresche durano circa una settimana' },
  frutta: { days: 7, label: 'la frutta fresca dura circa una settimana' },
  latticini: { days: 14, label: 'i latticini freschi durano circa due settimane (l’UHT dura mesi: guarda l’etichetta)' },
  proteine: { days: 5, label: 'carne e pesce freschi pochi giorni, le conserve mesi: guarda bene l’etichetta' },
  cereali: { days: 180, label: 'le confezioni secche durano mesi' },
  grassi: { days: 270, label: 'oli e grassi già aperti durano mesi' },
  dolci: { days: 180, label: 'i dolci confezionati durano mesi' },
  bevande: { days: 180, label: 'le bevande chiuse durano mesi' },
}

export function shelfLifeHint(groupId?: string): ShelfLifeHint | undefined {
  return groupId ? SHELF_LIFE_HINTS[groupId] : undefined
}

export function chipLabel(days: number): string {
  if (days === 7) return '+7 giorni'
  if (days === 30) return '+30 giorni'
  if (days === 90) return '+90 giorni'
  if (days === 180) return '+6 mesi'
  if (days === 270) return '+9 mesi'
  if (days === 365) return '+1 anno'
  return `+${days} giorni`
}

/** Gruppo suggerito lato spesa: dal gruppo alimentare al reparto del supermercato. */
export const GROUP_TO_CATEGORY_NAME: Record<string, string> = {
  verdura: 'Ortofrutta',
  frutta: 'Ortofrutta',
  cereali: 'Dispensa',
  proteine: 'Carne e pesce',
  latticini: 'Latticini e uova',
  grassi: 'Dispensa',
  dolci: 'Dispensa',
  bevande: 'Bevande',
}

export interface Coverage {
  counts: Record<string, number>
  missing: FoodGroup[]
  present: FoodGroup[]
}

export function computeCoverage(items: PantryItem[]): Coverage {
  const counts: Record<string, number> = {}
  for (const g of FOOD_GROUPS) counts[g.id] = 0
  for (const item of items) {
    const group = item.food_group || mapFoodGroup({ name: item.name })
    if (group && counts[group] !== undefined) counts[group]++
  }
  return {
    counts,
    missing: FOOD_GROUPS.filter((g) => counts[g.id] === 0),
    present: FOOD_GROUPS.filter((g) => counts[g.id] > 0),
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
