import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Mic, MicOff, Send, X } from 'lucide-react'
import { useCollection, createRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
import { addShoppingItem, invalidate } from '../lib/actions'
import { parseVoiceCommand, type VoiceAction } from '../lib/voiceCommands'
import { buildCalendarEvents, nearestUpcoming } from '../lib/calendar'
import { formatMoney, storedCurrency } from '../lib/currency'
import { convertAmount, fetchRates, type Rates } from '../lib/rates'
import { localeTag } from '../lib/i18n'
import type { CalendarNote, Expense, Flyer, HouseholdDocument, MealEntry, PantryItem, ShoppingItem, Task } from '../lib/pb'
import { dateFieldValue, expiryLabel, formatDateIT, normalizeName, todayISO, addDaysISO } from '../lib/utils'
import { cn } from '../lib/cn'

interface SpeechResultLike {
  isFinal: boolean
  0: { transcript: string }
}
interface SpeechEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>
}
interface RecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: SpeechEventLike) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

function getRecognitionCtor(): (new () => RecognitionLike) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: new () => RecognitionLike
    webkitSpeechRecognition?: new () => RecognitionLike
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export default function VoiceAssistant() {
  const [open, setOpen] = useState(false)
  const { t } = useLocale()
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('voice.open')}
        title={t('voice.open')}
        className="btn-primary fixed bottom-24 right-4 z-50 flex size-14 items-center justify-center !rounded-full shadow-lg transition active:scale-95 md:bottom-6 md:right-6 md:size-16"
      >
        <Mic className="size-6" />
      </button>
      {open && <AssistantSheet onClose={() => setOpen(false)} />}
    </>
  )
}

