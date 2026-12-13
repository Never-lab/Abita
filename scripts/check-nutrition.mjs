#!/usr/bin/env node
/**
 * Controlli sulla classificazione alimentare (src/lib/nutrition.ts):
 * ruoli multipli, qualità e robustezza su dati reali di PocketBase
 * (JSON vuoti restituiti come null, ruoli salvati da versioni precedenti).
 * Node importa il .ts con type-stripping nativo (Node >= 23.6).
 */
import {
  assessQuality,
  classifyProduct,
  computeCoverage,
  rolesForSignals,
} from '../src/lib/nutrition.ts'

let failed = false
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed = true
}
const groupsOf = (roles) => roles.map((r) => r.group)

// Prodotto reale scansionato in dispensa (EAN 8003170104297, Open Food Facts):
// snack zuccherato (PNNS) ma anche barretta ai cereali e frutti rossi.
const barretta = {
  name: 'Barretta Di Riso E Frumento Integrale Ai Frutti Rossi',
  categoriesTags: ['en:snacks', 'en:sweet-snacks', 'en:bars', 'en:cereal-bars', 'en:fruits-cereal-bars'],
  pnns1: 'Sugary snacks',
  pnns2: 'Biscuits and cakes',
  nutriscore: 'd',
  nutriments: {
    'energy-kcal_100g': 400,
    proteins_100g: 6.05,
    carbohydrates_100g: 69.77,
    sugars_100g: 27.44,
    fat_100g: 9.77,
    fiber_100g: 3.72,
    salt_100g: 0.56,
  },
}
const barrettaRoles = classifyProduct(barretta)
check(
  'barretta: ruoli multipli dolci + cereali + frutta',
  ['dolci', 'cereali', 'frutta'].every((g) => groupsOf(barrettaRoles).includes(g)),
  JSON.stringify(barrettaRoles),
)
check('barretta: qualità bassa (Nutri-Score D, 27,4g zuccheri)', assessQuality(barretta) === 'poor')

// Memoria locale salvata prima dei tag/PNNS: restano nome + nutrienti.
const barrettaSenzaTag = classifyProduct({ name: barretta.name, nutriments: barretta.nutriments })
check(
  'barretta senza tag: dolci riconosciuto dai soli zuccheri (>22,5g/100g)',
  groupsOf(barrettaSenzaTag).includes('dolci'),
  JSON.stringify(barrettaSenzaTag),
)

// Ruoli salvati da una versione precedente dell'algoritmo: con segnali
// presenti si ricalcolano, così i miglioramenti si applicano da soli.
const ricalcolati = rolesForSignals({
  roles: [
    { group: 'cereali', weight: 0.7 },
    { group: 'frutta', weight: 0.6 },
  ],
  name: barretta.name,
  nutriments: barretta.nutriments,
})
check(
  'ruoli salvati vecchi: ricalcolo con segnali aggiunge dolci',
  groupsOf(ricalcolati).includes('dolci'),
  JSON.stringify(ricalcolati),
)

// PocketBase restituisce null per i JSON vuoti (prodotti seed/manuali):
// la classificazione non deve mai esplodere su null.
let nullSafe = true
try {
  const ruoli = rolesForSignals({ name: 'Yogurt greco', nutriments: null, categoriesTags: null })
  nullSafe = groupsOf(ruoli).includes('latticini')
} catch {
  nullSafe = false
}
check('nutriments null (seed PB): nessun crash, fallback per nome', nullSafe)

// Dolce di buona qualità: il ruolo dolci viene declassato sotto soglia
// copertura (0,4 < 0,5), così non "riempie" il gruppo dolci da solo.
const biscottoBuono = classifyProduct({
  name: 'Biscotti integrali ai cereali',
  categoriesTags: ['en:biscuits'],
  nutriscore: 'b',
  nutriments: { sugars_100g: 12, fiber_100g: 6, proteins_100g: 4 },
})
const pesoDolci = biscottoBuono.find((r) => r.group === 'dolci')?.weight ?? 0
check('biscotto Nutri-Score B: ruolo dolci declassato (≤0,4)', pesoDolci <= 0.4, `peso=${pesoDolci}`)

check(
  'fiocchi d\'avena: qualità buona',
  assessQuality({ nutriments: { fiber_100g: 10, sugars_100g: 1, proteins_100g: 13 } }) === 'good',
)

// Copertura complessiva: la barretta conta in tre gruppi (presente, qualità
// bassa), latticini presente dallo yogurt, verdura davvero assente.
const coverage = computeCoverage([
  { name: barretta.name, nutriments: barretta.nutriments, nutriscore: 'd' },
  { name: 'Yogurt greco', nutriments: null },
  { name: "Olio extravergine d'oliva", food_group: 'grassi' },
])
const byId = Object.fromEntries(coverage.groups.map((g) => [g.group.id, g]))
check(
  'copertura: dolci presente con 1 prodotto a qualità bassa',
  byId.dolci.status === 'present' && byId.dolci.poorCount === 1,
  `dolci=${byId.dolci.status} poor=${byId.dolci.poorCount}`,
)
check('copertura: cereali e frutta coperti dalla barretta', byId.cereali.count === 1 && byId.frutta.count === 1)
check('copertura: verdura risulta mancante', byId.verdura.status === 'missing')
check(
  'copertura: medie fibra/sale del gruppo cereali dalla barretta',
  byId.cereali.avgFiber === 3.7 && byId.cereali.avgSalt === 0.6,
  `avgFiber=${byId.cereali.avgFiber} avgSalt=${byId.cereali.avgSalt}`,
)

process.exit(failed ? 1 : 0)
