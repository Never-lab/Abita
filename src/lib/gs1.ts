/**
 * Parsing dei codici GS1 2D (DataMatrix/QR con Application Identifier).
 *
 * Un normale EAN-13 identifica solo il prodotto, senza data. Ma molte
 * confezioni hanno anche un codice 2D GS1 che contiene, tra le altre cose:
 *   (01) GTIN del prodotto   (17) data di scadenza (YYMMDD)   (10) lotto
 * Se la fotocamera legge un codice del genere, la scadenza è già scritta
 * sulla confezione: qui la estraggo senza che l'utente debba digitare nulla.
 */

export interface Gs1Parse {
  gtin?: string
  expiryISO?: string
  lot?: string
}

function gs1DateToISO(yymmdd: string): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined
  const yy = Number(yymmdd.slice(0, 2))
  const mm = Number(yymmdd.slice(2, 4))
  const dd = Number(yymmdd.slice(4, 6))
  if (mm < 1 || mm > 12) return undefined
  const year = 2000 + yy
  if (dd === 0) {
    // GS1: giorno "00" = ultimo giorno del mese
    const lastDay = new Date(year, mm, 0).getDate()
    return `${year}-${String(mm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  }
  if (dd > 31) return undefined
  return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
}

export function parseGs1(raw: string): Gs1Parse {
  const text = raw
    .trim()
    .replace(/^\]d2/, '') // identificatore di simbologia DataMatrix
    .replace(/^\]Q3/, '') // QR
    .trim()
  if (!text) return {}

  const out: Gs1Parse = {}

  // Formato con parentesi: (01)9501101530003(17)251231(10)ABC123
  const parenthesized = [...text.matchAll(/\((\d{2})\)([^(]+)/g)]
  if (parenthesized.length > 0) {
    for (const [, ai, value] of parenthesized) {
      const v = value.trim()
      if (ai === '01' && /^\d{8,14}$/.test(v)) out.gtin = v
      if (ai === '17') out.expiryISO = gs1DateToISO(v)
      if (ai === '10') out.lot = v
    }
    return out
  }

  // Formato grezzo separato da FNC1 (\x1d): 010301762042200317261231\x1d10TEST
  if (text.includes('\x1d') && text.startsWith('01') && /^\d{16}/.test(text)) {
    out.gtin = text.slice(2, 16)
    const rest = text.slice(16).split('\x1d')
    for (const segment of rest) {
      if (segment.startsWith('17')) out.expiryISO = gs1DateToISO(segment.slice(2, 8))
      if (segment.startsWith('10')) out.lot = segment.slice(2) || undefined
    }
    return out
  }

  // Formato grezzo sequenziale senza parentesi né FNC1:
  // 01<GTIN-14>17<YYMMDD>10<lotto…>
  if (/^01\d{14}/.test(text)) {
    out.gtin = text.slice(2, 16)
    let i = 16
    while (i + 1 < text.length) {
      if (text[i] === '\x1d') {
        i++
        continue
      }
      const ai = text.slice(i, i + 2)
      if (ai === '17') {
        out.expiryISO = gs1DateToISO(text.slice(i + 2, i + 8))
        i += 8
        continue
      }
      if (ai === '10') {
        out.lot = text.slice(i + 2).split('\x1d')[0] || undefined
        break
      }
      break
    }
    return out
  }

  return out
}

/** Un codice è "puro" (EAN/UPC) se, tolti gli spazi, sono solo cifre. */
export function isPlainBarcode(raw: string): boolean {
  return /^\d{8,14}$/.test(raw.replace(/\s/g, ''))
}