function AssistantSheet({ onClose }: { onClose: () => void }) {
  const { user } = useAuth()
  const { t, locale } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const today = todayISO()
  const [currency] = useState(() => storedCurrency())
  const money = (value: number) => formatMoney(value, localeTag(locale), currency)

  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [typed, setTyped] = useState('')
  const [preview, setPreview] = useState<VoiceAction[] | null>(null)
  const [answerLines, setAnswerLines] = useState<string[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const recognitionRef = useRef<RecognitionLike | null>(null)
  const finalTextRef = useRef('')
  const supported = useMemo(() => getRecognitionCtor() !== null, [])

  const tasksQuery = useCollection<Task>('tasks', { filter: 'is_active = true' })
  const shoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    filter: "status = 'to_buy'",
  })
  const pantryQuery = useCollection<PantryItem>('pantry_items')
  const documentsQuery = useCollection<HouseholdDocument>('documents')
  const expensesQuery = useCollection<Expense>('expenses')
  const flyersQuery = useCollection<Flyer>('flyers')
  const mealsQuery = useCollection<MealEntry>('meal_entries')
  const notesQuery = useCollection<CalendarNote>('calendar_notes')
  const [rates, setRates] = useState<Rates | null>(null)

  useEffect(() => {
    let alive = true
    void fetchRates(currency).then((r) => {
      if (alive) setRates(r)
    })
    return () => {
      alive = false
    }
  }, [currency])

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort()
      } catch {
        /* già fermo */
      }
    }
  }, [])

  const startListening = () => {
    const Ctor = getRecognitionCtor()
    if (!Ctor) {
      setErrorMsg(t('voice.notSupported'))
      return
    }
    try {
      recognitionRef.current?.abort()
    } catch {
      /* ignora */
    }
    finalTextRef.current = ''
    setTranscript('')
    setErrorMsg(null)
    const rec = new Ctor()
    rec.lang = localeTag(locale)
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (event: SpeechEventLike) => {
      let interim = ''
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i] as unknown as SpeechResultLike
        const text = result[0]?.transcript ?? ''
        if (result.isFinal) finalTextRef.current += text
        else interim += text
      }
      setTranscript((finalTextRef.current + interim).trim())
    }
    rec.onerror = (event: { error?: string }) => {
      setListening(false)
      if (event.error === 'aborted') return
      setErrorMsg(event.error === 'not-allowed' ? t('voice.micDenied') : t('voice.micError'))
    }
    rec.onend = () => {
      setListening(false)
      const finalText = finalTextRef.current.trim()
      if (finalText) handleText(finalText)
    }
    recognitionRef.current = rec
    setListening(true)
    try {
      rec.start()
    } catch {
      setListening(false)
      setErrorMsg(t('voice.micError'))
    }
  }

  const stopListening = () => {
    try {
      recognitionRef.current?.stop()
    } catch {
      /* ignora */
    }
    setListening(false)
  }

  const answerTasksToday = (): string[] => {
    const due = (tasksQuery.data ?? []).filter((task) => {
      const dueDate = (task.next_due_date ?? '').slice(0, 10)
      return dueDate && dueDate <= today && task.assigned_to === user?.id
    })
    if (due.length === 0) return [t('voice.answerTasksNone')]
    return [t('voice.answerTasksToday'), ...due.slice(0, 8).map((task) => `• ${task.title}`)]
  }

  const answerShoppingList = (): string[] => {
    const items = shoppingQuery.data ?? []
    if (items.length === 0) return [t('voice.answerShoppingEmpty')]
    return [t('voice.answerShopping'), ...items.slice(0, 10).map((i) => `• ${i.name}`)]
  }

  const answerExpiring = (): string[] => {
    const events = buildCalendarEvents(
      {
        tasks: tasksQuery.data ?? [],
        pantryItems: pantryQuery.data ?? [],
        documents: documentsQuery.data ?? [],
        expenses: expensesQuery.data ?? [],
        flyers: flyersQuery.data ?? [],
      },
      today,
      addDaysISO(today, 60),
      { formatAmount: money },
    )
    const nearest = nearestUpcoming(events, today, 5)
    if (nearest.length === 0) return [t('calendar.nearestEmpty')]
    return [
      t('voice.answerExpiring'),
      ...nearest.map((e) => `• ${e.title} — ${expiryLabel(e.date)} (${formatDateIT(e.date)})`),
    ]
  }

  const answerAgendaToday = (): string[] => {
    const myTasks = (tasksQuery.data ?? []).filter((task) => {
      const due = (task.next_due_date ?? '').slice(0, 10)
      return due && due <= today && task.assigned_to === user?.id
    })
    const meals = (mealsQuery.data ?? []).filter(
      (m) => (m.entry_date ?? '').slice(0, 10) === today,
    )
    const notes = (notesQuery.data ?? []).filter(
      (n) => (n.date ?? '').slice(0, 10) === today,
    )
    const lines: string[] = []
    for (const task of myTasks) lines.push(`• ${task.title}`)
    for (const meal of meals) {
      lines.push(`• ${meal.title}${meal.slot ? ` (${t(`menu.${meal.slot}`)})` : ''}`)
    }
    for (const note of notes) lines.push(`• ${note.title}`)
    return lines.length > 0 ? [t('voice.answerAgendaToday'), ...lines] : [t('voice.answerTasksNone')]
  }

  const answerMonthTotal = (): string[] => {
    const monthKey = today.slice(0, 7)
    const total = (expensesQuery.data ?? [])
      .filter((e) => (e.paid_at ?? '').slice(0, 7) === monthKey)
      .reduce((sum, e) => sum + convertAmount(e.amount ?? 0, e.currency || currency, currency, rates), 0)
    return [t('voice.answerMonthTotal', { amount: money(total) })]
  }

  const answerOpenTasks = (): string[] => {
    const count = (tasksQuery.data ?? []).filter((task) => task.assigned_to === user?.id).length
    return [t('voice.answerOpenTasks', { count })]
  }

  const handleText = (text: string) => {
    setTranscript(text)
    setErrorMsg(null)
    const actions = parseVoiceCommand(text, locale, today)
    const writes = actions.filter(
      (a) =>
        a.kind === 'addShopping' ||
        a.kind === 'addPantry' ||
        a.kind === 'addTask' ||
        a.kind === 'addExpense' ||
        a.kind === 'addEvent',
    )
    const reads = actions.filter(
      (a) =>
        a.kind === 'queryTasksToday' ||
        a.kind === 'queryAgendaToday' ||
        a.kind === 'queryShoppingList' ||
        a.kind === 'queryExpiring' ||
        a.kind === 'queryMonthTotal' ||
        a.kind === 'queryOpenTasks',
    )
    const navigates = actions.filter((a) => a.kind === 'navigate')
    const lines: string[] = []
    for (const action of reads) {
      if (action.kind === 'queryTasksToday') lines.push(...answerTasksToday())
      if (action.kind === 'queryAgendaToday') lines.push(...answerAgendaToday())
      if (action.kind === 'queryShoppingList') lines.push(...answerShoppingList())
      if (action.kind === 'queryExpiring') lines.push(...answerExpiring())
      if (action.kind === 'queryMonthTotal') lines.push(...answerMonthTotal())
      if (action.kind === 'queryOpenTasks') lines.push(...answerOpenTasks())
    }
    setAnswerLines(lines)
    if (actions.some((a) => a.kind === 'unknown')) {
      setPreview(null)
      setErrorMsg(t('voice.unknown'))
      return
    }
    setPreview(writes.length > 0 ? writes : null)
    if (writes.length === 0 && navigates.length > 0) {
      const route = navigates[0].kind === 'navigate' ? navigates[0].route : '/'
      onClose()
      navigate(route)
    }
  }

  const describeAction = (action: VoiceAction): string => {
    switch (action.kind) {
      case 'addShopping':
        return t('voice.previewShopping', { items: action.items.map((i) => i.name).join(', ') })
      case 'addPantry':
        return t('voice.previewPantry', { items: action.items.map((i) => i.name).join(', ') })
      case 'addTask':
        return t('voice.previewTask', { title: action.title, date: formatDateIT(action.date) })
      case 'addExpense':
        return t('voice.previewExpense', { title: action.title, amount: money(action.amount) })
      case 'addEvent':
        return t('voice.previewEvent', {
          title: action.title,
          when: `${formatDateIT(action.date)}${action.time ? ` ${action.time}` : ''}`,
        })
      default:
        return ''
    }
  }

  const executeWrites = async () => {
    if (!preview) return
    setBusy(true)
    let done = 0
    let skipped = 0
    try {
      const activeNames = new Set((shoppingQuery.data ?? []).map((i) => normalizeName(i.name)))
      for (const action of preview) {
        if (action.kind === 'addShopping') {
          for (const item of action.items) {
            if (activeNames.has(normalizeName(item.name))) {
              skipped++
              continue
            }
            await addShoppingItem(queryClient, {
              name: item.name,
              quantity: item.quantity,
              unit: item.unit,
              added_by: user?.id,
              source: 'voice',
            })
            activeNames.add(normalizeName(item.name))
            done++
          }
        } else if (action.kind === 'addPantry') {
          for (const item of action.items) {
            await createRecord(
              'pantry_items',
              {
                name: item.name,
                ...(item.quantity !== undefined ? { quantity: item.quantity } : {}),
                ...(item.unit ? { unit: item.unit } : {}),
                added_by: user?.id,
              },
              { source: 'voice' },
            )
            done++
          }
          invalidate(queryClient, 'pantry_items')
        } else if (action.kind === 'addTask') {
          await createRecord(
            'tasks',
            {
              title: action.title,
              frequency_type: 'once',
              is_active: true,
              next_due_date: dateFieldValue(action.date),
              ...(user?.id ? { assigned_to: user.id } : {}),
            },
            { source: 'voice' },
          )
          invalidate(queryClient, 'tasks')
          done++
        } else if (action.kind === 'addEvent') {
          await createRecord(
            'calendar_notes',
            {
              title: action.title,
              date: dateFieldValue(action.date),
              ...(action.time ? { note: action.time } : {}),
              added_by: user?.id,
            },
            { source: 'voice' },
          )
          invalidate(queryClient, 'calendar_notes')
          done++
        } else if (action.kind === 'addExpense') {
          const isBill = /bollett|fattur|bill|invoice|factura/i.test(action.title)
          await createRecord(
            'expenses',
            {
              title: action.title,
              amount: action.amount,
              category: isBill ? 'bills' : 'other',
              currency,
              ...(action.dueDate
                ? { due_date: dateFieldValue(action.dueDate) }
                : { paid_at: dateFieldValue(today), paid_by: user?.id }),
            },
            { source: 'voice' },
          )
          invalidate(queryClient, 'expenses')
          done++
        }
      }
      const summary =
        t('voice.doneCount', { count: done }) +
        (skipped > 0 ? ` · ${t('voice.skippedDuplicates', { count: skipped })}` : '')
      toast(summary)
      setAnswerLines((prev) => [...prev, summary])
      setPreview(null)
    } catch {
      toast(t('voice.executeFailed'), 'offline')
    } finally {
      setBusy(false)
    }
  }

  const examples = [
    t('voice.exampleAdd'),
    t('voice.exampleTasks'),
    t('voice.exampleExpiring'),
    t('voice.exampleEvent'),
    t('voice.exampleBill'),
  ]

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={t('voice.title')}>
      <div className="card flex max-h-[92dvh] w-full flex-col gap-4 overflow-y-auto rounded-b-none sm:max-w-lg sm:rounded-3xl">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xl font-bold text-ink">{t('voice.title')}</h2>
          <button
            type="button"
            onClick={() => {
              stopListening()
              onClose()
            }}
            aria-label={t('common.cancel')}
            className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-full text-stone-500 transition active:scale-90"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2 py-1">
          <button
            type="button"
            onClick={listening ? stopListening : startListening}
            aria-label={listening ? t('voice.stopListening') : t('voice.tapToSpeak')}
            className={cn(
              'btn-primary flex size-20 items-center justify-center !rounded-full shadow-lg transition active:scale-95',
              listening && 'motion-safe:animate-pulse',
            )}
          >
            {listening ? <MicOff className="size-9" /> : <Mic className="size-9" />}
          </button>
          <p className="text-sm font-medium text-stone-500">
            {listening ? t('voice.listening') : t('voice.tapToSpeak')}
          </p>
          {transcript && <p className="text-center text-base font-semibold text-ink">«{transcript}»</p>}
          {!supported && <p className="text-center text-xs text-amber-700">{t('voice.notSupported')}</p>}
          {errorMsg && <p className="text-center text-sm font-medium text-red-600">{errorMsg}</p>}
        </div>

        <div className="flex gap-2">
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && typed.trim()) handleText(typed)
            }}
            placeholder={t('voice.typePlaceholder')}
            aria-label={t('voice.typePlaceholder')}
            className="field min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={() => typed.trim() && handleText(typed)}
            className="btn-ghost shrink-0 !px-3.5 text-sm"
          >
            <Send className="size-4" />
            {t('voice.run')}
          </button>
        </div>

        {preview && preview.length > 0 && (
          <div className="rounded-2xl bg-leaf-soft/60 px-4 py-3">
            <p className="mb-1.5 text-sm font-bold text-leaf-dark">{t('voice.previewTitle')}</p>
            <ul className="flex flex-col gap-1">
              {preview.map((action, i) => (
                <li key={i} className="text-sm font-medium text-ink">
                  • {describeAction(action)}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => void executeWrites()}
              disabled={busy}
              className="btn-primary mt-3 w-full disabled:opacity-40"
            >
              {t('voice.execute')}
            </button>
          </div>
        )}

        {answerLines.length > 0 && (
          <div className="rounded-2xl bg-stone-50 px-4 py-3">
            {answerLines.map((line, i) => (
              <p key={i} className={cn('text-sm text-ink', i === 0 && 'mb-1 font-bold')}>
                {line}
              </p>
            ))}
          </div>
        )}

        <div>
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-stone-400">
            {t('voice.examplesTitle')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {examples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setTyped(example)}
                className="min-h-10 rounded-full border border-stone-300 bg-paper px-3.5 text-sm font-medium text-ink transition active:scale-95"
              >
                {example}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-stone-400">{t('voice.hint')}</p>
        </div>
      </div>
    </div>
  )
}
