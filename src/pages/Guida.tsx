import { useMemo, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { useLocale } from '../lib/LocaleContext'
import { EmptyState } from '../components/ui'

const SECTIONS = [
  { titleKey: 'guide.gettingStartedTitle', bodyKey: 'guide.gettingStartedBody' },
  { titleKey: 'guide.shoppingTitle', bodyKey: 'guide.shoppingBody' },
  { titleKey: 'guide.flyersTitle', bodyKey: 'guide.flyersBody' },
  { titleKey: 'guide.pantryTitle', bodyKey: 'guide.pantryBody' },
  { titleKey: 'guide.tasksTitle', bodyKey: 'guide.tasksBody' },
  { titleKey: 'guide.menuTitle', bodyKey: 'guide.menuBody' },
  { titleKey: 'guide.expensesTitle', bodyKey: 'guide.expensesBody' },
  { titleKey: 'guide.calendarTitle', bodyKey: 'guide.calendarBody' },
  { titleKey: 'guide.voiceTitle', bodyKey: 'guide.voiceBody' },
  { titleKey: 'guide.notificationsTitle', bodyKey: 'guide.notificationsBody' },
  { titleKey: 'guide.documentsTitle', bodyKey: 'guide.documentsBody' },
  { titleKey: 'guide.membersTitle', bodyKey: 'guide.membersBody' },
  { titleKey: 'guide.settingsTitle', bodyKey: 'guide.settingsBody' },
  { titleKey: 'guide.backupTitle', bodyKey: 'guide.backupBody' },
  { titleKey: 'guide.troubleshootingTitle', bodyKey: 'guide.troubleshootingBody' },
]

export default function Guida() {
  const { t } = useLocale()
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return SECTIONS
    return SECTIONS.filter((s) =>
      `${t(s.titleKey)} ${t(s.bodyKey)}`.toLowerCase().includes(q),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, t])

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">
          {t('guide.title')}
        </h1>
        <p className="text-sm text-stone-500">{t('guide.subtitle')}</p>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-stone-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('guide.searchPlaceholder')}
          aria-label={t('guide.searchPlaceholder')}
          className="field !pl-11"
          type="search"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState>{t('guide.noResults')}</EmptyState>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filtered.map((section) => (
            <details key={section.titleKey} className="card group !p-0">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">{t(section.titleKey)}</span>
                <ChevronDown className="size-5 shrink-0 text-stone-400 transition-transform group-open:rotate-180" />
              </summary>
              <p className="whitespace-pre-line px-4 pb-4 text-sm leading-relaxed text-stone-600">
                {t(section.bodyKey)}
              </p>
            </details>
          ))}
        </div>
      )}
    </div>
  )
}
