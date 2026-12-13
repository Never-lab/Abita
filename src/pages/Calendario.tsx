import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Bell,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  ListChecks,
  Newspaper,
  Package,
  Plus,
  Trash2,
  UtensilsCrossed,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useCollection, createRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
import { cleanupExpiredFlyers, invalidate } from '../lib/actions'
import {
  buildCalendarEvents,
  eventsToIcs,
  groupEventsByDate,
  nearestUpcoming,
  type CalendarEvent,
  type CalendarEventType,
} from '../lib/calendar'
import { formatMoney, storedCurrency } from '../lib/currency'
import { localeTag } from '../lib/i18n'
import type {
  AppSecret,
  CalendarNote,
  Expense,
  Flyer,
  HouseholdDocument,
  MealEntry,
  PantryItem,
  Task,
} from '../lib/pb'
import { addDaysISO, dateFieldValue, expiryLabel, formatDateIT, parseISODate, todayISO } from '../lib/utils'
import { Badge, EmptyState, Label, SectionTitle } from '../components/ui'
import { cn } from '../lib/cn'

const TYPE_ICON: Record<CalendarEventType, LucideIcon> = {
  task: ListChecks,
  expense: Wallet,
  document: FileText,
  pantry: Package,
  flyer: Newspaper,
  meal: UtensilsCrossed,
  note: Bell,
}

const TYPE_DOT: Record<CalendarEventType, string> = {
  task: 'bg-leaf',
  expense: 'bg-clay',
  document: 'bg-honey',
  pantry: 'bg-orange-400',
  flyer: 'bg-violet-400',
  meal: 'bg-amber-700',
  note: 'bg-stone-700',
}

const TYPE_BOX: Record<CalendarEventType, string> = {
  task: 'bg-leaf-soft text-leaf-dark',
  expense: 'bg-red-100 text-red-700',
  document: 'bg-amber-100 text-amber-700',
  pantry: 'bg-orange-100 text-orange-700',
  flyer: 'bg-violet-100 text-violet-700',
  meal: 'bg-amber-100 text-amber-800',
  note: 'bg-stone-200 text-stone-700',
}

const ALL_TYPES: CalendarEventType[] = ['task', 'expense', 'document', 'pantry', 'flyer', 'meal', 'note']

