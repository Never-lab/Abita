#!/usr/bin/env node
/**
 * Controlli i18n in CI:
 * 1) i tre YAML devono parsare (js-yaml rifiuta le chiavi duplicate)
 * 2) tutti i dizionari devono avere esattamente le stesse chiavi
 * 3) ogni chiave statica t('...') usata nel codice deve esistere in it.yaml
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from 'js-yaml'

const LOCALES = ['it', 'en', 'es']
const SRC_DIR = fileURLToPath(new URL('../src', import.meta.url))

function flatten(obj, prefix = '', acc = new Set()) {
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k}` : k
      if (v && typeof v === 'object') flatten(v, path, acc)
      else acc.add(path)
    }
  }
  return acc
}

const dicts = {}
let failed = false
for (const locale of LOCALES) {
  const raw = readFileSync(join(SRC_DIR, 'locales', `${locale}.yaml`), 'utf8')
  try {
    dicts[locale] = flatten(load(raw))
  } catch (err) {
    console.error(`[${locale}] YAML non valido: ${err.message}`)
    failed = true
  }
}
if (failed) process.exit(1)

const base = dicts.it
for (const locale of LOCALES) {
  const missing = [...base].filter((k) => !dicts[locale].has(k))
  const extra = [...dicts[locale]].filter((k) => !base.has(k))
  if (missing.length || extra.length) {
    failed = true
    console.error(`[${locale}] mancanti: ${missing.join(', ') || '—'}`)
    console.error(`[${locale}] extra: ${extra.join(', ') || '—'}`)
  }
}
console.log(`[locales] parità ${LOCALES.join('/')}: ${base.size} chiavi`)

const referenced = new Set()
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/\.(ts|tsx)$/.test(entry.name)) {
      const text = readFileSync(full, 'utf8')
      for (const m of text.matchAll(/\bt\('([a-zA-Z0-9_.]+)'\)/g)) referenced.add(m[1])
      for (const m of text.matchAll(/translateStatic\('([a-zA-Z0-9_.]+)'\)/g)) referenced.add(m[1])
    }
  }
}
walk(SRC_DIR)
const missingRefs = [...referenced].filter((k) => !base.has(k))
if (missingRefs.length) {
  failed = true
  console.error(`[locales] chiavi usate nel codice ma assenti in it.yaml:\n${missingRefs.join('\n')}`)
} else {
  console.log(`[locales] ${referenced.size} chiavi statiche referenziate, tutte presenti`)
}

process.exit(failed ? 1 : 0)
