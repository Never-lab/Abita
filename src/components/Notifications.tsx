import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  CalendarDays,
  FileText,
  LayoutGrid,
  ListChecks,
  Mic,
  Newspaper,
  NotebookTabs,
  Package,
  ShoppingCart,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useCollection } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { pb, type AppNotification } from '../lib/pb'
import { cleanupOldNotificationsClient } from '../lib/notifications'
import { formatDateIT } from '../lib/utils'
import { cn } from '../lib/cn'

const SEEN_KEY = 'abita-notif-seen-at'
const POS_KEY = 'abita-notif-pos'
const SEEN_EVENT = 'abita-notif-seen'
const POS_EVENT = 'abita-notif-pos-change'

type NotifPos = 'auto' | 'top' | 'bottom-left'

function parseAt(at?: string): number {
  if (!at) return 0
  const t = Date.parse(at.replace(' ', 'T'))
  return Number.isFinite(t) ? t : 0
}

function getSeenAt(): string {
  try {
    return localStorage.getItem(SEEN_KEY) ?? ''
  } catch {
    return ''
  }
}

function markAllRead(): void {
  try {
    localStorage.setItem(SEEN_KEY, new Date().toISOString())
  } catch {
    /* storage non disponibile */
  }
  window.dispatchEvent(new Event(SEEN_EVENT))
}

function getPosSetting(): NotifPos {
  try {
    const v = localStorage.getItem(POS_KEY)
    if (v === 'top' || v === 'bottom-left') return v
  } catch {
    /* ignora */
  }
  return 'auto'
}

function setPosSetting(pos: NotifPos): void {
  try {
    localStorage.setItem(POS_KEY, pos)
  } catch {
    /* ignora */
  }
  window.dispatchEvent(new Event(POS_EVENT))
}