export default function Calendario() {
  const { user, canWrite } = useAuth()
  const { t, locale } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()
  const today = todayISO()
  const [currency] = useState(() => storedCurrency())
  const money = (value: number) => formatMoney(value, localeTag(locale), currency)

  const [monthKey, setMonthKey] = useState(() => today.slice(0, 7)) // YYYY-MM
  const [selected, setSelected] = useState(today)
  const [showNoteForm, setShowNoteForm] = useState(false)
  const [noteTitle, setNoteTitle] = useState('')
  const [noteText, setNoteText] = useState('')
  const [noteDate, setNoteDate] = useState(today)
  const [noteBusy, setNoteBusy] = useState(false)

  const tasksQuery = useCollection<Task>('tasks', { filter: 'is_active = true' })
  const pantryQuery = useCollection<PantryItem>('pantry_items')
  const documentsQuery = useCollection<HouseholdDocument>('documents')
  const expensesQuery = useCollection<Expense>('expenses', { sort: 'due_date' })
  const flyersQuery = useCollection<Flyer>('flyers')
  const mealsQuery = useCollection<MealEntry>('meal_entries')
  const notesQuery = useCollection<CalendarNote>('calendar_notes', { sort: 'date' })
  const feedTokenQuery = useCollection<AppSecret>('app_secrets', {
    filter: "key = 'calendar_feed_token'",
  })
  const feedToken = feedTokenQuery.data?.[0]?.value ?? ''
  const feedUrl = feedToken ? `${window.location.origin}/api/feed.ics?k=${feedToken}` : ''
  const [feedCopied, setFeedCopied] = useState(false)
  const onCopyFeedUrl = async () => {
    if (!feedUrl) return
    try {
      await navigator.clipboard.writeText(feedUrl)
      setFeedCopied(true)
      setTimeout(() => setFeedCopied(false), 2000)
    } catch {
      toast(t('calendar.feedCopyFailed'), 'offline')
    }
  }

  useEffect(() => {
    void cleanupExpiredFlyers(queryClient)
  }, [queryClient])

  const sources = useMemo(
    () => ({
      tasks: tasksQuery.data ?? [],
      pantryItems: pantryQuery.data ?? [],
      documents: documentsQuery.data ?? [],
      expenses: expensesQuery.data ?? [],
      flyers: flyersQuery.data ?? [],
      meals: mealsQuery.data ?? [],
      notes: notesQuery.data ?? [],
    }),
    [
      tasksQuery.data,
      pantryQuery.data,
      documentsQuery.data,
      expensesQuery.data,
      flyersQuery.data,
      mealsQuery.data,
      notesQuery.data,
    ],
  )

  const [yearNum, monthNum] = monthKey.split('-').map(Number)
  const monthStart = `${monthKey}-01`
  const monthEnd = (() => {
    const last = new Date(yearNum, monthNum, 0)
    const mm = String(last.getMonth() + 1).padStart(2, '0')
    const dd = String(last.getDate()).padStart(2, '0')
    return `${last.getFullYear()}-${mm}-${dd}`
  })()

  const events = useMemo(
    () => buildCalendarEvents(sources, monthStart, monthEnd, { formatAmount: money }),
    // money dipende da locale/valuta, stabili per il mount della pagina
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sources, monthStart, monthEnd],
  )
  const byDate = useMemo(() => groupEventsByDate(events), [events])

  const nearest = useMemo(() => {
    const upcoming = buildCalendarEvents(sources, today, addDaysISO(today, 60), {
      formatAmount: money,
      // eslint-disable-next-line react-hooks/exhaustive-deps
    })
    const overdue = buildCalendarEvents(sources, addDaysISO(today, -60), today, {
      formatAmount: money,
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }).filter((e) => e.type === 'expense' && e.paid === false)
    return [...overdue, ...nearestUpcoming(upcoming, today, 7)].slice(0, 7)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources, today])

  const shiftMonth = (delta: number) => {
    const d = new Date(yearNum, (monthNum ?? 1) - 1 + delta, 1)
    setMonthKey(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }

  const monthLabel = (() => {
    const label = new Intl.DateTimeFormat(localeTag(locale), {
      month: 'long',
      year: 'numeric',
    }).format(new Date(yearNum, (monthNum ?? 1) - 1, 1))
    return label.charAt(0).toUpperCase() + label.slice(1)
  })()

  const firstOfMonth = parseISODate(monthStart)
  const startOffset = (firstOfMonth.getDay() + 6) % 7 // lunedì = 0
  const gridStart = addDaysISO(monthStart, -startOffset)
  const daysInMonth = parseISODate(monthEnd).getDate()
  const cellCount = Math.ceil((startOffset + daysInMonth) / 7) * 7
  const cells = Array.from({ length: cellCount }, (_, i) => addDaysISO(gridStart, i))
  const weekdayLabels = Array.from({ length: 7 }, (_, i) =>
    parseISODate(addDaysISO(gridStart, i)).toLocaleDateString(localeTag(locale), {
      weekday: 'short',
    }),
  )

  const selectedEvents = byDate.get(selected) ?? []

  const resetNoteForm = () => {
    setNoteTitle('')
    setNoteText('')
    setNoteDate(selected)
    setShowNoteForm(false)
  }

  const onSubmitNote = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = noteTitle.trim()
    if (!trimmed || !noteDate) return
    setNoteBusy(true)
    try {
      await createRecord('calendar_notes', {
        title: trimmed,
        ...(noteText.trim() ? { note: noteText.trim() } : {}),
        date: dateFieldValue(noteDate),
        added_by: user?.id,
      })
      invalidate(queryClient, 'calendar_notes')
      toast(t('calendar.noteSaved', { title: trimmed }))
      resetNoteForm()
    } catch {
      toast(t('calendar.noteSaveFailed'), 'offline')
    } finally {
      setNoteBusy(false)
    }
  }

  const onDeleteNote = async (event: CalendarEvent) => {
    try {
      await deleteRecord('calendar_notes', event.id)
      invalidate(queryClient, 'calendar_notes')
      toast(t('calendar.noteDeleted'))
    } catch {
      toast(t('calendar.noteDeleteFailed'), 'offline')
    }
  }

  const onExportIcs = () => {
    const exportEvents = buildCalendarEvents(sources, today, addDaysISO(today, 180), {
      formatAmount: money,
    })
    if (exportEvents.length === 0) {
      toast(t('calendar.exportEmpty'), 'offline')
      return
    }
    const blob = new Blob([eventsToIcs(exportEvents, new Date())], {
      type: 'text/calendar;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'abita-calendario.ics'
    link.click()
    URL.revokeObjectURL(url)
    toast(t('calendar.exportDone', { count: exportEvents.length }))
  }

  const eventSubtitle = (event: CalendarEvent): string | undefined => {
    if (event.type === 'meal' && (event.subtitle === 'lunch' || event.subtitle === 'dinner')) {
      return t(`menu.${event.subtitle}`)
    }
    return event.subtitle
  }

  const loading =
    tasksQuery.isLoading ||
    pantryQuery.isLoading ||
    expensesQuery.isLoading ||
    notesQuery.isLoading

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">
            {t('nav.calendar')}
          </h1>
          <p className="text-sm text-stone-500">{t('calendar.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onExportIcs} className="btn-ghost shrink-0 !px-3.5 text-sm">
            <CalendarPlus className="size-4" />
            {t('calendar.exportIcs')}
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                if (showNoteForm) resetNoteForm()
                else {
                  setNoteDate(selected)
                  setShowNoteForm(true)
                }
              }}
              className="btn-primary shrink-0 !px-4"
            >
              {showNoteForm ? <X className="size-5" /> : <Plus className="size-5" />}
              {t('calendar.addNote')}
            </button>
          )}
        </div>
      </div>

      {showNoteForm && (
        <form onSubmit={onSubmitNote} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
          <div className="md:col-span-2">
            <Label>{t('calendar.noteTitle')}</Label>
            <input
              autoFocus
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder={t('calendar.noteTitlePlaceholder')}
              className="field"
              required
            />
          </div>
          <div>
            <Label>{t('calendar.noteDate')}</Label>
            <input
              type="date"
              value={noteDate}
              onChange={(e) => setNoteDate(e.target.value)}
              className="field"
              required
            />
          </div>
          <div>
            <Label>{t('calendar.noteText')}</Label>
            <input
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={t('calendar.noteTextPlaceholder')}
              className="field"
            />
          </div>
          <button type="submit" disabled={noteBusy} className="btn-primary w-full md:col-span-2">
            <Bell className="size-5" />
            {t('calendar.saveNote')}
          </button>
        </form>
      )}

      <div className="card">
        <div className="mb-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label={t('calendar.prevMonth')}
            className="btn-ghost !min-h-11 !px-3"
          >
            <ChevronLeft className="size-5" />
          </button>
          <p className="min-w-40 flex-1 text-center font-display text-lg font-semibold capitalize text-ink">
            {monthLabel}
          </p>
          <button
            type="button"
            onClick={() => {
              setMonthKey(today.slice(0, 7))
              setSelected(today)
            }}
            className="btn-ghost !min-h-11 !px-3 text-sm"
          >
            {t('calendar.today')}
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label={t('calendar.nextMonth')}
            className="btn-ghost !min-h-11 !px-3"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wide text-stone-400">
          {weekdayLabels.map((label, i) => (
            <span key={i} className="py-1 capitalize">
              {label}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((date) => {
            const dayEvents = byDate.get(date) ?? []
            const inMonth = date >= monthStart && date <= monthEnd
            const isToday = date === today
            const isSelected = date === selected
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date)}
                aria-label={`${formatDateIT(date)}${dayEvents.length ? ` · ${dayEvents.length}` : ''}`}
                aria-pressed={isSelected}
                className={cn(
                  'flex min-h-16 flex-col items-center gap-1 rounded-2xl px-1 py-1.5 transition active:scale-95',
                  isSelected
                    ? 'bg-leaf text-white'
                    : isToday
                      ? 'bg-leaf-soft text-leaf-dark ring-2 ring-leaf'
                      : 'text-ink hover:bg-stone-100',
                  !inMonth && !isSelected && 'text-stone-300',
                )}
              >
                <span className="text-sm font-bold leading-none">{Number(date.slice(8, 10))}</span>
                {dayEvents.length > 0 && (
                  <span className="flex items-center gap-0.5">
                    {dayEvents.slice(0, 3).map((event) => (
                      <span
                        key={event.id}
                        className={cn(
                          'size-1.5 rounded-full',
                          isSelected ? 'bg-white' : TYPE_DOT[event.type],
                        )}
                      />
                    ))}
                    {dayEvents.length > 3 && (
                      <span className={cn('text-[9px] font-bold', isSelected ? 'text-white' : 'text-stone-400')}>
                        +{dayEvents.length - 3}
                      </span>
                    )}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
          {ALL_TYPES.map((type) => (
            <span key={type} className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
              <span className={cn('size-2 rounded-full', TYPE_DOT[type])} />
              {t(`calendar.types.${type}`)}
            </span>
          ))}
        </div>
      </div>

      <section>
        <SectionTitle>{t('calendar.dayAgenda', { date: formatDateIT(selected) })}</SectionTitle>
        {loading ? (
          <p className="py-8 text-center text-sm text-stone-400">{t('common.loading')}</p>
        ) : selectedEvents.length === 0 ? (
          <EmptyState>{t('calendar.dayEmpty')}</EmptyState>
        ) : (
          <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
            {selectedEvents.map((event) => {
              const Icon = TYPE_ICON[event.type]
              const subtitle = eventSubtitle(event)
              return (
                <li key={event.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span
                    className={cn(
                      'flex size-11 shrink-0 items-center justify-center rounded-2xl',
                      TYPE_BOX[event.type],
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{event.title}</p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                      <Badge tone="stone">{t(`calendar.types.${event.type}`)}</Badge>
                      {subtitle && <span className="truncate">{subtitle}</span>}
                      {event.type === 'expense' &&
                        (event.paid ? (
                          <Badge tone="green">{t('calendar.paid')}</Badge>
                        ) : (
                          <Badge tone="amber">{t('calendar.toPay')}</Badge>
                        ))}
                    </p>
                  </div>
                  {event.type === 'note' && (
                    <button
                      type="button"
                      onClick={() => void onDeleteNote(event)}
                      aria-label={t('calendar.deleteNoteAria', { title: event.title })}
                      className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>{t('calendar.nearestTitle')}</SectionTitle>
        {nearest.length === 0 ? (
          <EmptyState>{t('calendar.nearestEmpty')}</EmptyState>
        ) : (
          <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
            {nearest.map((event) => {
              const Icon = TYPE_ICON[event.type]
              const overdue = event.date < today
              return (
                <li key={event.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(event.date)
                      setMonthKey(event.date.slice(0, 7))
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition active:bg-stone-50"
                  >
                    <span
                      className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-2xl',
                        TYPE_BOX[event.type],
                      )}
                    >
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{event.title}</span>
                      <span
                        className={cn(
                          'block text-sm font-medium',
                          overdue ? 'text-red-600' : 'text-stone-500',
                        )}
                      >
                        {t(`calendar.types.${event.type}`)} · {expiryLabel(event.date)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold text-stone-400">
                      {formatDateIT(event.date)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>{t('calendar.feedTitle')}</SectionTitle>
        <div className="card flex flex-col gap-2.5">
          <p className="text-sm text-stone-500">{t('calendar.feedHint')}</p>
          {feedUrl ? (
            <div className="flex gap-2">
              <input
                readOnly
                value={feedUrl}
                aria-label={t('calendar.feedTitle')}
                className="field min-w-0 flex-1 text-xs"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                onClick={() => void onCopyFeedUrl()}
                className="btn-ghost shrink-0 !px-3.5 text-sm"
              >
                {feedCopied ? <Check className="size-4 text-leaf" /> : <Copy className="size-4" />}
                {feedCopied ? t('calendar.feedCopied') : t('calendar.feedCopy')}
              </button>
            </div>
          ) : (
            <p className="text-sm text-stone-400">{t('calendar.feedUnavailable')}</p>
          )}
        </div>
      </section>
    </div>
  )
}
