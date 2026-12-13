import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CalendarClock,
  Check,
  FileText,
  ListChecks,
  Newspaper,
  Package,
  PartyPopper,
  Plus,
  ShoppingCart,
} from 'lucide-react'
import { useCollection } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
import { addShoppingItem, cleanupExpiredFlyers, completeTask, finishPantryItem } from '../lib/actions'
import { computeHabits, normalizeProductName, suggestRestock, suggestVariety } from '../lib/habits'
import type { Flyer, FrequentItem, HouseholdDocument, KnownProduct, PantryItem, ShoppingItem, Task } from '../lib/pb'
import {
  dateFromField,
  daysUntil,
  expiryLabel,
  formatDateIT,
  formatQuantity,
  greeting,
  initials,
  isExpired,
  isExpiringSoon,
  normalizeName,
  relativeDueLabel,
  todayISO,
  todayLongIT,
} from '../lib/utils'
import { Badge, categoryDisplayName, EmptyState, SectionTitle } from '../components/ui'

export default function Oggi() {
  const { user } = useAuth()
  const { t } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()
  const today = todayISO()

  const tasksQuery = useCollection<Task>('tasks', {
    filter: 'is_active = true',
    sort: 'next_due_date',
    expand: 'assigned_to',
  })
  const pantryQuery = useCollection<PantryItem>('pantry_items', { expand: 'category' })
  const shoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    expand: 'category',
  })
  const frequentQuery = useCollection<FrequentItem>('frequent_items', {
    sort: '-is_favorite,-last_used_at',
    expand: 'category',
  })
  const knownQuery = useCollection<KnownProduct>('known_products')
  const flyersQuery = useCollection<Flyer>('flyers')
  const documentsQuery = useCollection<HouseholdDocument>('documents')

  // Volantini scaduti: eliminati alla prima apertura (stessa pulizia lato
  // bootstrap a ogni avvio del container).
  useEffect(() => {
    void cleanupExpiredFlyers(queryClient)
  }, [queryClient])

  const dueTasks = (tasksQuery.data ?? []).filter((task) => {
    const due = dateFromField(task.next_due_date)
    return due && due <= today
  })
  const expiring = (pantryQuery.data ?? [])
    .filter((p) => {
      const exp = dateFromField(p.expiry_date)
      return exp && (isExpiringSoon(exp) || isExpired(exp))
    })
    .sort(
      (a, b) =>
        dateFromField(a.expiry_date).localeCompare(dateFromField(b.expiry_date)),
    )
  // Promemoria volantini: solo penultimo giorno (domani) e ultimo giorno
  // (oggi) di validità — prima sono in spesa, dopo vengono eliminati.
  const expiringFlyers = (flyersQuery.data ?? [])
    .map((f) => ({ flyer: f, until: dateFromField(f.valid_until) }))
    .filter(({ until }) => {
      if (!until) return false
      const days = daysUntil(until)
      return days === 0 || days === 1
    })
    .sort((a, b) => a.until.localeCompare(b.until))
  // Documenti (garanzie, bollette, contratti) in scadenza entro 30 giorni,
  // inclusi quelli già scaduti: prima i più urgenti.
  const expiringDocs = (documentsQuery.data ?? [])
    .filter((d) => {
      const exp = dateFromField(d.expiry_date)
      return exp && daysUntil(exp) <= 30
    })
    .sort((a, b) => dateFromField(a.expiry_date).localeCompare(dateFromField(b.expiry_date)))
  const toBuy = (shoppingQuery.data ?? [])
    .filter((s) => s.status === 'to_buy')
    .sort((a, b) => (a.created ?? a.id).localeCompare(b.created ?? b.id))
  const firstName = (user?.name || user?.email || '').split(/[\s@]/)[0]

  // Suggerimenti dalle abitudini: cosa compri spesso e cosa ruotare per variare.
  const pantryItems = pantryQuery.data ?? []
  const pantryNameSet = new Set(pantryItems.map((p) => normalizeProductName(p.name)))
  const activeNameSet = new Set(toBuy.map((s) => normalizeName(s.name)))
  const habits = computeHabits({
    shoppingItems: shoppingQuery.data ?? [],
    knownProducts: knownQuery.data ?? [],
  })
  const restock = suggestRestock(habits, pantryItems, activeNameSet, 3)
  const varietyExcluded = new Set(restock.map((h) => normalizeProductName(h.name)))
  const variety = suggestVariety(habits, pantryItems, activeNameSet, varietyExcluded, 2)
  const suggestedNames = new Set(
    [...restock, ...variety].map((h) => normalizeProductName(h.name)),
  )
  const seedSuggestions = (frequentQuery.data ?? [])
    .filter((f) => {
      const key = normalizeProductName(f.name)
      return !pantryNameSet.has(key) && !activeNameSet.has(key) && !suggestedNames.has(key)
    })
    .slice(0, Math.max(0, 6 - restock.length - variety.length))

  interface SuggestionItem {
    key: string
    name: string
    reason: string
    run: () => void
  }
  const addSuggestion = async (s: {
    name: string
    categoryId?: string
    quantity?: number
    unit?: string
  }) => {
    const sentNow = await addShoppingItem(queryClient, {
      name: s.name,
      quantity: s.quantity,
      unit: s.unit,
      category: s.categoryId,
      added_by: user?.id,
    })
    toast(
      sentNow
        ? t('shopping.added', { name: s.name })
        : t('shopping.addedOffline'),
      sentNow ? 'ok' : 'offline',
    )
  }
  const suggestions: SuggestionItem[] = [
    ...restock.map((h) => ({
      key: `r-${normalizeProductName(h.name)}`,
      name: h.name,
      reason: t('home.suggestionFrequent', { count: h.count }),
      run: () => void addSuggestion({ name: h.name, categoryId: h.categoryId }),
    })),
    ...variety.map((h) => ({
      key: `v-${normalizeProductName(h.name)}`,
      name: h.name,
      reason: h.lastSeen
        ? t('home.suggestionVarietyLong', { when: relativeDueLabel(h.lastSeen) })
        : t('home.suggestionVarietyGroup', { group: t(`groups.${h.foodGroup}.label`) }),
      run: () => void addSuggestion({ name: h.name, categoryId: h.categoryId }),
    })),
    ...seedSuggestions.map((f) => ({
      key: `s-${normalizeProductName(f.name)}`,
      name: f.name,
      reason: t('home.suggestionSeed'),
      run: () =>
        void addSuggestion({
          name: f.name,
          categoryId: f.category,
          quantity: f.default_quantity,
          unit: f.unit,
        }),
    })),
  ]

  const onCompleteTask = async (task: Task) => {
    if (!user) return
    try {
      await completeTask(queryClient, task, user.id)
      toast(t('home.taskDone', { title: task.title }))
    } catch {
      toast(t('home.taskFailed'), 'offline')
    }
  }

  const onFinishPantry = async (item: PantryItem) => {
    const result = await finishPantryItem(queryClient, item, toBuy, user?.id)
    if (result === 'duplicate') {
      toast(t('common.alreadyInList', { name: item.name }))
    } else if (result === 'queued') {
      toast(t('home.finishOffline', { name: item.name }), 'offline')
    } else {
      toast(t('home.finishAdded', { name: item.name }))
    }
  }

  const loading = tasksQuery.isLoading || pantryQuery.isLoading || shoppingQuery.isLoading

  return (
    <div className="grid gap-7 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <p className="text-sm font-medium capitalize text-stone-500">{todayLongIT()}</p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">
          {greeting()}
          {firstName ? `, ${firstName}` : ''}
        </h1>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:gap-4 lg:col-span-2">
        <Link to="/task" className="card flex flex-col gap-1 transition active:scale-[0.98]">
          <ListChecks className="size-6 text-clay" />
          <span className="font-display text-2xl font-bold leading-none text-ink">
            {dueTasks.length}
          </span>
          <span className="text-xs font-medium text-stone-500">{t('home.statsTasks')}</span>
        </Link>
        <Link to="/dispensa" className="card flex flex-col gap-1 transition active:scale-[0.98]">
          <CalendarClock className="size-6 text-honey" />
          <span className="font-display text-2xl font-bold leading-none text-ink">
            {expiring.length}
          </span>
          <span className="text-xs font-medium text-stone-500">{t('home.statsExpiring')}</span>
        </Link>
        <Link to="/spesa" className="card flex flex-col gap-1 transition active:scale-[0.98]">
          <ShoppingCart className="size-6 text-leaf" />
          <span className="font-display text-2xl font-bold leading-none text-ink">
            {toBuy.length}
          </span>
          <span className="text-xs font-medium text-stone-500">{t('home.statsToBuy')}</span>
        </Link>
      </div>

      {user?.role === 'limited' && (
        <div className="card border-amber-300 bg-amber-50 text-sm font-medium text-amber-900 lg:col-span-2 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          {t('home.limitedHint')}
        </div>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-stone-400 lg:col-span-2">{t('common.loading')}</p>
      ) : (
        <>
          <section>
            <SectionTitle
              action={
                <Link to="/task" className="flex items-center gap-1 text-sm font-semibold text-leaf">
                  {t('home.allTasks')} <ArrowRight className="size-4" />
                </Link>
              }
            >
              {t('home.tasksTitle')}
            </SectionTitle>
            {dueTasks.length === 0 ? (
              <EmptyState>{t('home.tasksEmpty')}</EmptyState>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {dueTasks.slice(0, 5).map((task) => (
                  <li key={task.id} className="card flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{task.title}</p>
                      <p className="text-sm text-stone-500">
                        {dateFromField(task.next_due_date) &&
                        dateFromField(task.next_due_date) < today ? (
                          <span className="font-semibold text-red-600">
                            {t('home.late')} · {relativeDueLabel(dateFromField(task.next_due_date))}
                          </span>
                        ) : (
                          <>
                            {t('home.dueToday')}
                            {task.expand?.assigned_to
                              ? ` · ${task.expand.assigned_to.name || task.expand.assigned_to.email}`
                              : ''}
                          </>
                        )}
                      </p>
                    </div>
                    {task.expand?.assigned_to && (
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-leaf-soft text-xs font-bold text-leaf-dark">
                        {initials(
                          task.expand.assigned_to.name,
                          task.expand.assigned_to.email,
                        )}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onCompleteTask(task)}
                      className="btn-primary shrink-0 !px-4"
                      aria-label={t('tasks.completeAria', { title: task.title })}
                    >
                      <Check className="size-5" strokeWidth={3} />
                      {t('tasks.done')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SectionTitle
              action={
                <Link
                  to="/dispensa"
                  className="flex items-center gap-1 text-sm font-semibold text-leaf"
                >
                  {t('nav.pantry')} <ArrowRight className="size-4" />
                </Link>
              }
            >
              {t('home.expiringTitle')}
            </SectionTitle>
            {expiring.length === 0 ? (
              <EmptyState>
                <PartyPopper className="mb-1 size-6 text-leaf" />
                {t('home.expiringEmpty')}
              </EmptyState>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {expiring.slice(0, 5).map((item) => {
                  const exp = dateFromField(item.expiry_date)
                  const expired = isExpired(exp)
                  return (
                    <li key={item.id} className="card flex items-center gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                        <Package className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">
                          {item.name}
                          {formatQuantity(item.quantity, item.unit) && (
                            <span className="font-normal text-stone-500">
                              {' '}
                              · {formatQuantity(item.quantity, item.unit)}
                            </span>
                          )}
                        </p>
                        <p
                          className={
                            expired
                              ? 'text-sm font-semibold text-red-600'
                              : 'text-sm font-medium text-honey'
                          }
                        >
                          {expiryLabel(exp)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onFinishPantry(item)}
                        className="btn-ghost shrink-0 !px-3.5 text-sm"
                      >
                        <ShoppingCart className="size-4" />
                        {t('home.finish')}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {expiringDocs.length > 0 && (
            <section className="lg:col-span-2">
              <SectionTitle
                action={
                  <Link to="/contacts" className="flex items-center gap-1 text-sm font-semibold text-leaf">
                    {t('nav.contacts')} <ArrowRight className="size-4" />
                  </Link>
                }
              >
                {t('home.docsExpiringTitle')}
              </SectionTitle>
              <ul className="flex flex-col gap-2.5">
                {expiringDocs.slice(0, 5).map((doc) => {
                  const exp = dateFromField(doc.expiry_date)
                  const expired = isExpired(exp)
                  return (
                    <li key={doc.id} className="card flex items-center gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                        <FileText className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">{doc.title}</p>
                        <p
                          className={
                            expired
                              ? 'text-sm font-semibold text-red-600'
                              : 'text-sm font-medium text-honey'
                          }
                        >
                          {expiryLabel(exp)}
                          {doc.category ? ` · ${t(`contacts.cat.${doc.category}`)}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-stone-400">
                        {formatDateIT(exp)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {expiringFlyers.length > 0 && (
            <section className="lg:col-span-2">
              <SectionTitle
                action={
                  <Link to="/spesa" className="flex items-center gap-1 text-sm font-semibold text-leaf">
                    {t('shopping.flyersTitle')} <ArrowRight className="size-4" />
                  </Link>
                }
              >
                {t('home.flyersExpiringTitle')}
              </SectionTitle>
              <ul className="flex flex-col gap-2.5">
                {expiringFlyers.map(({ flyer, until }) => {
                  const lastDay = daysUntil(until) === 0
                  return (
                    <li key={flyer.id} className="card flex items-center gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                        <Newspaper className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">{flyer.supermarket}</p>
                        <p
                          className={
                            lastDay
                              ? 'text-sm font-semibold text-red-600'
                              : 'text-sm font-medium text-honey'
                          }
                        >
                          {lastDay
                            ? t('home.flyerExpiresToday', { date: formatDateIT(until) })
                            : t('home.flyerExpiresTomorrow', { date: formatDateIT(until) })}
                        </p>
                      </div>
                      <Link to="/spesa" className="btn-ghost shrink-0 !px-3.5 text-sm">
                        {t('shopping.flyersTitle')}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {suggestions.length > 0 && (
            <section className="lg:col-span-2">
              <SectionTitle>{t('home.suggestionsTitle')}</SectionTitle>
              <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {suggestions.map((s) => (
                  <li key={s.key} className="card flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{s.name}</p>
                      <p className="truncate text-xs text-stone-500">{s.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={s.run}
                      className="btn-primary shrink-0 !min-h-10 !px-3 text-sm"
                    >
                      <Plus className="size-4" strokeWidth={3} />
                      {t('shopping.addToList')}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="lg:col-span-2">
            <SectionTitle
              action={
                <Link to="/spesa" className="flex items-center gap-1 text-sm font-semibold text-leaf">
                  {t('home.open')} <ArrowRight className="size-4" />
                </Link>
              }
            >
              {t('home.shoppingTitle')}
            </SectionTitle>
            {toBuy.length === 0 ? (
              <EmptyState>{t('home.shoppingEmpty')}</EmptyState>
            ) : (
              <div className="card">
                <ul className="flex flex-col divide-y divide-stone-100">
                  {toBuy.slice(0, 6).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 py-2.5">
                      <span className="min-w-0">
                        <span className="font-medium text-ink">{item.name}</span>
                        {formatQuantity(item.quantity, item.unit) && (
                          <span className="text-sm text-stone-500">
                            {' '}
                            · {formatQuantity(item.quantity, item.unit)}
                          </span>
                        )}
                        {item.note && (
                          <span className="block truncate text-xs text-stone-400">{item.note}</span>
                        )}
                      </span>
                      {item.expand?.category && (
                        <Badge>{categoryDisplayName(item.expand.category, t)}</Badge>
                      )}
                    </li>
                  ))}
                </ul>
                {toBuy.length > 6 && (
                  <p className="pt-2 text-center text-xs font-medium text-stone-400">
                    {t('home.andOthers', { count: toBuy.length - 6 })}
                  </p>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
