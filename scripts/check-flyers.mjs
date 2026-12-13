#!/usr/bin/env node
/**
 * Controlli sull'estrazione info dai volantini (src/lib/flyerText.ts):
 * supermercato e date di validità dai formati tipici dei PDF italiani.
 * Le date di test sono relative a oggi, così il controllo resta valido
 * in qualsiasi periodo dell'anno.
 */
import { extractFlyerInfo } from '../src/lib/flyerText.ts'

let failed = false
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failed = true
}

const now = new Date()
const Y = now.getFullYear()
const M = String(now.getMonth() + 1).padStart(2, '0')
const MONTH_NAMES = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
]
const MONTH_ABBR = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
const monthName = MONTH_NAMES[now.getMonth()]
const monthAbbr = MONTH_ABBR[now.getMonth()]

const numeric = extractFlyerInfo(
  `CONAD Centro Aldo Moro Offerte valide dal 10/${M}/${Y} al 20/${M}/${Y} Pasta 1,99 Detersivo 2,49`,
)
check(
  'intervallo numerico + catena nota',
  numeric.supermarket === 'Conad' && numeric.validFrom === `${Y}-${M}-10` && numeric.validUntil === `${Y}-${M}-20`,
  JSON.stringify(numeric),
)

const textual = extractFlyerInfo(
  `Volantino Esselunga dal 28 dicembre ${Y} al 6 gennaio ${Y + 1} tante offerte`,
)
check(
  'intervallo testuale a cavallo d\'anno',
  textual.supermarket === 'Esselunga' &&
    textual.validFrom === `${Y}-12-28` &&
    textual.validUntil === `${Y + 1}-01-06`,
  JSON.stringify(textual),
)

const sameMonth = extractFlyerInfo(`Offerte dal 5 al 12 ${monthName} ${Y} solo da Eurospin`)
check(
  'stesso mese testuale',
  sameMonth.supermarket === 'Eurospin' &&
    sameMonth.validFrom === `${Y}-${M}-05` &&
    sameMonth.validUntil === `${Y}-${M}-12`,
  JSON.stringify(sameMonth),
)

const abbr = extractFlyerInfo(`Lidl 1 - 14 ${monthAbbr} ${Y} offerte della settimana`)
check(
  'intervallo compatto con mese abbreviato',
  abbr.supermarket === 'Lidl' && abbr.validFrom === `${Y}-${M}-01` && abbr.validUntil === `${Y}-${M}-14`,
  JSON.stringify(abbr),
)

const onlyUntil = extractFlyerInfo(`Carrefour valido fino al 15/${M}/${Y}`)
check(
  'singola data di fine (fino al)',
  onlyUntil.supermarket === 'Carrefour' &&
    onlyUntil.validUntil === `${Y}-${M}-15` &&
    onlyUntil.validFrom === undefined,
  JSON.stringify(onlyUntil),
)

const dashed = extractFlyerInfo(`Tigros 03/${M}/${Y} - 09/${M}/${Y} manifesti in negozio`)
check(
  'intervallo numerico con trattino',
  dashed.supermarket === 'Tigros' &&
    dashed.validFrom === `${Y}-${M}-03` &&
    dashed.validUntil === `${Y}-${M}-09`,
  JSON.stringify(dashed),
)

const noInfo = extractFlyerInfo('Pasta 1,99 Pomodoro pelato 0,79 Latte 1,29')
check(
  'nessuna data né catena: nessun falso positivo',
  noInfo.supermarket === undefined && noInfo.validFrom === undefined && noInfo.validUntil === undefined,
  JSON.stringify(noInfo),
)

check('testo vuoto (PDF scansionato): risultato vuoto, nessun crash', (() => {
  const r = extractFlyerInfo('')
  return r.supermarket === undefined && r.validFrom === undefined && r.validUntil === undefined
})())

process.exit(failed ? 1 : 0)
