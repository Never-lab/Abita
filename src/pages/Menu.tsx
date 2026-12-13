import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Moon,
  Pencil,
  Plus,
  ShoppingCart,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useCollection, createRecord, updateRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { localeTag } from '../lib/i18n'
import { useToast } from '../components/Toast'
import { addShoppingItem, invalidate } from '../lib/actions'
import { computeHabits, mealHistory } from '../lib/habits'
import type {
  KnownProduct,
  MealEntry,
  MealIngredient,
  MealSlot,
  PantryItem,
  ShoppingItem,
} from '../lib/pb'
import {
  addDaysISO,
  dateFieldValue,
  dateFromField,
  formatDateIT,
  formatQuantity,
  normalizeName,
  parseISODate,
  // (normalizeName arriva da utils)
  todayISO,
} from '../lib/utils'
import { Label } from '../components/ui'
import { cn } from '../lib/cn'

interface IngredientRow {
  name: string
  quantity: string
  unit: string
}

interface FormState {
  date: string
  slot: MealSlot
  entryId?: string
}

function mondayOfISO(iso: string): string {
  const d = parseISODate(iso)
  const diff = (d.getDay() + 6) % 7 // lunedì = 0
  d.setDate(d.getDate() - diff)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function Menu() {
  const { user, canWrite } = useAuth()
  const { t, locale } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()

  const [weekStart, setWeekStart] = useState(() => mondayOfISO(todayISO()))
  const [form, setForm] = useState<FormState | null>(null)
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState<IngredientRow[]>([{ name: '', quantity: '', unit: '' }])

  const mealsQuery = useCollection<MealEntry>('meal_entries')
  const shoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    filter: "status = 'to_buy'",
  })
  const allShoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    expand: 'category',
  })
  const knownQuery = useCollection<KnownProduct>('known_products')
  const pantryQuery = useCollection<PantryItem>('pantry_items')

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i)),
    [weekStart],
  )
  const entriesByDaySlot = useMemo(() => {
    const map = new Map<string, MealEntry[]>()
    for (const entry of mealsQuery.data ?? []) {
      const key = `${dateFromField(entry.entry_date)}:${entry.slot}`
      const list = map.get(key) ?? []
      list.push(entry)
      map.set(key, list)
    }
    return map
  }, [mealsQuery.data])

  // Ingredienti suggeriti in base alle abitudini (acquisti + pasti + memoria)
  const ingredientSuggestions = useMemo(() => {
    const habits = computeHabits({
      shoppingItems: allShoppingQuery.data ?? [],
      knownProducts: knownQuery.data ?? [],
      mealEntries: mealsQuery.data ?? [],
    })
    const seen = new Set<string>()
    const names: string[] = []
    const push = (name: string) => {
      const key = normalizeName(name)
      if (key && !seen.has(key)) {
        seen.add(key)
        names.push(name)
      }
    }
    for (const h of habits) push(h.name)
    for (const p of pantryQuery.data ?? []) push(p.name)
    return names.slice(0, 30)
  }, [allShoppingQuery.data, knownQuery.data, mealsQuery.data, pantryQuery.data])

  // Piatti già cucinati (non in questa settimana) da riproporre in un tap.
  const historyChips = useMemo(() => {
    const weekTitles = new Set<string>()
    for (const day of days) {
      for (const slot of ['lunch', 'dinner'] as const) {
        for (const e of entriesByDaySlot.get(`${day}:${slot}`) ?? []) {
          weekTitles.add(normalizeName(e.title))
        }
      }
    }
    return mealHistory(mealsQuery.data ?? [])
      .filter((h) => !weekTitles.has(normalizeName(h.title)))
      .slice(0, 6)
  }, [mealsQuery.data, entriesByDaySlot, days])

  const dayLabel = (iso: string) => {
    const label = new Intl.DateTimeFormat(localeTag(locale), {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }).format(parseISODate(iso))
    return label.charAt(0).toUpperCase() + label.slice(1)
  }

  const slotLabel = (slot: MealSlot) => t(slot === 'lunch' ? 'menu.lunch' : 'menu.dinner')

  const openNew = (date: string, slot: MealSlot) => {
    setForm({ date, slot })
    setTitle('')
    setNotes('')
    setRows([{ name: '', quantity: '', unit: '' }])
  }

  const openEdit = (entry: MealEntry) => {
    setForm({
      date: dateFromField(entry.entry_date),
      slot: entry.slot,
      entryId: entry.id,
    })
    setTitle(entry.title)
    setNotes(entry.notes ?? '')
    setRows(
      (entry.ingredients ?? []).length > 0
        ? (entry.ingredients as MealIngredient[]).map((ing) => ({
            name: ing.name,
            quantity: ing.quantity !== undefined ? String(ing.quantity) : '',
            unit: ing.unit ?? '',
          }))
        : [{ name: '', quantity: '', unit: '' }],
    )
  }

  const closeForm = () => setForm(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!form) return
    const trimmed = title.trim()
    if (!trimmed) return
    const ingredients: MealIngredient[] = rows
      .map((row) => ({
        name: row.name.trim(),
        quantity: row.quantity.trim()
          ? Number(row.quantity.trim().replace(',', '.'))
          : undefined,
        unit: row.unit.trim() || undefined,
      }))
      .filter((ing) => ing.name.length > 0)
    const payload: Record<string, unknown> = {
      entry_date: dateFieldValue(form.date),
      slot: form.slot,
      title: trimmed,
      notes: notes.trim() || undefined,
      ingredients,
      ...(form.entryId ? {} : user?.id ? { created_by: user.id } : {}),
    }
    try {
      if (form.entryId) {
        await updateRecord('meal_entries', form.entryId, payload)
      } else {
        await createRecord('meal_entries', payload)
      }
      invalidate(queryClient, 'meal_entries')
      toast(t('menu.saved', { title: trimmed }))
      closeForm()
    } catch {
      toast(t('menu.saveFailed'), 'offline')
    }
  }

  const onDelete = async (entry: MealEntry) => {
    try {
      await deleteRecord('meal_entries', entry.id)
      invalidate(queryClient, 'meal_entries')
      toast(t('menu.deleted', { title: entry.title }))
    } catch {
      toast(t('menu.deleteFailed'), 'offline')
    }
  }

  const onAddMissing = async (entry: MealEntry) => {
    const ingredients = entry.ingredients ?? []
    if (ingredients.length === 0) {
      toast(t('menu.noIngredients'))
      return
    }
    const active = shoppingQuery.data ?? []
    const activeNames = new Set(active.map((s) => normalizeName(s.name)))
    let added = 0
    let skipped = 0
    for (const ing of ingredients) {
      if (activeNames.has(normalizeName(ing.name))) {
        skipped++
        continue
      }
      await addShoppingItem(queryClient, {
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit,
        added_by: user?.id,
      })
      activeNames.add(normalizeName(ing.name))
      added++
    }
    toast(
      (added === 1
        ? t('menu.addedMissingOne', { count: added })
        : t('menu.addedMissing', { count: added })) +
        (skipped > 0 ? t('menu.skippedPresent', { count: skipped }) : ''),
    )
  }

  const copyEntryToDate = async (entry: MealEntry, targetDate: string) => {
    await createRecord('meal_entries', {
      entry_date: dateFieldValue(targetDate),
      slot: entry.slot,
      title: entry.title,
      notes: entry.notes || undefined,
      ingredients: entry.ingredients ?? [],
      created_by: user?.id,
    })
  }

  const onRepeatEntry = async (entry: MealEntry) => {
    try {
      await copyEntryToDate(entry, addDaysISO(dateFromField(entry.entry_date), 1))
      invalidate(queryClient, 'meal_entries')
      toast(t('menu.repeated', { title: entry.title }))
    } catch {
      toast(t('menu.saveFailed'), 'offline')
    }
  }

  const onCopyPreviousWeek = async () => {
    const prevStart = addDaysISO(weekStart, -7)
    const prevDates = new Set(Array.from({ length: 7 }, (_, i) => addDaysISO(prevStart, i)))
    const sources = (mealsQuery.data ?? []).filter((e) =>
      prevDates.has(dateFromField(e.entry_date)),
    )
    if (sources.length === 0) {
      toast(t('menu.weekCopyEmpty'), 'offline')
      return
    }
    const existing = new Set(
      (mealsQuery.data ?? []).map(
        (e) => `${dateFromField(e.entry_date)}:${e.slot}:${normalizeName(e.title)}`,
      ),
    )
    let copied = 0
    try {
      for (const source of sources) {
        const targetDate = addDaysISO(dateFromField(source.entry_date), 7)
        const key = `${targetDate}:${source.slot}:${normalizeName(source.title)}`
        if (existing.has(key)) continue
        await copyEntryToDate(source, targetDate)
        existing.add(key)
        copied++
      }
      invalidate(queryClient, 'meal_entries')
      toast(
        copied > 0 ? t('menu.weekCopied', { count: copied }) : t('menu.weekCopyEmpty'),
        copied > 0 ? undefined : 'offline',
      )
    } catch {
      toast(t('menu.saveFailed'), 'offline')
    }
  }

  const weekRangeLabel = `${formatDateIT(weekStart)} — ${formatDateIT(addDaysISO(weekStart, 6))}`
  const isCurrentWeek = weekStart === mondayOfISO(todayISO())

  const renderSlot = (day: string, slot: MealSlot) => {
    const entries = entriesByDaySlot.get(`${day}:${slot}`) ?? []
    const Icon = slot === 'lunch' ? Sun : Moon
    return (
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
          <Icon className="size-4 text-honey" />
          {slotLabel(slot)}
        </p>
        {entries.length === 0 ? (
          canWrite ? (
            <button
              type="button"
              onClick={() => openNew(day, slot)}
              className="flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-stone-300 bg-white/60 px-2 text-xs font-semibold text-stone-500 transition active:scale-[0.98] hover:border-leaf hover:text-leaf-dark"
            >
              <Plus className="size-5" />
              {t('menu.addMeal', { slot: slotLabel(slot).toLowerCase() })}
            </button>
          ) : (
            <div className="flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-stone-300 bg-white/60 px-2 text-xs font-semibold text-stone-400">
              <Plus className="size-5" />
              {t('menu.addMeal', { slot: slotLabel(slot).toLowerCase() })}
            </div>
          )
        ) : (
          entries.map((entry) => (
            <article key={entry.id} className="rounded-2xl border border-stone-200 bg-white p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug text-ink">{entry.title}</p>
                  {entry.notes && (
                    <p className="mt-0.5 text-xs text-stone-400 line-clamp-2">{entry.notes}</p>
                  )}
                </div>
              </div>
              {(entry.ingredients ?? []).length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-0.5">
                  {(entry.ingredients as MealIngredient[]).map((ing, i) => (
                    <li key={i} className="text-xs text-stone-500">
                      · {ing.name}
                      {formatQuantity(ing.quantity, ing.unit) && (
                        <span className="text-stone-400">
                          {' '}
                          ({formatQuantity(ing.quantity, ing.unit)})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAddMissing(entry)}
                  className="btn-primary min-h-10 flex-[1_1_7rem] !px-2.5 text-xs"
                >
                  <ShoppingCart className="size-4 shrink-0" />
                  {t('menu.addMissing')}
                </button>
                <button
                  type="button"
                  onClick={() => void onRepeatEntry(entry)}
                  aria-label={t('menu.repeatAria', { title: entry.title })}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-500 transition active:scale-90 hover:text-leaf-dark"
                >
                  <Copy className="size-4.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(entry)}
                  aria-label={`${t('contacts.editContact')}: ${entry.title}`}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-500 transition active:scale-90 hover:text-leaf-dark"
                >
                  <Pencil className="size-4.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(entry)}
                  aria-label={t('menu.deleteAria', { title: entry.title })}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                >
                  <Trash2 className="size-4.5" />
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">{t('nav.menu')}</h1>
          <p className="text-sm text-stone-500">{t('menu.subtitle')}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWeekStart(addDaysISO(weekStart, -7))}
            aria-label="←"
            className="btn-ghost !min-h-11 !px-3"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(mondayOfISO(todayISO()))}
            disabled={isCurrentWeek}
            className="btn-ghost !min-h-11 text-sm disabled:opacity-40"
          >
            {t('menu.thisWeek')}
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(addDaysISO(weekStart, 7))}
            aria-label="→"
            className="btn-ghost !min-h-11 !px-3"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-medium capitalize text-stone-500">{weekRangeLabel}</p>
        <button
          type="button"
          onClick={() => void onCopyPreviousWeek()}
          className="btn-ghost !min-h-10 !px-3.5 text-sm"
        >
          <Copy className="size-4" />
          {t('menu.copyWeek')}
        </button>
      </div>

      {form && (
        <form onSubmit={onSubmit} className="card flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-ink">
              {dayLabel(form.date)} · {slotLabel(form.slot)}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              aria-label={t('menu.cancel')}
              className="flex size-10 items-center justify-center rounded-full text-stone-400 active:scale-90"
            >
              <X className="size-5" />
            </button>
          </div>

          <div>
            <Label>{t('menu.titleLabel')}</Label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('menu.titlePlaceholder')}
              className="field"
              required
            />
          </div>

          {historyChips.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
                {t('menu.historyTitle')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {historyChips.map((h) => (
                  <button
                    key={h.title}
                    type="button"
                    onClick={() => setTitle(h.title)}
                    className="flex min-h-10 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 text-sm font-semibold text-ink transition active:scale-95"
                  >
                    {h.title}
                    {h.count > 1 && (
                      <span className="text-xs font-normal text-stone-400">×{h.count}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <Label>{t('menu.ingredientsLabel')}</Label>
            <div className="flex flex-col gap-2">
              {rows.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_72px_64px_auto] items-end gap-2">
                  <input
                    value={row.name}
                    onChange={(e) =>
                      setRows((prev) => prev.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))
                    }
                    list="ingredient-suggestions"
                    placeholder={t('menu.ingredientNamePlaceholder')}
                    className="field min-w-0"
                  />
                  <input
                    value={row.quantity}
                    onChange={(e) =>
                      setRows((prev) => prev.map((r, j) => (j === i ? { ...r, quantity: e.target.value } : r)))
                    }
                    inputMode="decimal"
                    placeholder={t('menu.quantityShort')}
                    className="field"
                    aria-label={t('shopping.quantity')}
                  />
                  <input
                    value={row.unit}
                    onChange={(e) =>
                      setRows((prev) => prev.map((r, j) => (j === i ? { ...r, unit: e.target.value } : r)))
                    }
                    placeholder={t('shopping.unitPlaceholder')}
                    className="field"
                    aria-label={t('shopping.unit')}
                  />
                  <button
                    type="button"
                    disabled={rows.length === 1}
                    onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={t('menu.deleteAria', { title: row.name || t('menu.ingredientsLabel') })}
                    className="flex size-11 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600 disabled:opacity-30"
                  >
                    <Trash2 className="size-5" />
                  </button>
                </div>
              ))}
            </div>
            <datalist id="ingredient-suggestions">
              {ingredientSuggestions.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, { name: '', quantity: '', unit: '' }])}
              className="btn-ghost mt-2 !min-h-10 text-sm"
            >
              <Plus className="size-4" />
              {t('menu.addIngredient')}
            </button>
          </div>

          <div>
            <Label>{t('menu.notesLabel')}</Label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="field"
            />
          </div>

          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1">
              {t('menu.saveMeal')}
            </button>
            <button type="button" onClick={closeForm} className="btn-ghost">
              {t('menu.cancel')}
            </button>
          </div>
        </form>
      )}

      {mealsQuery.isLoading ? (
        <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
      ) : (
        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-7">
          {days.map((day) => (
            <section key={day} className={cn('card flex flex-col gap-3 p-3', day === todayISO() && 'border-leaf/40 ring-1 ring-leaf/20')}>
              <h2 className="text-sm font-bold text-ink">{dayLabel(day)}</h2>
              {renderSlot(day, 'lunch')}
              {renderSlot(day, 'dinner')}
            </section>
          ))}
        </div>
      )}

    </div>
  )
}
