import { extractFlyerInfo, type FlyerInfo } from './flyerText'

/**
 * OCR delle foto dei volantini cartacei (nessun livello di testo):
 * tesseract.js in Web Worker, asset serviti da /tesseract/ (scaricati
 * nel build Docker, cache runtime PWA al primo uso — fuori precache).
 * Best-effort: su foto sfocate/perspective il testo può essere parziale,
 * i campi del modulo restano correggibili a mano.
 */
export async function ocrImageText(file: File): Promise<string> {
  const { createWorker, OEM } = await import('tesseract.js')
  const worker = await createWorker('ita', OEM.LSTM_ONLY, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract',
    langPath: '/tesseract',
    cacheMethod: 'none',
    logger: () => undefined,
  })
  try {
    const { data } = await worker.recognize(file)
    return data.text ?? ''
  } finally {
    await worker.terminate()
  }
}

export async function extractFlyerInfoFromImage(
  file: File,
): Promise<{ text: string; info: FlyerInfo }> {
  const text = await ocrImageText(file)
  return { text, info: extractFlyerInfo(text) }
}