function useSeenAt(): string {
  const [seenAt, setSeenAt] = useState(() => getSeenAt())
  useEffect(() => {
    const update = () => setSeenAt(getSeenAt())
    window.addEventListener(SEEN_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(SEEN_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return seenAt
}

function useNotifPos(): NotifPos {
  const [pos, setPos] = useState<NotifPos>(() => getPosSetting())
  useEffect(() => {
    const update = () => setPos(getPosSetting())
    window.addEventListener(POS_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(POS_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return pos
}

function useIsNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
  )
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const update = () => setNarrow(mq.matches)
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return narrow
}

const COLLECTION_ICON: Record<string, LucideIcon> = {
  shopping_items: ShoppingCart,
  pantry_items: Package,
  tasks: ListChecks,
  task_completions: ListChecks,
  expenses: Wallet,
  documents: FileText,
  flyers: Newspaper,
  meal_entries: UtensilsCrossed,
  calendar_notes: CalendarDays,
  contacts: NotebookTabs,
  categories: LayoutGrid,
  users: Users,
}

function useNotificationsList() {
  return useCollection<AppNotification>('notifications', { sort: '-at', pageSize: 30 })
}

export function useUnreadCount(): number {
  const { user } = useAuth()
  const seenAt = useSeenAt()
  const query = useNotificationsList()
  const seenTime = parseAt(seenAt)
  return useMemo(
    () =>
      (query.data ?? []).filter((n) => n.actor !== user?.id && parseAt(n.at) > seenTime).length,
    [query.data, seenTime, user?.id],
  )
}

export function NotificationBell({ onOpen }: { onOpen: () => void }) {
  const { t } = useLocale()
  const unread = useUnreadCount()
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('notifications.openAria')}
      className="relative flex size-11 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 active:scale-90"
    >
      <Bell className="size-5" />
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-clay px-1 py-0.5 text-[10px] font-bold leading-none text-white">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </button>
  )
}

function describeNotification(
  n: AppNotification,
  actorLabel: string,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const verb = ['created', 'updated', 'deleted', 'bought'].includes(n.verb ?? '')
    ? (n.verb as string)
    : 'updated'
  const whereKey = `notifications.where.${n.collection ?? ''}`
  const whereTranslated = t(whereKey)
  const where = whereTranslated !== whereKey ? whereTranslated : (n.collection ?? '')
  return `${actorLabel} ${t(`notifications.verbs.${verb}`, {
    target: n.target_title || '—',
    where,
  })}`
}

function NotificationRow({
  notification,
  isOwn,
}: {
  notification: AppNotification
  isOwn: boolean
}) {
  const { t } = useLocale()
  const actorLabel = isOwn
    ? t('notifications.you')
    : notification.actor_name || notification.expand?.actor?.name || notification.expand?.actor?.email || '—'
  const Icon = COLLECTION_ICON[notification.collection ?? ''] ?? Bell
  const datePart = (notification.at ?? '').slice(0, 10)
  const timePart = (notification.at ?? '').slice(11, 16)
  return (
    <li className={cn('flex items-start gap-3 px-4 py-3', isOwn && 'opacity-70')}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink">
          <span className="font-semibold">{actorLabel}</span>{' '}
          {describeNotification(notification, '', t).trim()}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-400">
          {datePart && formatDateIT(datePart)}
          {timePart && ` · ${timePart}`}
          {notification.source === 'voice' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-leaf-soft px-2 py-0.5 font-bold text-leaf-dark">
              <Mic className="size-3" />
              {t('notifications.voiceBadge')}
            </span>
          )}
        </p>
      </div>
    </li>
  )
}

export function NotificationPanel({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useLocale()
  const { user } = useAuth()
  const query = useNotificationsList()
  const pos = useNotifPos()
  const items = (query.data ?? []).slice(0, 15)

  useEffect(() => {
    if (open) markAllRead()
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[75]" role="dialog" aria-modal="true" aria-label={t('notifications.title')}>
      <button
        type="button"
        aria-label={t('common.cancel')}
        onClick={onClose}
        className="absolute inset-0 bg-ink/40"
      />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-paper shadow-2xl">
        <div className="flex items-center gap-2 border-b border-stone-200/70 px-4 py-3">
          <h2 className="font-display text-lg font-bold text-ink">{t('notifications.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.cancel')}
            className="ml-auto flex size-11 items-center justify-center rounded-full text-stone-500 transition active:scale-90"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="flex items-center gap-2 px-4 py-2.5">
          <label htmlFor="notif-pos" className="text-xs font-bold uppercase tracking-wide text-stone-400">
            {t('notifications.positionLabel')}
          </label>
          <select
            id="notif-pos"
            value={pos}
            onChange={(e) => setPosSetting(e.target.value as NotifPos)}
            className="field !w-auto !py-2 text-sm"
          >
            <option value="auto">{t('notifications.posAuto')}</option>
            <option value="top">{t('notifications.posTop')}</option>
            <option value="bottom-left">{t('notifications.posBottomLeft')}</option>
          </select>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {query.isLoading ? (
            <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-stone-400">{t('notifications.empty')}</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {items.map((n) => (
                <NotificationRow key={n.id} notification={n} isOwn={n.actor === user?.id} />
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  )
}

export function NotificationBanners({ onOpenPanel }: { onOpenPanel: () => void }) {
  const { user } = useAuth()
  const { t } = useLocale()
  const posSetting = useNotifPos()
  const narrow = useIsNarrowViewport()
  const atTop = posSetting === 'top' || (posSetting === 'auto' && narrow)
  const [banners, setBanners] = useState<AppNotification[]>([])
  const timeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  useEffect(() => {
    void cleanupOldNotificationsClient()
  }, [])

  useEffect(() => {
    let cancelled = false
    const handler = (event: { record?: AppNotification }) => {
      const record = event.record
      if (!record?.id || !record.actor || record.actor === user?.id) return
      setBanners((prev) => [...prev.filter((b) => b.id !== record.id), record].slice(-3))
      const timer = setTimeout(() => {
        setBanners((prev) => prev.filter((b) => b.id !== record.id))
        timeoutsRef.current.delete(record.id)
      }, 6500)
      timeoutsRef.current.set(record.id, timer)
    }
    pb.collection('notifications')
      .subscribe('*', handler)
      .catch(() => {
        /* realtime non disponibile: il pannello si aggiorna al refetch */
      })
    return () => {
      cancelled = true
      void cancelled
      pb.collection('notifications').unsubscribe('*').catch(() => {})
      for (const timer of timeoutsRef.current.values()) clearTimeout(timer)
      timeoutsRef.current.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  if (banners.length === 0) return null
  return (
    <div
      className={cn(
        'z-[80] flex flex-col gap-2',
        atTop
          ? 'fixed inset-x-3 top-3 sm:left-auto sm:right-4 sm:w-96'
          : 'fixed bottom-24 left-3 w-[min(24rem,calc(100vw-2rem))] md:bottom-6 md:left-4',
      )}
      aria-live="polite"
    >
      {banners.map((n) => {
        const Icon = COLLECTION_ICON[n.collection ?? ''] ?? Bell
        const actorLabel =
          n.actor_name || n.expand?.actor?.name || n.expand?.actor?.email || '—'
        return (
          <button
            key={n.id}
            type="button"
            onClick={() => {
              setBanners((prev) => prev.filter((b) => b.id !== n.id))
              onOpenPanel()
            }}
            className="card flex items-start gap-3 !p-3 text-left shadow-xl transition active:scale-[0.98]"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <Icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-ink">
                <span className="font-semibold">{actorLabel}</span>{' '}
                {describeNotification(n, '', t).trim()}
              </span>
              {n.source === 'voice' && (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-leaf-soft px-2 py-0.5 text-[11px] font-bold text-leaf-dark">
                  <Mic className="size-3" />
                  {t('notifications.voiceBadge')}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
