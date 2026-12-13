#!/usr/bin/env node
/**
 * Budget di performance sul build (dist/):
 * - precache PWA totale sotto soglia (il primo avvio scarica solo questo)
 * - chunk principale sotto soglia
 * - chunk pesanti lazy (pdfjs, worker, scanner ZXing) FUORI dal precache
 * Va eseguito dopo `npm run build`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = fileURLToPath(new URL('../dist', import.meta.url))
const PRECACHE_MAX_KIB = 1300
const INDEX_MAX_KIB = 650

let failed = false
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed = true
}

if (!existsSync(join(DIST, 'sw.js'))) {
  console.error('[budget] dist/sw.js non trovato: esegui prima `npm run build`')
  process.exit(1)
}
const sw = readFileSync(join(DIST, 'sw.js'), 'utf8')
// Il manifest Workbox usa chiavi non quotate: {url:"assets/...",revision:null}
const urls = [...sw.matchAll(/url\s*:\s*"([^"]+)"/g)].map((m) => m[1])
let total = 0
let missing = 0
for (const url of urls) {
  const clean = url.replace(/^\.\//, '').replace(/^\//, '')
  const path = join(DIST, clean)
  if (!existsSync(path)) {
    missing++
    continue
  }
  total += statSync(path).size
}
const kib = (bytes) => Math.round(bytes / 1024)
check(
  `precache PWA entro budget (${PRECACHE_MAX_KIB} KiB)`,
  urls.length > 0 && kib(total) <= PRECACHE_MAX_KIB && missing === 0,
  `${kib(total)} KiB in ${urls.length} file${missing ? `, ${missing} mancanti su disco` : ''}`,
)
check(
  'chunk pesanti lazy fuori dal precache (pdfjs, worker, scanner)',
  !urls.some((u) => /pdf-|pdfFlyer|BarcodeScanner|pdf\.worker/.test(u)),
)
const assets = readdirSync(join(DIST, 'assets'))
const indexChunk = assets.find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f))
if (indexChunk) {
  const size = statSync(join(DIST, 'assets', indexChunk)).size
  check(
    `chunk principale entro budget (${INDEX_MAX_KIB} KiB)`,
    kib(size) <= INDEX_MAX_KIB,
    `${indexChunk}: ${kib(size)} KiB`,
  )
} else {
  check('chunk principale presente in dist/assets', false)
}

process.exit(failed ? 1 : 0)
