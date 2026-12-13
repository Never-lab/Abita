const STORAGE_KEY = 'abita-currency'

const FALLBACK_CURRENCIES = [
  'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'NZD',
  'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'TRY', 'CNY', 'INR',
]

let cachedCurrencies: string[] | undefined

/** Tutte le valute ISO 4217 note al runtime (Intl), con fallback sensato. */
export function supportedCurrencies(): string[] {
  if (cachedCurrencies) return cachedCurrencies
  try {
    const supported = (
      Intl as unknown as {
        supportedValuesOf?: (key: string) => string[]
      }
    ).supportedValuesOf?.('currency')
    if (Array.isArray(supported) && supported.length > 0) {
      cachedCurrencies = [...supported].sort()
      return cachedCurrencies
    }
  } catch {
    /* runtime senza supportedValuesOf */
  }
  cachedCurrencies = FALLBACK_CURRENCIES
  return cachedCurrencies
}

export function storedCurrency(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw && /^[A-Z]{3}$/.test(raw)) return raw
  } catch {
    /* storage non disponibile */
  }
  return 'EUR'
}

export function persistCurrency(code: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    /* storage non disponibile */
  }
}

/**
 * Formatta un importo nella valuta scelta. Gli importi sono registrati
 * già nella valuta selezionata: qui cambia solo formato/simbolo,
 * nessuna conversione automatica tra valute.
 */
export function formatMoney(value: number, localeTag: string, currency: string): string {
  try {
    return new Intl.NumberFormat(localeTag, {
      style: 'currency',
      currency,
    }).format(value)
  } catch {
    return `${value} ${currency}`
  }
}
