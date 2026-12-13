import { mapFoodGroup } from './nutrition'

export interface BarcodeProduct {
  barcode: string
  name: string
  brand: string
  quantity?: number
  unit?: string
  imageUrl?: string
  categoriesTags: string[]
  nutriments: Record<string, number>
  foodGroup: string
}

/**
 * Forma canonica del codice: un GTIN-14 con indicatore 0 (quello dentro i
 * codici GS1 2D) equivale all'EAN-13 senza lo zero iniziale. Canonicalizzare
 * evita che la stessa confezione risulti "diversa" tra scansione EAN e GS1.
 */
export function canonicalBarcode(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 14 && digits.startsWith('0')) return digits.slice(1)
  return digits
}

const FIELDS = [
  'product_name_it',
  'product_name',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'categories_tags',
  'nutriments',
  'image_url',
].join(',')

export function normalizeQuantity(
  rawQty: unknown,
  rawUnit: unknown,
  quantityText?: string,
): { quantity?: number; unit?: string } {
  let qty = typeof rawQty === 'number' && rawQty > 0 ? rawQty : undefined
  let unit = typeof rawUnit === 'string' ? rawUnit.trim().toLowerCase() : ''

  if ((qty === undefined || !unit) && quantityText) {
    // Multipack: "6 x 21.5 g" = 6 confezioni da 21.5 g -> totale 129 g.
    // Senza questo ramo il regex semplice prenderebbe 21.5 g (la singola barretta).
    const multi = quantityText.match(
      /(\d+)\s*(?:x|×)\s*(\d+(?:[.,]\d+)?)\s*(kg|g|mg|ml|cl|l)\b/i,
    )
    const single = quantityText.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|mg|ml|cl|l)\b/i)
    if (multi) {
      qty = Number(multi[1]) * Number(multi[2].replace(',', '.'))
      unit = multi[3].toLowerCase()
    } else if (single) {
      qty = Number(single[1].replace(',', '.'))
      unit = single[2].toLowerCase()
    }
  }
  if (qty === undefined) return {}

  if (unit === 'kg') return { quantity: qty * 1000, unit: 'g' }
  if (unit === 'mg') return { quantity: qty / 1000, unit: 'g' }
  if (unit === 'l' || unit === 'lt') return { quantity: qty * 1000, unit: 'ml' }
  if (unit === 'cl') return { quantity: qty * 10, unit: 'ml' }
  if (unit === 'g' || unit === 'ml') return { quantity: qty, unit }
  if (unit) return { quantity: qty, unit }
  return { quantity: qty }
}

/**
 * Cerca un prodotto su Open Food Facts tramite codice a barre (EAN/UPC).
 * API pubblica e gratuita, senza chiave. Ritorna null se il prodotto
 * non esiste nel database (molti prodotti piccoli non sono presenti).
 */
export async function lookupBarcode(rawCode: string): Promise<BarcodeProduct | null> {
  const code = canonicalBarcode(rawCode)
  if (code.length < 8) throw new Error('Codice troppo corto: deve avere almeno 8 cifre')

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  // Open Food Facts risponde HTTP 404 ({status:0}) per i prodotti non in
  // catalogo: NON è un errore di rete, è semplicemente "non trovato".
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { status?: number; product?: Record<string, unknown> }
  if (data.status !== 1 || !data.product) return null

  const p = data.product
  const name =
    (typeof p.product_name_it === 'string' && p.product_name_it.trim()) ||
    (typeof p.product_name === 'string' && p.product_name.trim()) ||
    `Prodotto ${code}`
  const brandRaw = typeof p.brands === 'string' ? p.brands : ''
  const brand = brandRaw.split(',')[0]?.trim() ?? ''
  const { quantity, unit } = normalizeQuantity(
    p.product_quantity,
    p.product_quantity_unit,
    typeof p.quantity === 'string' ? p.quantity : undefined,
  )
  const categoriesTags = Array.isArray(p.categories_tags)
    ? p.categories_tags.filter((t): t is string => typeof t === 'string')
    : []
  const nutrimentsRaw =
    p.nutriments && typeof p.nutriments === 'object'
      ? (p.nutriments as Record<string, unknown>)
      : {}
  const nutriments: Record<string, number> = {}
  for (const [k, v] of Object.entries(nutrimentsRaw)) {
    if (typeof v === 'number' && Number.isFinite(v)) nutriments[k] = v
  }

  return {
    barcode: code,
    name,
    brand,
    quantity,
    unit,
    imageUrl: typeof p.image_url === 'string' ? p.image_url : undefined,
    categoriesTags,
    nutriments,
    foodGroup: mapFoodGroup({ categoriesTags, name }),
  }
}
