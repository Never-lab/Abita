import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronDown,
  Circle,
  LayoutTemplate,
  PackagePlus,
  Plus,
  ShoppingCart,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { useCollection, updateRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../components/Toast'
import {
  addShoppingItem,
  applyTemplate,
  invalidate,
  moveShoppingToPantry,
  setShoppingStatus,
} from '../lib/actions'
import { mutateOrQueue } from '../lib/queue'
import type {
  Category,
  FrequentItem,
  ShoppingItem,
  ShoppingTemplate,
  TemplateItem,
} from '../lib/pb'
import { formatQuantity, normalizeName } from '../lib/utils'
import { EmptyState, Label, SectionTitle } from '../components/ui'
import { cn } from '../lib/cn'

export default function Spesa() {
  const { user } = useAuth()
  const toast = useToast()
  const queryClient = useQueryClient()

  const [showForm, setShowForm] = useState(false)
  const [showBought, setShowBought] = useState(false)
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('')
  const [note, setNote] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [templateId, setTemplateId] = useState('')

  const shoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    expand: 'category,added_by',
  })
  const frequentQuery = useCollection<FrequentItem>('frequent_items', {
    sort: '-is_favorite,-last_used_at',
    expand: 'category',
  })
  const categoriesQuery = useCollection<Category>('categories', { sort: 'sort_order' })
  const templatesQuery = useCollection<ShoppingTemplate>('shopping_templates', {
    sort: 'name',
  })
  const templateItemsQuery = useCollection<TemplateItem>('template_items', {
    expand: 'category',
  })

  const items = useMemo(
    () =>
      [...(shoppingQuery.data ?? [])].sort((a, b) =>
        (a.created ?? a.id).localeCompare(b.created ?? b.id),
      ),
    [shoppingQuery.data],
  )
  const toBuy = useMemo(() => items.filter((s) => s.status === 'to_buy'), [items])
  const bought = useMemo(
    () =>
      items
        .filter((s) => s.status === 'bought')
        .sort((a, b) => (b.bought_at ?? '').localeCompare(a.bought_at ?? '')),
    [items],
  )
  const categories = categoriesQuery.data ?? []
  const frequent = frequentQuery.data ?? []

  const groups = useMemo(() => {
    const byKey = new Map<string, { label: string; icon?: string; sortOrder: number; items: ShoppingItem[] }>()
    for (const item of toBuy) {
      const cat = item.expand?.category ?? categories.find((c) => c.id === item.category)
      const key = cat?.id ?? 'altro'
      const label = cat?.name ?? 'Altro'
      if (!byKey.has(key)) {
        byKey.set(key, { label, icon: cat?.icon, sortOrder: cat?.sort_order ?? 999, items: [] })
      }
      byKey.get(key)!.items.push(item)
    }
    return [...byKey.values()].sort((a, b) => a.sortOrder - b.sortOrder)
  }, [toBuy, categories])

  const alreadyActive = (candidate: string) =>
    toBuy.some((s) => normalizeName(s.name) === normalizeName(candidate))

  const resetForm = () => {
    setName('')
    setQuantity('')
    setUnit('')
    setNote('')
    setCategoryId('')
    setShowForm(false)
  }

  const onPickFrequentName = (value: string) => {
    setName(value)
    const match = frequent.find((f) => normalizeName(f.name) === normalizeName(value))
    if (match) {
      if (match.category) setCategoryId(match.category)
      if (match.default_quantity) setQuantity(String(match.default_quantity))
      if (match.unit) setUnit(match.unit)
      if (match.note) setNote(match.note)
    }
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    if (alreadyActive(trimmed)) {
      toast(`«${trimmed}» è già nella lista`)
      return
    }
    const qty = quantity.trim() ? Number(quantity.trim().replace(',', '.')) : undefined
    const sentNow = await addShoppingItem(queryClient, {
      name: trimmed,
      quantity: qty,
      unit: unit.trim() || undefined,
      note: note.trim() || undefined,
      category: categoryId || undefined,
      added_by: user?.id,
    })
    if (!sentNow) {
      toast('Sei offline: verrà aggiunto alla lista al ritorno della rete', 'offline')
    } else {
      toast(`«${trimmed}» aggiunto alla spesa`)
    }
    resetForm()
  }

  const onAddFrequent = async (freq: FrequentItem) => {
    if (alreadyActive(freq.name)) {
      toast(`«${freq.name}» è già nella lista`)
      return
    }
    const sentNow = await addShoppingItem(queryClient, {
      name: freq.name,
      quantity: freq.default_quantity,
      unit: freq.unit,
      note: freq.note,
      category: freq.category,
      added_by: user?.id,
    })
    // segna l'ultimo utilizzo per ordinare i frequenti
    updateRecord('frequent_items', freq.id, {
      last_used_at: new Date().toISOString(),
    })
      .then(() => invalidate(queryClient, 'frequent_items'))
      .catch(() => {})
    toast(
      sentNow
        ? `«${freq.name}» aggiunto alla spesa`
        : 'Sei offline: verrà aggiunto al ritorno della rete',
      sentNow ? 'ok' : 'offline',
    )
  }

  const onApplyTemplate = async () => {
    if (!templateId) return
    const templateItems = (templateItemsQuery.data ?? []).filter(
      (t) => t.template === templateId,
    )
    if (templateItems.length === 0) {
      toast('Questo modello è vuoto')
      return
    }
    const { added, skipped } = await applyTemplate(
      queryClient,
      templateItems,
      toBuy,
      user?.id,
    )
    const templateName =
      templatesQuery.data?.find((t) => t.id === templateId)?.name ?? 'modello'
    toast(
      `«${templateName}»: aggiunte ${added} voci${skipped > 0 ? `, saltate ${skipped} già presenti` : ''}`,
    )
    setTemplateId('')
  }

  const onToggle = async (item: ShoppingItem) => {
    const next = item.status === 'to_buy' ? 'bought' : 'to_buy'
    const sentNow = await setShoppingStatus(queryClient, item, next)
    if (!sentNow) {
      toast('Sei offline: la modifica verrà sincronizzata', 'offline')
    }
  }

  const onDelete = async (item: ShoppingItem) => {
    const sentNow = await mutateOrQueue(
      { kind: 'delete', collection: 'shopping_items', recordId: item.id },
      () => deleteRecord('shopping_items', item.id),
    )
    invalidate(queryClient, 'shopping_items')
    toast(sentNow ? `«${item.name}» rimosso` : 'Sei offline: verrà rimosso al ritorno della rete', sentNow ? 'ok' : 'offline')
  }

  const onToPantry = async (item: ShoppingItem) => {
    try {
      await moveShoppingToPantry(queryClient, item, user?.id)
      toast(`«${item.name}» è ora in dispensa`)
    } catch {
      toast('Operazione non riuscita. Riprova.', 'offline')
    }
  }

  const loading =
    shoppingQuery.isLoading || frequentQuery.isLoading || categoriesQuery.isLoading

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">Spesa</h1>
          <p className="text-sm text-stone-500">
            {toBuy.length === 0
              ? 'Niente da comprare'
              : `${toBuy.length} ${toBuy.length === 1 ? 'voce da comprare' : 'voci da comprare'}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-primary shrink-0"
        >
          {showForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
          Aggiungi
        </button>
      </div>

      {showForm && (
        <form onSubmit={onSubmit} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
          <div className="md:col-span-2">
            <Label>Prodotto</Label>
            <input
              autoFocus
              value={name}
              onChange={(e) => onPickFrequentName(e.target.value)}
              list="frequent-names"
              placeholder="Es. Latte intero"
              className="field"
              required
            />
            <datalist id="frequent-names">
              {frequent.map((f) => (
                <option key={f.id} value={f.name} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Quantità</Label>
              <input
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                inputMode="decimal"
                placeholder="2"
                className="field"
              />
            </div>
            <div>
              <Label>Unità</Label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pz, kg, L…"
                className="field"
              />
            </div>
          </div>
          <div>
            <Label>Reparto</Label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="field"
            >
              <option value="">Altro / da decidere</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon ? `${c.icon} ` : ''}
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Nota (facoltativa)</Label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. quello senza lattosio"
              className="field"
            />
          </div>
          <button type="submit" className="btn-primary w-full md:col-span-2">
            <ShoppingCart className="size-5" />
            Aggiungi alla lista
          </button>
        </form>
      )}

      {frequent.length > 0 && (
        <section>
          <SectionTitle>Prodotti abituali</SectionTitle>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible">
            {frequent.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onAddFrequent(f)}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-stone-300 bg-paper px-4 text-sm font-semibold text-ink shadow-sm transition active:scale-95"
              >
                <Sparkles className="size-4 text-leaf" />
                {f.name}
                {formatQuantity(f.default_quantity) && (
                  <span className="font-normal text-stone-400">
                    ×{formatQuantity(f.default_quantity)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {(templatesQuery.data?.length ?? 0) > 0 && (
        <section className="card flex items-center gap-3 md:max-w-xl">
          <LayoutTemplate className="size-6 shrink-0 text-leaf" />
          <div className="min-w-0 flex-1">
            <label htmlFor="template-select" className="text-sm font-semibold text-ink">
              Spesa tipo
            </label>
            <select
              id="template-select"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="field mt-1 !py-2.5"
            >
              <option value="">Scegli un modello…</option>
              {(templatesQuery.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={onApplyTemplate}
            disabled={!templateId}
            className="btn-primary shrink-0 !px-4"
          >
            Applica
          </button>
        </section>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-stone-400">Caricamento…</p>
      ) : toBuy.length === 0 ? (
        <EmptyState>
          La lista è vuota. Aggiungi qualcosa con il pulsante in alto
          {frequent.length > 0 ? ' o tocca un prodotto abituale' : ''}.
        </EmptyState>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <section key={group.label}>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-stone-500">
                {group.icon && <span aria-hidden>{group.icon}</span>}
                {group.label}
                <span className="font-medium normal-case text-stone-400">
                  · {group.items.length}
                </span>
              </h3>
              <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
                {group.items.map((item) => (
                  <li key={item.id} className="flex items-center gap-1 px-3 py-1.5">
                    <button
                      type="button"
                      onClick={() => onToggle(item)}
                      aria-label={`Segna ${item.name} come comprato`}
                      className="flex size-12 shrink-0 items-center justify-center rounded-full text-leaf transition active:scale-90"
                    >
                      <Circle className="size-8" strokeWidth={1.8} />
                    </button>
                    <div className="min-w-0 flex-1 py-1">
                      <p className="font-semibold text-ink">
                        {item.name}
                        {formatQuantity(item.quantity, item.unit) && (
                          <span className="font-normal text-stone-500">
                            {' '}
                            · {formatQuantity(item.quantity, item.unit)}
                          </span>
                        )}
                      </p>
                      {item.note && (
                        <p className="truncate text-sm text-stone-400">{item.note}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDelete(item)}
                      aria-label={`Rimuovi ${item.name}`}
                      className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {bought.length > 0 && (
        <section>
          <button
            type="button"
            onClick={() => setShowBought((v) => !v)}
            className="mb-3 flex w-full items-center justify-between"
          >
            <span className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
              <Check className="size-5 text-leaf" strokeWidth={3} />
              Comprati ({bought.length})
            </span>
            <ChevronDown
              className={cn('size-5 text-stone-400 transition-transform', showBought && 'rotate-180')}
            />
          </button>
          {showBought && (
            <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
              {bought.map((item) => (
                <li key={item.id} className="flex items-center gap-1 px-3 py-1.5 opacity-80">
                  <button
                    type="button"
                    onClick={() => onToggle(item)}
                    aria-label={`Rimetti ${item.name} nella lista`}
                    className="flex size-12 shrink-0 items-center justify-center rounded-full text-white"
                  >
                    <span className="flex size-8 items-center justify-center rounded-full bg-leaf">
                      <Check className="size-5" strokeWidth={3} />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1 py-1">
                    <p className="font-medium text-stone-500 line-through decoration-stone-300">
                      {item.name}
                      {formatQuantity(item.quantity, item.unit) && (
                        <span className="no-underline"> · {formatQuantity(item.quantity, item.unit)}</span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToPantry(item)}
                    aria-label={`Metti ${item.name} in dispensa`}
                    className="btn-ghost !min-h-10 shrink-0 !px-3 text-sm"
                  >
                    <PackagePlus className="size-4" />
                    Dispensa
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item)}
                    aria-label={`Elimina ${item.name}`}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 active:text-red-600"
                  >
                    <Trash2 className="size-5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 flex items-center gap-1.5 text-xs text-stone-400">
            <Undo2 className="size-3.5" />
            Tocca la spunta verde per rimettere un prodotto in lista.
          </p>
        </section>
      )}
    </div>
  )
}
