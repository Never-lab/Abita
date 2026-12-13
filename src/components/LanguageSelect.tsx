import { Globe } from 'lucide-react'
import { useLocale } from '../lib/LocaleContext'
import { SUPPORTED_LOCALES, type Locale } from '../lib/i18n'

export default function LanguageSelect() {
  const { locale, setLocale, t } = useLocale()
  return (
    <label className="relative inline-flex items-center">
      <Globe className="pointer-events-none absolute left-3.5 size-4.5 text-stone-400" />
      <select
        value={locale}
        onChange={(e) => setLocale(e.target.value as Locale)}
        aria-label={t('settings.language')}
        className="field !w-auto cursor-pointer !py-2 pl-10 pr-8 text-sm font-semibold"
      >
        {SUPPORTED_LOCALES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.flag} {l.label}
          </option>
        ))}
      </select>
    </label>
  )
}
