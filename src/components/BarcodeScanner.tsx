import { useEffect, useRef, useState } from 'react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { Keyboard, X } from 'lucide-react'

interface Props {
  open: boolean
  onDetected: (code: string) => void
  onClose: () => void
}

export default function BarcodeScanner({ open, onDetected, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const onDetectedRef = useRef(onDetected)
  onDetectedRef.current = onDetected
  const [error, setError] = useState('')
  const [manualCode, setManualCode] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    setManualCode('')
    let cancelled = false

    if (!window.isSecureContext) {
      setError(
        'La fotocamera richiede una connessione sicura (HTTPS). Da telefono usa il dominio HTTPS, oppure digita il codice qui sotto.',
      )
      return
    }

    const reader = new BrowserMultiFormatReader()
    const start = async () => {
      try {
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current ?? undefined,
          (result, _err, ctrls) => {
            if (result && !cancelled) {
              try {
                ctrls.stop()
              } catch {
                /* gia fermata */
              }
              onDetectedRef.current(result.getText())
            }
          },
        )
        controlsRef.current = controls
        if (cancelled) {
          try {
            controls.stop()
          } catch {
            /* gia fermata */
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('[scanner] avvio fotocamera fallito', err)
          setError(
            'Fotocamera non disponibile o permesso negato. Controlla i permessi del browser, oppure digita il codice qui sotto.',
          )
        }
      }
    }
    void start()

    return () => {
      cancelled = true
      try {
        controlsRef.current?.stop()
      } catch {
        /* gia fermata */
      }
      controlsRef.current = null
    }
  }, [open])

  if (!open) return null

  const submitManual = () => {
    const raw = manualCode.trim()
    // Incollare un codice GS1 (da un QR 2D) deve passare così com'è:
    // contiene anche la scadenza. Il codice puro invece va ripulito.
    if (raw.includes('(')) {
      onDetected(raw)
      return
    }
    const code = raw.replace(/\D/g, '')
    if (code.length >= 8) onDetected(code)
  }

  const manualValid = manualCode.includes('(')
    ? manualCode.trim().length >= 10
    : manualCode.replace(/\D/g, '').length >= 8

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90" role="dialog" aria-label="Scansione codice a barre">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <p className="font-display text-lg font-semibold">Scansiona il prodotto</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi scanner"
          className="flex size-11 items-center justify-center rounded-full bg-white/10 transition active:scale-90"
        >
          <X className="size-6" />
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          playsInline
          muted
        />
        <div className="pointer-events-none absolute inset-x-10 top-1/2 aspect-[2/1] -translate-y-1/2 rounded-3xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
      </div>

      <div className="flex flex-col gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
        <p className="text-center text-sm font-medium text-white/90">
          Inquadra il codice a barre sulla confezione
        </p>

        {error && (
          <p className="rounded-2xl bg-amber-500/20 px-4 py-3 text-sm font-medium text-amber-100">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <div className="relative flex-1">
            <Keyboard className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-stone-400" />
            <input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitManual()
              }}
              inputMode="numeric"
              placeholder="Oppure digita il codice EAN"
              className="field !border-white/20 !bg-white/10 pl-12 text-white placeholder:text-white/50"
              aria-label="Codice a barre manuale"
            />
          </div>
          <button
            type="button"
            onClick={submitManual}
            disabled={!manualValid}
            className="btn-primary shrink-0 disabled:opacity-40"
          >
            Usa codice
          </button>
        </div>
      </div>
    </div>
  )
}
