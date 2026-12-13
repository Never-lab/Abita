import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  Home,
  ShoppingCart,
  Package,
  ListChecks,
  LayoutGrid,
  UtensilsCrossed,
  Wallet,
  NotebookTabs,
  Users,
  CalendarDays,
  BookOpenText,
} from 'lucide-react'
import { useCollection, useRealtimeSync, useOfflineFlush } from '../lib/hooks'
import VoiceAssistant from './VoiceAssistant'
import OnboardingTutorial from './OnboardingTutorial'
import { NotificationBell, NotificationBanners, NotificationPanel } from './Notifications'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import type { ShoppingItem, PantryItem, Task, HouseholdDocument } from '../lib/pb'
import { dateFromField, daysUntil, isExpiringSoon, isExpired, todayISO } from '../lib/utils'
import { cn } from '../lib/cn'

function countBadge(count: number, className?: string) {
  if (count <= 0) return null
  return (
    <span
      className={cn(
        'flex min-w-5 shrink-0 items-center justify-center rounded-full bg-clay px-1.5 py-0.5 text-[10px] font-bold leading-none text-white',
        className,
      )}
    >
      {count > 9 ? '9+' : count}
    </span>
  )
}

export default function Layout() {
  useRealtimeSync()
  useOfflineFlush()
  const { user } = useAuth()
  const { t } = useLocale()
  const [notifOpen, setNotifOpen] = useState(false)

  const shopping = useCollection<ShoppingItem>('shopping_items', {
    filter: "status = 'to_buy'",
  })
  const pantry = useCollection<PantryItem>('pantry_items')
  const tasks = useCollection<Task>('tasks', { filter: 'is_active = true' })

  const shoppingCount = shopping.data?.length ?? 0
  const pantryCount =
    pantry.data?.filter((p) => {
      const exp = dateFromField(p.expiry_date)
      return exp && (isExpiringSoon(exp) || isExpired(exp))
    }).length ?? 0
  const today = todayISO()
  const taskCount =
    tasks.data?.filter((t) => {
      const due = dateFromField(t.next_due_date)
      return due && due <= today
    }).length ?? 0

  const documents = useCollection<HouseholdDocument>('documents')
  const docsExpiringCount =
    documents.data?.filter((d) => {
      const exp = dateFromField(d.expiry_date)
      return exp && daysUntil(exp) <= 30
    }).length ?? 0

  const tabs = [
    { to: '/', label: t('nav.today'), icon: Home, badge: 0 },
    { to: '/spesa', label: t('nav.shopping'), icon: ShoppingCart, badge: shoppingCount },
    { to: '/dispensa', label: t('nav.pantry'), icon: Package, badge: pantryCount },
    { to: '/task', label: t('nav.tasks'), icon: ListChecks, badge: taskCount },
    { to: '/altro', label: t('nav.more'), icon: LayoutGrid, badge: 0 },
  ]

  // Su desktop la sidebar mostra anche i moduli Fase 2; su mobile restano
  // raggiungibili dalla pagina Altro (bottom-nav invariata a 5 voci).
  const sidebarTabs = [
    ...tabs.slice(0, 4),
    { to: '/menu', label: t('nav.menu'), icon: UtensilsCrossed, badge: 0 },
    { to: '/expenses', label: t('nav.expenses'), icon: Wallet, badge: 0 },
    { to: '/calendario', label: t('nav.calendar'), icon: CalendarDays, badge: 0 },
    { to: '/guida', label: t('nav.guide'), icon: BookOpenText, badge: 0 },
    { to: '/contacts', label: t('nav.contacts'), icon: NotebookTabs, badge: docsExpiringCount },
    { to: '/members', label: t('nav.members'), icon: Users, badge: 0 },
    tabs[4],
  ]

  return (
    <div className="min-h-dvh bg-cream">
      {/* ---------- Sidebar (solo desktop/tablet grandi) ---------- */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-stone-200/80 bg-paper md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-leaf text-white">
            <Home className="size-5" strokeWidth={2.2} />
          </span>
          <div className="leading-tight">
            <p className="font-display text-xl font-bold tracking-tight text-ink">{t('app.name')}</p>
            <p className="text-[11px] font-medium text-stone-500">{t('app.tagline')}</p>
          </div>
          <div className="ml-auto">
            <NotificationBell onOpen={() => setNotifOpen(true)} />
          </div>
        </div>

        <nav className="flex flex-col gap-1 px-3" aria-label={t('app.name')}>
          {sidebarTabs.map(({ to, label, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition',
                  isActive
                    ? 'bg-leaf-soft text-leaf-dark'
                    : 'text-stone-500 hover:bg-stone-100 hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="size-5 shrink-0" strokeWidth={isActive ? 2.4 : 2} />
                  <span className="flex-1">{label}</span>
                  {countBadge(badge)}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto px-3 pb-5">
          <div className="rounded-2xl bg-cream px-4 py-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-leaf-dark">
              <span className="size-2 rounded-full bg-leaf" />
              {t('app.familyConnected')}
            </p>
            <p className="mt-1 truncate text-xs text-stone-500">
              {user?.name || user?.email || ''}
            </p>
          </div>
        </div>
      </aside>

      {/* ---------- Colonna contenuto (con offset sidebar su desktop) ---------- */}
      <div className="md:pl-64">
        {/* Header superiore: solo mobile, su desktop c'è la sidebar */}
        <header className="sticky top-0 z-40 border-b border-stone-200/70 bg-cream/90 backdrop-blur md:hidden">
          <div className="flex items-center gap-2.5 px-4 py-3">
            <span className="flex size-9 items-center justify-center rounded-2xl bg-leaf text-white">
              <Home className="size-5" strokeWidth={2.2} />
            </span>
            <div className="leading-tight">
              <p className="font-display text-lg font-bold tracking-tight text-ink">{t('app.name')}</p>
              <p className="text-[11px] font-medium text-stone-500">{t('app.tagline')}</p>
            </div>
            <div className="ml-auto">
              <NotificationBell onOpen={() => setNotifOpen(true)} />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-xl px-4 pb-32 pt-4 md:max-w-6xl md:px-8 md:pb-16 md:pt-8">
          <Outlet />
        </main>
      </div>

      <VoiceAssistant />
      <OnboardingTutorial />
      <NotificationBanners onOpenPanel={() => setNotifOpen(true)} />
      <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} />

      {/* ---------- Bottom-nav (solo mobile) ---------- */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label={t('app.name')}
      >
        <div className="grid w-full grid-cols-5 border-t border-stone-200/80 bg-paper/95 backdrop-blur">
          {tabs.map(({ to, label, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition',
                  isActive ? 'text-leaf-dark' : 'text-stone-400 active:text-stone-600',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <Icon className="size-6" strokeWidth={isActive ? 2.4 : 2} />
                    <span className="absolute -right-2 -top-1.5">
                      {countBadge(badge)}
                    </span>
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
