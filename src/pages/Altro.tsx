import { Link } from 'react-router-dom'
import { useState } from 'react'
import {
  BookOpenText,
  CalendarRange,
  ChevronRight,
  Check,
  Download,
  HardDriveDownload,
  LogOut,
  NotebookTabs,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { SUPPORTED_LOCALES } from '../lib/i18n'
import { persistCurrency, storedCurrency, supportedCurrencies } from '../lib/currency'
import { SectionTitle } from '../components/ui'
import { cn } from '../lib/cn'

export default function Altro() {
  const { user, logout } = useAuth()
  const { t, locale, setLocale } = useLocale()
  const [currency, setCurrency] = useState(() => storedCurrency())

  const phase2 = [
    {
      icon: CalendarRange,
      route: '/menu',
      title: t('more.phase2MealsTitle'),
      text: t('more.phase2MealsText'),
    },
    {
      icon: Wallet,
      route: '/expenses',
      title: t('more.phase2ExpensesTitle'),
      text: t('more.phase2ExpensesText'),
    },
    {
      icon: NotebookTabs,
      route: '/contacts',
      title: t('more.phase2DocsTitle'),
      text: t('more.phase2DocsText'),
    },
  ]

  return (
    <div className="flex flex-col gap-7">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">{t('nav.more')}</h1>
        <p className="text-sm text-stone-500">{t('more.subtitle')}</p>
      </div>

      <section className="card flex items-center gap-3 md:max-w-2xl">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-leaf-soft font-display text-lg font-bold text-leaf-dark">
          {(user?.name || user?.email || '?').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{user?.name || t('more.memberFallback')}</p>
          <p className="truncate text-sm text-stone-500">{user?.email}</p>
        </div>
        <button type="button" onClick={logout} className="btn-ghost shrink-0 !px-3.5 text-sm">
          <LogOut className="size-4" />
          {t('more.logout')}
        </button>
      </section>

      <section className="md:max-w-2xl">
        <SectionTitle>{t('settings.language')}</SectionTitle>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('settings.language')}>
          {SUPPORTED_LOCALES.map((l) => {
            const active = l.code === locale
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setLocale(l.code)}
                className={cn(
                  'flex min-h-12 items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98]',
                  active
                    ? 'border-leaf bg-leaf text-white shadow-sm'
                    : 'border-stone-300 bg-paper text-stone-600',
                )}
              >
                <span aria-hidden>{l.flag}</span>
                {l.label}
                {active && <Check className="size-4" strokeWidth={3} />}
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-xs text-stone-400">{t('settings.languageHint')}</p>
      </section>

      <section className="md:max-w-2xl">
        <SectionTitle>{t('settings.currency')}</SectionTitle>
        <select
          value={currency}
          onChange={(e) => {
            setCurrency(e.target.value)
            persistCurrency(e.target.value)
          }}
          aria-label={t('settings.currency')}
          className="field md:max-w-64"
        >
          {supportedCurrencies().map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <p className="mt-2 text-xs text-stone-400">{t('settings.currencyHint')}</p>
      </section>

      <section>
        <SectionTitle>{t('moreModules.title')}</SectionTitle>
        <ul className="grid items-start gap-2.5 md:grid-cols-3">
          {phase2.map(({ icon: Icon, route, title, text }) => (
            <li key={title}>
              <Link
                to={route}
                className="card flex items-start gap-3 transition active:scale-[0.98]"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{title}</span>
                  <span className="block text-sm text-stone-500">{text}</span>
                </span>
                <ChevronRight className="mt-1 size-5 shrink-0 text-stone-300" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>{t('more.installTitle')}</SectionTitle>
        <div className="grid items-start gap-2.5 md:grid-cols-3">
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <Download className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('more.installAppTitle')}</p>
              <p>{t('more.installAppText')}</p>
            </div>
          </div>
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <HardDriveDownload className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('more.backupTitle')}</p>
              <p>{t('more.backupText')}</p>
            </div>
          </div>
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <BookOpenText className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('more.offlineTitle')}</p>
              <p>{t('more.offlineText')}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
