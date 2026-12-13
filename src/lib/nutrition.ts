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
