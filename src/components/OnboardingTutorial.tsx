import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  DatabaseBackup,
  Home,
  ListChecks,
  Mic,
  Package,
  ShoppingCart,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { cn } from '../lib/cn'

const STORAGE_KEY = 'abita-onboarding-v1'
export const SHOW_TUTORIAL_EVENT = 'abita-show-tutorial'

const STEPS: Array<{ icon: LucideIcon; titleKey: string; textKey: string }> = [
  { icon: Home, titleKey: 'onboarding.step1Title', textKey: 'onboarding.step1Text' },
  { icon: ShoppingCart, titleKey: 'onboarding.step2Title', textKey: 'onboarding.step2Text' },
  { icon: Package, titleKey: 'onboarding.step3Title', textKey: 'onboarding.step3Text' },
  { icon: ListChecks, titleKey: 'onboarding.step4Title', textKey: 'onboarding.step4Text' },
  { icon: Wallet, titleKey: 'onboarding.step5Title', textKey: 'onboarding.step5Text' },
  { icon: Mic, titleKey: 'onboarding.step6Title', textKey: 'onboarding.step6Text' },
  { icon: Bell, titleKey: 'onboarding.step7Title', textKey: 'onboarding.step7Text' },
  { icon: DatabaseBackup, titleKey: 'onboarding.step8Title', textKey: 'onboarding.step8Text' },
]

/**
 * Tutorial iniziale: si mostra alla prima apertura dopo il login (una volta
 * per dispositivo) ed è riproponibile dall'area impostazioni.
 */
export default function OnboardingTutorial() {
  const { user } = useAuth()
  const { t } = useLocale()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (!user) return
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setOpen(true)
    } catch {
      /* storage non disponibile: niente tutorial */
    }
  }, [user])

  useEffect(() => {
    const show = () => {
      setStep(0)
      setOpen(true)
    }
    window.addEventListener(SHOW_TUTORIAL_EVENT, show)
    return () => window.removeEventListener(SHOW_TUTORIAL_EVENT, show)
  }, [])

  const finish = () => {
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      /* ignora */
    }
    setOpen(false)
    setStep(0)
  }

  if (!open) return null
  const current = STEPS[step]
  const Icon = current.icon
  const isLast = step === STEPS.length - 1

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-ink/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t(current.titleKey)}
    >
      <button
        type="button"
        aria-label={t('onboarding.skip')}
        onClick={finish}
        className="absolute inset-0 cursor-default"
      />
      <div className="card relative flex w-full max-w-lg flex-col items-center gap-3 !p-6 text-center shadow-2xl">
        <button
          type="button"
          onClick={finish}
          aria-label={t('onboarding.skip')}
          className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full text-stone-400 transition active:scale-90"
        >
          <X className="size-5" />
        </button>
        <span className="flex size-16 items-center justify-center rounded-full bg-leaf text-white">
          <Icon className="size-8" />
        </span>
        <h2 className="font-display text-2xl font-bold text-ink">{t(current.titleKey)}</h2>
        <p className="text-sm leading-relaxed text-stone-600">{t(current.textKey)}</p>
        <div className="mt-1 flex items-center gap-1.5" aria-hidden>
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={cn(
                'size-2 rounded-full transition',
                i === step ? 'bg-leaf' : 'bg-stone-300',
              )}
            />
          ))}
        </div>
        <div className="mt-2 flex w-full items-center gap-2">
          <button type="button" onClick={finish} className="btn-ghost !min-h-11 !px-3.5 text-sm">
            {t('onboarding.skip')}
          </button>
          {isLast && (
            <button
              type="button"
              onClick={() => {
                finish()
                navigate('/guida')
              }}
              className="btn-ghost !min-h-11 !px-3.5 text-sm"
            >
              <BookOpenText className="size-4" />
              {t('onboarding.openGuide')}
            </button>
          )}
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="btn-ghost !min-h-11 !px-3.5 text-sm disabled:opacity-40"
            >
              <ChevronLeft className="size-4" />
              {t('onboarding.back')}
            </button>
            <button
              type="button"
              onClick={() => (isLast ? finish() : setStep((s) => Math.min(STEPS.length - 1, s + 1)))}
              className="btn-primary !min-h-11 !px-4 text-sm"
            >
              {isLast ? t('onboarding.finish') : t('onboarding.next')}
              {!isLast && <ChevronRight className="size-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
