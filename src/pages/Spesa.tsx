import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  Circle,
  LayoutTemplate,
  PackagePlus,
  Pencil,
  Plus,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { useCollection, createRecord, updateRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
import {
  addShoppingItem,
  applyTemplate,
  invalidate,
  moveShoppingToPantry,
  setShoppingStatus,
} from '../lib/actions'
import { mutateOrQueue } from '../lib/queue'
import { computeHabits } from '../lib/habits'
import type {
  Category,
  FrequentItem,
  KnownProduct,
  ShoppingItem,
  ShoppingTemplate,
  TemplateItem,
} from '../lib/pb'
import { formatQuantity, normalizeName } from '../lib/utils'
import { categoryDisplayName, EmptyState, Label, SectionTitle } from '../components/ui'
import { cn } from '../lib/cn'

export default function Spesa() {
  const { user } = useAuth()
  const { t } = useLocale()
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
  const [manageMode, setManageMode] = useState(false)
  const [editingFrequentId, setEditingFrequentId] = useState<string | null>(null)
  const [fName, setFName] = useState('')
  const [fQty, setFQty] = useState('')
  const [fUnit, setFUnit] = useState('')
  const [fCategoryId, setFCategoryId] = useState('')
  const [fFavorite, setFFavorite] = useState(false)

  const shoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    expand: 'category,added_by',
  })
  const frequentQuery = useCollection<FrequentItem>('frequent_items', {
    sort: '-is_favorite,-last_used_at',
    expand: 'category',
  })
  const knownQuery = useCollection<KnownProduct>('known_products')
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
      const label = cat ? categoryDisplayName(cat, t) : t('common.other')
      if (!byKey.has(key)) {
        byKey.set(key, { label, icon: cat?.icon, sortOrder: cat?.sort_order ?? 999, items: [] })
      }
      byKey.get(key)!.items.push(item)
    }
    return [...byKey.values()].sort((a, b) => a.sortOrder - b.sortOrder)
  }, [toBuy, categories, t])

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
      toast(t('common.alreadyInList', { name: trimmed }))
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
      toast(t('shopping.addedOffline'), 'offline')
    } else {
      toast(t('shopping.added', { name: trimmed }))
    }
    resetForm()
  }

  interface FrequentChip {
    key: string
    name: string
    quantity?: number
    unit?: string
    note?: string
    categoryId?: string
    frequentId?: string
  }

  // Chip unificate: prima le abitudini vere (storico acquisti + memoria
  // prodotti), poi i prodotti abituali salvati a mano/seed.
  const chips = useMemo<FrequentChip[]>(() => {
    const habits = computeHabits({
      shoppingItems: items,
      knownProducts: knownQuery.data ?? [],
    })
    const fromHabits: FrequentChip[] = habits.slice(0, 8).map((h) => ({
      key: `h-${normalizeName(h.name)}`,
      name: h.name,
      categoryId: h.categoryId,
    }))
    const seen = new Set(fromHabits.map((c) => normalizeName(c.name)))
    const fromSeed: FrequentChip[] = frequent
      .filter((f) => !seen.has(normalizeName(f.name)))
      .map((f) => ({
        key: `s-${normalizeName(f.name)}`,
        name: f.name,
        quantity: f.default_quantity,
        unit: f.unit,
        note: f.note,
        categoryId: f.category,
        frequentId: f.id,
      }))
    return [...fromHabits, ...fromSeed].slice(0, 10)
  }, [items, knownQuery.data, frequent])

  const onAddChip = async (chip: FrequentChip) => {
    if (alreadyActive(chip.name)) {
      toast(t('common.alreadyInList', { name: chip.name }))
      return
    }
    const sentNow = await addShoppingItem(queryClient, {
      name: chip.name,
      quantity: chip.quantity,
      unit: chip.unit,
      note: chip.note,
      category: chip.categoryId,
      added_by: user?.id,
    })
    if (chip.frequentId) {
      updateRecord('frequent_items', chip.frequentId, {
        last_used_at: new Date().toISOString(),
      })
        .then(() => invalidate(queryClient, 'frequent_items'))
        .catch(() => {})
    }
    toast(
      sentNow
        ? t('shopping.added', { name: chip.name })
        : t('shopping.addedOffline'),
      sentNow ? 'ok' : 'offline',
    )
  }

  const frequentByName = (name: string) =>
    frequent.find((f) => normalizeName(f.name) === normalizeName(name))

  const resetFrequentForm = () => {
    setEditingFrequentId(null)
    setFName('')
    setFQty('')
    setFUnit('')
    setFCategoryId('')
    setFFavorite(false)
  }

  const openEditFrequent = (f: FrequentItem) => {
    setEditingFrequentId(f.id)
    setFName(f.name)
    setFQty(f.default_quantity !== undefined ? String(f.default_quantity) : '')
    setFUnit(f.unit ?? '')
    setFCategoryId(f.category ?? '')
    setFFavorite(!!f.is_favorite)
  }

  const onSubmitFrequent = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = fName.trim()
    if (!trimmed) return
    const qty = fQty.trim() ? Number(fQty.trim().replace(',', '.')) : undefined
    const payload: Record<string, unknown> = {
      name: trimmed,
      is_favorite: fFavorite,
      ...(qty !== undefined && !Number.isNaN(qty) ? { default_quantity: qty } : {}),
      ...(fUnit.trim() ? { unit: fUnit.trim() } : { unit: '' }),
      ...(fCategoryId ? { category: fCategoryId } : {}),
    }
    try {
      if (editingFrequentId) {
        await updateRecord('frequent_items', editingFrequentId, payload)
      } else {
        await createRecord('frequent_items', payload)
      }
      invalidate(queryClient, 'frequent_items')
      toast(t('frequentManage.saved', { name: trimmed }))
      resetFrequentForm()
    } catch {
      toast(t('frequentManage.saveFailed'), 'offline')
    }
  }

  const onDeleteFrequent = async (f: FrequentItem) => {
    try {
      await deleteRecord('frequent_items', f.id)
      invalidate(queryClient, 'frequent_items')
      if (editingFrequentId === f.id) resetFrequentForm()
      toast(t('frequentManage.removed', { name: f.name }))
    } catch {
      toast(t('frequentManage.deleteFailed'), 'offline')
    }
  }

  const onToggleBookmark = async (item: ShoppingItem) => {
    const existing = frequentByName(item.name)
    try {
      if (existing) {
        await deleteRecord('frequent_items', existing.id)
        invalidate(queryClient, 'frequent_items')
        toast(t('frequentManage.removed', { name: item.name }))
      } else {
        await createRecord('frequent_items', {
          name: item.name,
          ...(item.quantity !== undefined ? { default_quantity: item.quantity } : {}),
          ...(item.unit ? { unit: item.unit } : {}),
          ...(item.note ? { note: item.note } : {}),
          ...(item.category ? { category: item.category } : {}),
          is_favorite: true,
        })
        invalidate(queryClient, 'frequent_items')
        toast(t('frequentManage.saved', { name: item.name }))
      }
    } catch {
      toast(t('frequentManage.saveFailed'), 'offline')
    }
  }

  const onApplyTemplate = async () => {
    if (!templateId) return
    const templateItems = (templateItemsQuery.data ?? []).filter(
      (item) => item.template === templateId,
    )
    if (templateItems.length === 0) {
      toast(t('shopping.templateEmpty'))
      return
    }
    const { added, skipped } = await applyTemplate(
      queryClient,
      templateItems,
      toBuy,
      user?.id,
    )
    const templateName =
      templatesQuery.data?.find((tpl) => tpl.id === templateId)?.name ?? 'template'
    toast(
      t('shopping.templateApplied', { name: templateName, added }) +
        (skipped > 0 ? t('shopping.templateSkipped', { skipped }) : ''),
    )
    setTemplateId('')
  }

  const onToggle = async (item: ShoppingItem) => {
    const next = item.status === 'to_buy' ? 'bought' : 'to_buy'
    const sentNow = await setShoppingStatus(queryClient, item, next)
    if (!sentNow) {
      toast(t('shopping.statusOffline'), 'offline')
    }
  }

  const onDelete = async (item: ShoppingItem) => {
    const sentNow = await mutateOrQueue(
      { kind: 'delete', collection: 'shopping_items', recordId: item.id },
      () => deleteRecord('shopping_items', item.id),
    )
    invalidate(queryClient, 'shopping_items')
    toast(
      sentNow ? t('shopping.removed', { name: item.name }) : t('shopping.removedOffline'),
      sentNow ? 'ok' : 'offline',
    )
  }

  const onToPantry = async (item: ShoppingItem) => {
    try {
      await moveShoppingToPantry(queryClient, item, user?.id)
      toast(t('shopping.nowInPantry', { name: item.name }))
    } catch {
      toast(t('shopping.actionFailed'), 'offline')
    }
  }

  const loading =
    shoppingQuery.isLoading || frequentQuery.isLoading || categoriesQuery.isLoading

  const toBuyLabel =
    toBuy.length === 0
      ? t('shopping.itemsToBuyNone')
      : toBuy.length === 1
        ? t('shopping.itemsToBuyOne', { count: toBuy.length })
        : t('shopping.itemsToBuyMany', { count: toBuy.length })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">{t('nav.shopping')}</h1>
          <p className="text-sm text-stone-500">{toBuyLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-primary shrink-0"
        >
          {showForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
          {t('shopping.addButton')}
        </button>
      </div>

      {showForm && (
        <form onSubmit={onSubmit} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
          <div className="md:col-span-2">
            <Label>{t('shopping.product')}</Label>
            <input
              autoFocus
              value={name}
              onChange={(e) => onPickFrequentName(e.target.value)}
              list="frequent-names"
              placeholder={t('shopping.productPlaceholder')}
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
              <Label>{t('shopping.quantity')}</Label>
              <input
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                inputMode="decimal"
                placeholder="2"
                className="field"
              />
            </div>
            <div>
              <Label>{t('shopping.unit')}</Label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder={t('shopping.unitPlaceholder')}
                className="field"
              />
            </div>
          </div>
          <div>
            <Label>{t('shopping.category')}</Label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="field"
            >
              <option value="">{t('shopping.categoryNone')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon ? `${c.icon} ` : ''}
                  {categoryDisplayName(c, t)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>{t('shopping.note')}</Label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('shopping.notePlaceholder')}
              className="field"
            />
          </div>
          <button type="submit" className="btn-primary w-full md:col-span-2">
            <ShoppingCart className="size-5" />
            {t('shopping.addToList')}
          </button>
        </form>
      )}

      {(chips.length > 0 || frequent.length > 0) && (
        <section>
          <SectionTitle
            action={
              <button
                type="button"
                onClick={() => {
                  setManageMode((v) => !v)
                  if (manageMode) resetFrequentForm()
                }}
                className="btn-ghost !min-h-10 !px-3.5 text-sm"
              >
                {manageMode ? <X className="size-4" /> : <Pencil className="size-4" />}
                {t('frequentManage.manage')}
              </button>
            }
          >
            {t('shopping.frequentTitle')}
          </SectionTitle>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible">
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => onAddChip(chip)}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-stone-300 bg-paper px-4 text-sm font-semibold text-ink shadow-sm transition active:scale-95"
              >
                <Sparkles className="size-4 text-leaf" />
                {chip.name}
                {formatQuantity(chip.quantity) && (
                  <span className="font-normal text-stone-400">
                    ×{formatQuantity(chip.quantity)}
                  </span>
                )}
              </button>
            ))}
          </div>

          {manageMode && (
            <div className="mt-4 flex flex-col gap-3">
              <p className="text-sm text-stone-500">{t('frequentManage.hint')}</p>
              {frequent.length === 0 ? (
                <EmptyState>{t('frequentManage.empty')}</EmptyState>
              ) : (
                <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
                  {frequent.map((f) => (
                    <li key={f.id} className="flex items-center gap-2 px-3 py-2">
                      <Star
                        className={cn(
                          'size-4 shrink-0',
                          f.is_favorite ? 'fill-amber-400 text-amber-500' : 'text-stone-300',
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">
                          {f.name}
                          {formatQuantity(f.default_quantity, f.unit) && (
                            <span className="font-normal text-stone-500">
                              {' '}
                              · {formatQuantity(f.default_quantity, f.unit)}
                            </span>
                          )}
                        </p>
                        {f.expand?.category && (
                          <p className="truncate text-xs text-stone-400">
                            {categoryDisplayName(f.expand.category, t)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditFrequent(f)}
                        aria-label={t('frequentManage.editAria', { name: f.name })}
                        className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-500 transition active:scale-90 hover:text-leaf-dark"
                      >
                        <Pencil className="size-4.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFrequent(f)}
                        aria-label={t('frequentManage.deleteAria', { name: f.name })}
                        className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                      >
                        <Trash2 className="size-4.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <form onSubmit={onSubmitFrequent} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
                <h3 className="font-display text-base font-semibold text-ink md:col-span-2">
                  {editingFrequentId ? t('frequentManage.editFrequent') : t('frequentManage.addFrequent')}
                </h3>
                <div className="md:col-span-2">
                  <Label>{t('shopping.product')}</Label>
                  <input
                    value={fName}
                    onChange={(e) => setFName(e.target.value)}
                    placeholder={t('frequentManage.namePlaceholder')}
                    className="field"
                    required
                  />
                </div>
                <div>
                  <Label>{t('shopping.quantity')}</Label>
                  <input
                    value={fQty}
                    onChange={(e) => setFQty(e.target.value)}
                    inputMode="decimal"
                    placeholder="2"
                    className="field"
                  />
                </div>
                <div>
                  <Label>{t('shopping.unit')}</Label>
                  <input
                    value={fUnit}
                    onChange={(e) => setFUnit(e.target.value)}
                    placeholder={t('shopping.unitPlaceholder')}
                    className="field"
                  />
                </div>
                <div>
                  <Label>{t('shopping.category')}</Label>
                  <select value={fCategoryId} onChange={(e) => setFCategoryId(e.target.value)} className="field">
                    <option value="">{t('shopping.categoryNone')}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon ? `${c.icon} ` : ''}
                        {categoryDisplayName(c, t)}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={fFavorite}
                    onChange={(e) => setFFavorite(e.target.checked)}
                    className="size-5 shrink-0 accent-[#1e6b52]"
                  />
                  {t('frequentManage.favorite')}
                </label>
                <div className="flex gap-2 md:col-span-2">
                  <button type="submit" className="btn-primary flex-1">
                    {t('frequentManage.save')}
                  </button>
                  <button type="button" onClick={resetFrequentForm} className="btn-ghost">
                    {t('frequentManage.cancel')}
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      )}

      {(templatesQuery.data?.length ?? 0) > 0 && (
        <section className="card flex items-center gap-3 md:max-w-xl">
          <LayoutTemplate className="size-6 shrink-0 text-leaf" />
          <div className="min-w-0 flex-1">
            <label htmlFor="template-select" className="text-sm font-semibold text-ink">
              {t('shopping.templateTitle')}
            </label>
            <select
              id="template-select"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="field mt-1 !py-2.5"
            >
              <option value="">{t('shopping.templatePlaceholder')}</option>
              {(templatesQuery.data ?? []).map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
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
            {t('shopping.apply')}
          </button>
        </section>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
      ) : toBuy.length === 0 ? (
        <EmptyState>
          {frequent.length > 0 ? t('shopping.emptyState') : t('shopping.emptyStateSimple')}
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
                      aria-label={t('shopping.markBought', { name: item.name })}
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
                      aria-label={t('shopping.removeItem', { name: item.name })}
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
              {t('shopping.boughtTitle', { count: bought.length })}
            </span>
            <ChevronDown
              className={cn('size-5 text-stone-400 transition-transform', showBought && 'rotate-180')}
            />
          </button>
          {showBought && (
            <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
              {bought.map((item) => {
                const savedFrequent = frequentByName(item.name)
                return (
                <li key={item.id} className="flex items-center gap-1 px-3 py-1.5 opacity-80">
                  <button
                    type="button"
                    onClick={() => onToggle(item)}
                    aria-label={t('shopping.backToList', { name: item.name })}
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
                    aria-label={t('shopping.putInPantryAria', { name: item.name })}
                    className="btn-ghost !min-h-10 shrink-0 !px-3 text-sm"
                  >
                    <PackagePlus className="size-4" />
                    {t('shopping.putInPantry')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(item)}
                    aria-label={
                      savedFrequent
                        ? t('frequentManage.unbookmarkAria', { name: item.name })
                        : t('frequentManage.bookmarkAria', { name: item.name })
                    }
                    className={cn(
                      'flex size-11 shrink-0 items-center justify-center rounded-full transition active:scale-90',
                      savedFrequent ? 'text-leaf' : 'text-stone-400',
                    )}
                  >
                    {savedFrequent ? (
                      <BookmarkCheck className="size-5" />
                    ) : (
                      <Bookmark className="size-5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item)}
                    aria-label={t('shopping.deleteItem', { name: item.name })}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 active:text-red-600"
                  >
                    <Trash2 className="size-5" />
                  </button>
                </li>
                )
              })}
            </ul>
          )}
          <p className="mt-2 flex items-center gap-1.5 text-xs text-stone-400">
            <Undo2 className="size-3.5" />
            {t('shopping.undoHint')}
          </p>
        </section>
      )}
    </div>
  )
}
