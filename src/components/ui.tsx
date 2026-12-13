import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import type { Category } from '../lib/pb'

/**
 * Nome categoria da mostrare: se la categoria ha un codice stabile
 * (tassonomie seminate in inglese), l'etichetta viene tradotta;
 * le categorie create dall'utente mantengono il loro nome.
 */
export function categoryDisplayName(
  category: Pick<Category, 'name' | 'code'>,
  t: (key: string) => string,
): string {
  if (category.code) {
    const key = `categories.${category.code}`
    const translated = t(key)
    if (translated !== key) return translated
  }
  return category.name
}

export function SectionTitle({
  children,
  action,
}: {
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="font-display text-xl font-semibold tracking-tight text-ink md:text-2xl">{children}</h2>
      {action}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-1 py-8 text-center">
      <p className="text-sm text-stone-500">{children}</p>
    </div>
  )
}

export function Badge({
  children,
  tone = 'stone',
}: {
  children: ReactNode
  tone?: 'stone' | 'green' | 'amber' | 'red'
}) {
  const tones = {
    stone: 'bg-stone-100 text-stone-600',
    green: 'bg-leaf-soft text-leaf-dark',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-700',
  }
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
        tones[tone],
      )}
    >
      {children}
    </span>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <label className="mb-1.5 block text-sm font-semibold text-stone-700">{children}</label>
}
