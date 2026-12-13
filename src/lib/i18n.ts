import { load } from 'js-yaml'
import itYaml from '../locales/it.yaml?raw'
import enYaml from '../locales/en.yaml?raw'
import esYaml from '../locales/es.yaml?raw'

export type Locale = 'it' | 'en' | 'es'

export const SUPPORTED_LOCALES: Array<{ code: Locale; label: string; flag: string }> = [
  { code: 'it', label: 'Italiano', flag: '🇮🇹' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'es', label: 'Español', flag: '🇪🇸' },
]

export const LOCALE_TAGS: Record<Locale, string> = {
  it: 'it-IT',
  en: 'en-US',
  es: 'es-ES',
}

const STORAGE_KEY = 'abita-locale'

type Dict = Record<string, unknown>

function parseDict(raw: string): Dict {
  try {
    const parsed = load(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Dict) : {}
  } catch (err) {
    // Un dizionario rotto non deve mai lasciare l'app bianca:
    // le chiavi mancanti ripiegano sulle altre lingue.
    console.error('[i18n] dizionario non valido, verrà ignorato', err)
    return {}
  }
}

const DICTIONARIES: Record<Locale, Dict> = {
  it: parseDict(itYaml),
  en: parseDict(enYaml),
  es: parseDict(esYaml),
}

// Inizializza subito dalla scelta salvata (o dal rilevamento) così anche il
// codice non-React (date in utils) parla la lingua giusta al primo render.
let currentLocale: Locale = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (isLocale(raw)) return raw
  } catch {
    /* storage non disponibile */
  }
  return detectLocale()
})()

export function getCurrentLocale(): Locale {
  return currentLocale
}

export function setCurrentLocale(locale: Locale): void {
  currentLocale = locale
}

export function localeTag(locale: Locale = currentLocale): string {
  return LOCALE_TAGS[locale]
}

export function isLocale(code: string | null): code is Locale {
  return code === 'it' || code === 'en' || code === 'es'
}

export function storedLocale(): Locale | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return isLocale(raw) ? raw : null
  } catch {
    return null
  }
}

export function persistLocale(code: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    /* storage non disponibile */
  }
}

export function detectLocale(): Locale {
  const lang = (typeof navigator !== 'undefined' ? navigator.language : 'en').toLowerCase()
  if (lang.startsWith('it')) return 'it'
  if (lang.startsWith('es')) return 'es'
  return 'en'
}

function lookup(dict: Dict, key: string): string | undefined {
  let node: unknown = dict
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in (node as Dict)) {
      node = (node as Dict)[part]
    } else {
      return undefined
    }
  }
  return typeof node === 'string' ? node : undefined
}

/**
 * Traduce una chiave ("pantry.scan") con interpolazione {var}.
 * Fallback: lingua attiva → italiano → inglese → chiave stessa.
 */
export function translate(
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>,
): string {
  let text = lookup(DICTIONARIES[locale], key)
  if (text === undefined && locale !== 'it') text = lookup(DICTIONARIES.it, key)
  if (text === undefined && locale !== 'en') text = lookup(DICTIONARIES.en, key)
  if (text === undefined) return key
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (_, name: string) =>
    vars[name] !== undefined ? String(vars[name]) : `{${name}}`,
  )
}

/** Traduzione per codice non-React (utility date): usa la lingua corrente. */
export function translateStatic(key: string, vars?: Record<string, string | number>): string {
  return translate(currentLocale, key, vars)
}

/** Numero di chiave presenti in un dizionario (usato dai test di parità). */
export function flattenKeys(dict: Dict, prefix = ''): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(dict)) {
    const path = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') out.push(...flattenKeys(v as Dict, path))
    else out.push(path)
  }
  return out
}

export function dictionaryKeys(locale: Locale): string[] {
  return flattenKeys(DICTIONARIES[locale])
}
