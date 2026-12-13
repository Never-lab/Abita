import { useEffect, useRef, useState } from 'react'
import {
  BarcodeFormat,
  BrowserMultiFormatReader,
  type IScannerControls,
} from '@zxing/browser'
import { DecodeHintType } from '@zxing/library'
import { Flashlight, FlashlightOff, Keyboard, X } from 'lucide-react'
import { useLocale } from '../lib/LocaleContext'
import { cn } from '../lib/cn'

interface Props {
  open: boolean
  onDetected: (code: string) => void
  onClose: () => void
}

export default function BarcodeScanner({ open, onDetected, onClose }: Props) {
  const { t } = useLocale()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const onDetectedRef = useRef(onDetected)
  onDetectedRef.current = onDetected
  const [error, setError] = useState('')
  const [manualCode, setManualCode] = useState('')
  const [torchOn, setTorchOn] = useState(false)
  const [torchSupported, setTorchSupported] = useState(false)
  const tRef = useRef(t)
  tRef.current = t

  const applyTorch = async (on: boolean) => {
    try {
      const controls = controlsRef.current
      if (controls?.switchTorch) {
        await controls.switchTorch(on)
        setTorchOn(on)
        return
      }
      const stream = videoRef.current?.srcObject as MediaStream | undefined
      const track = stream?.getVideoTracks()[0]
      if (track) {
        // `torch` non è (ancora) nei tipi DOM standard: forzo il cast.
        const constraints = { advanced: [{ torch: on }] } as unknown as MediaTrackConstraints
        await track.applyConstraints(constraints)
        setTorchOn(on)
      }
    } catch {
      setTorchSupported(false)
      setTorchOn(false)
    }
  }

  useEffect(() => {
    if (!open) return
    setError('')
    setManualCode('')
    setTorchOn(false)
    setTorchSupported(false)
    let cancelled = false

    if (!window.isSecureContext) {
      setError(tRef.current('scanner.insecureError'))
      return
    }

    // Formati espliciti inclusi DataMatrix/QR (codici 2D GS1 con scadenza
    // sul lato/fondo della confezione) + TRY_HARDER per codici piccoli.
    const hints = new Map<DecodeHintType, unknown>()
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.UPC_A,
      BarcodeFormat.EAN_8,
      BarcodeFormat.CODE_128,
      BarcodeFormat.QR_CODE,
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.AZTEC,
    ])
    hints.set(DecodeHintType.TRY_HARDER, true)
    const reader = new BrowserMultiFormatReader(hints)
    const start = async () => {
      try {
        const controls = await reader.decodeFromConstraints(
          {
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
          },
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
        // Torcia disponibile solo se il browser/track la dichiara:
        // su iOS Safari spesso non lo è, e il pulsante resta nascosto.
        try {
          const stream = videoRef.current?.srcObject as MediaStream | undefined
          const caps = stream?.getVideoTracks()[0]?.getCapabilities?.() as
            | (MediaTrackCapabilities & { torch?: boolean })
            | undefined
          if (controls.switchTorch || caps?.torch) setTorchSupported(true)
        } catch {
          /* supporto torcia non verificabile */
        }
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
          setError(tRef.current('scanner.cameraError'))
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
    if (raw.includes('(') || /^01\d{14}(17\d{6}|\x1d17\d{6})/.test(raw)) {
      onDetected(raw)
      return
    }
    const code = raw.replace(/\D/g, '')
    if (code.length >= 8) onDetected(code)
  }

  const manualValid =
    manualCode.includes('(') || /^01\d{14}(17\d{6}|\x1d17\d{6})/.test(manualCode.trim())
      ? manualCode.trim().length >= 16
      : manualCode.replace(/\D/g, '').length >= 8

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90" role="dialog" aria-label={t('scanner.title')}>
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <p className="font-display text-lg font-semibold">{t('scanner.title')}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('scanner.closeAria')}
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
        <p className="text-center text-sm font-medium text-white/90">{t('scanner.hint')}</p>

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
              inputMode="text"
              placeholder={t('scanner.manualPlaceholder')}
              className="field !border-white/20 !bg-white/10 pl-12 text-white placeholder:text-white/50"
              aria-label={t('scanner.manualAria')}
            />
          </div>
          <button
            type="button"
            onClick={submitManual}
            disabled={!manualValid}
            className="btn-primary shrink-0 disabled:opacity-40"
          >
            {t('scanner.useCode')}
          </button>
          {torchSupported && (
            <button
              type="button"
              onClick={() => void applyTorch(!torchOn)}
              aria-pressed={torchOn}
              aria-label={t(torchOn ? 'scanner.torchOff' : 'scanner.torchOn')}
              className={cn(
                'btn-ghost shrink-0 !border-white/20 !bg-white/10 !px-3.5 text-white',
                torchOn && '!bg-amber-400/80 !text-black',
              )}
            >
              {torchOn ? <FlashlightOff className="size-5" /> : <Flashlight className="size-5" />}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
