import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CalendarClock,
  Check,
  ListChecks,
  Package,
  PartyPopper,
  ShoppingCart,
} from 'lucide-react'
import { useCollection } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
import { completeTask, finishPantryItem } from '../lib/actions'
import type { PantryItem, ShoppingItem, Task } from '../lib/pb'
import {
  dateFromField,
  expiryLabel,
  formatQuantity,
  greeting,
  initials,
  isExpired,
  isExpiringSoon,
  relativeDueLabel,
  todayISO,
  todayLongIT,
} from '../lib/utils'
import { Badge, EmptyState, SectionTitle } from '../components/ui'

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
  const toBuy = (shoppingQuery.data ?? [])
    .filter((s) => s.status === 'to_buy')
    .sort((a, b) => (a.created ?? a.id).localeCompare(b.created ?? b.id))
  const firstName = (user?.name || user?.email || '').split(/[\s@]/)[0]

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
                        <Badge>{item.expand.category.name}</Badge>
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
