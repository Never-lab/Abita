import { Check, Home } from 'lucide-react'
import { detectLocale, SUPPORTED_LOCALES, type Locale } from '../lib/i18n'
import { cn } from '../lib/cn'

const RECOMMENDED_LABEL: Record<Locale, string> = {
  it: 'Consigliata',
  en: 'Recommended',
  es: 'Recomendada',
}

/**
 * Schermata di prima configurazione: scelta della lingua dell'interfaccia.
 * I testi sono volutamente trilingui (la lingua si sceglie, non si presume)
 * e ogni opzione è etichettata nella sua stessa lingua.
 */
export default function WelcomeLanguage({ onSelect }: { onSelect: (code: Locale) => void }) {
  const detected = detectLocale()
  return (
    <div className="flex min-h-dvh items-center justify-center bg-cream px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl bg-leaf text-white shadow-lg shadow-leaf/20">
            <Home className="size-8" strokeWidth={2.2} />
          </span>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Abita</h1>
          <div className="mt-3 space-y-0.5 text-sm font-medium text-stone-500">
            <p>Choose your language</p>
            <p>Scegli la tua lingua</p>
            <p>Elige tu idioma</p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Language">
          {SUPPORTED_LOCALES.map((l) => {
            const recommended = l.code === detected
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={recommended}
                onClick={() => onSelect(l.code)}
                className={cn(
                  'card flex min-h-14 items-center gap-3 px-5 text-left transition active:scale-[0.98]',
                  recommended && 'border-leaf/50 ring-2 ring-leaf/20',
                )}
              >
                <span className="text-2xl" aria-hidden>
                  {l.flag}
                </span>
                <span className="flex-1">
                  <span className="block font-display text-lg font-semibold text-ink">{l.label}</span>
                  {recommended && (
                    <span className="block text-xs font-medium text-leaf-dark">
                      {RECOMMENDED_LABEL[l.code]}
                    </span>
                  )}
                </span>
                {recommended && <Check className="size-5 shrink-0 text-leaf" strokeWidth={3} />}
              </button>
            )
          })}
        </div>

        <p className="mt-5 px-2 text-center text-xs leading-relaxed text-stone-400">
          You can change it anytime in Settings · Puoi cambiarla quando vuoi nelle
          impostazioni · Puedes cambiarlo cuando quieras en los ajustes
        </p>
      </div>
    </div>
  )
}
