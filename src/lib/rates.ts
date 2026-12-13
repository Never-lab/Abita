import { todayISO } from './utils'

export interface Rates {
  base: string
  /** Fattori rispetto alla base: importo in valuta X = valore / rates[X]. */
  rates: Record<string, number>
  /** Giorno (ISO) in cui i cambi sono stati scaricati. */
  date: string
}

const CACHE_PREFIX = 'abita-rates:'

function readCache(base: string): Rates | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + base)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Rates
    return parsed && parsed.rates ? parsed : null
  } catch {
    return null
  }
}

function writeCache(rates: Rates): void {
  try {
    localStorage.setItem(CACHE_PREFIX + rates.base, JSON.stringify(rates))
  } catch {
    /* storage non disponibile: si rigenera a ogni visita */
  }
}

/**
 * Cambi gratuiti senza chiave (open.er-api.com), con cache giornaliera su
 * dispositivo. Offline o in errore: restituisce l'ultima cache presente
 * (anche di giorni precedenti) oppure null — il chiamante mostra gli
 * importi originali senza conversione.
 */
export async function fetchRates(base: string): Promise<Rates | null> {
  const cached = readCache(base)
  if (cached && cached.date === todayISO()) return cached
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    clearTimeout(timer)
    if (!res.ok) return cached
    const data = (await res.json()) as { result?: string; rates?: Record<string, number> }
    if (data.result !== 'success' || !data.rates) return cached
    const fresh: Rates = { base, rates: data.rates, date: todayISO() }
    writeCache(fresh)
    return fresh
  } catch {
    return cached
  }
}

export function convertAmount(
  value: number,
  from: string,
  to: string,
  rates: Rates | null,
): number {
  if (!from || from === to || !rates) return value
  const fromRate = rates.rates[from]
  const toRate = rates.rates[to]
  if (!fromRate || !toRate) return value
  return (value / fromRate) * toRate
}
