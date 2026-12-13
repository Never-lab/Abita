import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { extractFlyerInfo, type FlyerInfo } from './flyerText'

const MAX_PAGES = 20

/**
 * Estrae il testo dai PDF con livello testuale (volantini scaricati dal sito
 * del supermercato). I PDF-scansione senza testo restituiscono stringa vuota:
 * in quel caso i campi del modulo si compilano a mano. Modulo caricato solo
 * all'occorrenza (chunk lazy, fuori dal precache PWA).
 */
export async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjs.getDocument({ data })
  const doc = await loadingTask.promise
  const chunks: string[] = []
  try {
    const pages = Math.min(doc.numPages, MAX_PAGES)
    for (let pageNumber = 1; pageNumber <= pages; pageNumber++) {
      const page = await doc.getPage(pageNumber)
      const content = await page.getTextContent()
      const parts: string[] = []
      for (const item of content.items) {
        if ('str' in item) {
          parts.push(item.str)
          if (item.hasEOL) parts.push('\n')
        }
      }
      chunks.push(parts.join(' '))
      page.cleanup()
    }
  } finally {
    await loadingTask.destroy()
  }
  return chunks.join('\n')
}

export async function extractFlyerInfoFromPdf(
  file: File,
): Promise<{ text: string; info: FlyerInfo }> {
  const text = await extractPdfText(file)
  return { text, info: extractFlyerInfo(text) }
}
