import type { KnownProduct, MealEntry, PantryItem, ShoppingItem } from './pb'
import { mapFoodGroup } from './nutrition'

/**
 * Motore abitudini: dai dati già raccolti (storico acquisti, ingredienti dei
 * pasti passati, prodotti memorizzati) ricava nome, frequenza, ultima volta
 * e gruppo alimentare. Puro e testabile: nessun accesso a rete o stato.
 */

export interface Habit {
  name: string
  count: number
  lastSeen?: string // ISO date (YYYY-MM-DD)
  categoryId?: string
  foodGroup: string
}

export function normalizeProductName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

interface HabitAcc {
  name: string
  count: number
  lastSeen?: string
  categoryId?: string
  foodGroup: string
}

function bump(
  map: Map<string, HabitAcc>,
  name: string,
  opts: { date?: string; categoryId?: string; foodGroup?: string; count?: number } = {},
) {
  const display = name.trim()
  if (!display) return
  const key = normalizeProductName(display)
  const current = map.get(key) ?? {
    name: display,
    count: 0,
    foodGroup: opts.foodGroup || mapFoodGroup({ name: display }),
  }
  current.count += opts.count ?? 1
  current.name = display
  if (opts.categoryId) current.categoryId = opts.categoryId
  if (opts.foodGroup) current.foodGroup = opts.foodGroup
  if (!current.foodGroup) current.foodGroup = mapFoodGroup({ name: display })
  if (opts.date && (!current.lastSeen || opts.date > current.lastSeen)) {
    current.lastSeen = opts.date
  }
  map.set(key, current)
}

export function computeHabits(input: {
  shoppingItems?: ShoppingItem[]
  knownProducts?: KnownProduct[]
  mealEntries?: MealEntry[]
}): Habit[] {
  const map = new Map<string, HabitAcc>()

  // Storico acquisti: solo le voci spuntate come comprate (bought_at valorizzato
  // o status bought) raccontano le abitudini vere.
  for (const item of input.shoppingItems ?? []) {
    if (item.status !== 'bought') continue
    bump(map, item.name, {
      date: item.bought_at ? item.bought_at.slice(0, 10) : undefined,
      categoryId: item.category,
    })
  }
  // Ingredienti dei pasti passati: frequenza d'uso in cucina.
  for (const meal of input.mealEntries ?? []) {
    const date = meal.entry_date ? meal.entry_date.slice(0, 10) : undefined
    for (const ing of meal.ingredients ?? []) {
      bump(map, ing.name, { date })
    }
  }
  // Prodotti memorizzati (scansioni): almeno un utilizzo ciascuno.
  for (const known of input.knownProducts ?? []) {
    bump(map, known.name, {
      categoryId: known.category,
      foodGroup: known.food_group,
    })
  }

  return [...map.values()]
    .map((h) => ({ ...h }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count
      return (b.lastSeen ?? '').localeCompare(a.lastSeen ?? '')
    })
}

function pantryNames(pantryItems: PantryItem[]): Set<string> {
  return new Set(pantryItems.map((p) => normalizeProductName(p.name)))
}

/** Da ricomprare: frequenti (≥2 utilizzi), assenti da dispensa e lista attiva. */
export function suggestRestock(
  habits: Habit[],
  pantryItems: PantryItem[],
  activeShoppingNames: Set<string>,
  limit = 3,
): Habit[] {
  const inPantry = pantryNames(pantryItems)
  return habits
    .filter(
      (h) =>
        h.count >= 2 &&
        !inPantry.has(normalizeProductName(h.name)) &&
        !activeShoppingNames.has(normalizeProductName(h.name)),
    )
    .slice(0, limit)
}

/**
 * Per variare la routine: per ogni gruppo alimentare, il prodotto frequente
 * non in dispensa che non compri da più tempo (o mai riconsiderato).
 * Così la spesa ruota invece di ripetere sempre le stesse cose.
 */
export function suggestVariety(
  habits: Habit[],
  pantryItems: PantryItem[],
  activeShoppingNames: Set<string>,
  excludeNames: Set<string>,
  limit = 2,
): Habit[] {
  const inPantry = pantryNames(pantryItems)
  const byGroup = new Map<string, Habit[]>()
  for (const h of habits) {
    if (!h.foodGroup) continue
    const key = normalizeProductName(h.name)
    if (inPantry.has(key) || activeShoppingNames.has(key) || excludeNames.has(key)) continue
    const list = byGroup.get(h.foodGroup) ?? []
    list.push(h)
    byGroup.set(h.foodGroup, list)
  }
  const picks: Habit[] = []
  const sortedGroups = [...byGroup.entries()].sort((a, b) => {
    const total = (list: Habit[]) => list.reduce((s, h) => s + h.count, 0)
    return total(b[1]) - total(a[1])
  })
  for (const [, candidates] of sortedGroups) {
    if (picks.length >= limit) break
    // Il menorecentemente acquistato del gruppo: rotazione, non ripetizione.
    const candidate = [...candidates].sort((a, b) =>
      (a.lastSeen ?? '0000-01-01').localeCompare(b.lastSeen ?? '0000-01-01'),
    )[0]
    if (candidate) picks.push(candidate)
  }
  return picks
}

export interface MealHistoryEntry {
  title: string
  count: number
  lastMade?: string
}

/** Piatti già cucinati in passato, dal più recente. */
export function mealHistory(mealEntries: MealEntry[]): MealHistoryEntry[] {
  const map = new Map<string, MealHistoryEntry>()
  for (const meal of mealEntries) {
    const display = meal.title.trim()
    if (!display) continue
    const key = normalizeProductName(display)
    const date = meal.entry_date ? meal.entry_date.slice(0, 10) : undefined
    const current = map.get(key) ?? { title: display, count: 0 }
    current.count++
    current.title = display
    if (date && (!current.lastMade || date > current.lastMade)) current.lastMade = date
    map.set(key, current)
  }
  return [...map.values()].sort((a, b) => {
    const byDate = (b.lastMade ?? '').localeCompare(a.lastMade ?? '')
    return byDate !== 0 ? byDate : b.count - a.count
  })
}
