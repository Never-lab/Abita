import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  Check,
  LoaderCircle,
  Minus,
  Package,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react'
import { useCollection, createRecord, updateRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../components/Toast'
// ZXing è pesante: caricalo solo quando si apre davvero lo scanner
const BarcodeScanner = lazy(() => import('../components/BarcodeScanner'))
import { addShoppingItem, finishPantryItem, invalidate } from '../lib/actions'
import { lookupBarcode, type BarcodeProduct } from '../lib/barcode'
import {
  chipLabel,
  computeCoverage,
  estimateTotals,
  groupById,
  GROUP_TO_CATEGORY_NAME,
  kcalPer100g,
  mapFoodGroup,
  shelfLifeHint,
  type FoodGroup,
} from '../lib/nutrition'
import { parseGs1 } from '../lib/gs1'
import type { Category, PantryItem, ShoppingItem } from '../lib/pb'
import {
  addDaysISO,
  dateFieldValue,
  dateFromField,
  expiryLabel,
  formatDateIT,
  formatQuantity,
  isExpired,
  normalizeName,
  todayISO,
} from '../lib/utils'
import { Badge, EmptyState, Label } from '../components/ui'
import { cn } from '../lib/cn'

interface LookupMsg {
  tone: 'ok' | 'warn' | 'error'
  text: string
}

export default function Dispensa() {
  const { user } = useAuth()
  const toast = useToast()
  const queryClient = useQueryClient()

  const [showForm, setShowForm] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('')
  const [note, setNote] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [expiry, setExpiry] = useState('')
  const [barcode, setBarcode] = useState('')
  const [scanned, setScanned] = useState<BarcodeProduct | null>(null)
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupMsg, setLookupMsg] = useState<LookupMsg | null>(null)

  const pantryQuery = useCollection<PantryItem>('pantry_items', { expand: 'category' })
  const categoriesQuery = useCollection<Category>('categories', { sort: 'sort_order' })
  const shoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    filter: "status = 'to_buy'",
  })

  const items = useMemo(() => {
    const all = pantryQuery.data ?? []
    return [...all].sort((a, b) => {
      const ea = dateFromField(a.expiry_date)
      const eb = dateFromField(b.expiry_date)
      if (ea && eb) return ea.localeCompare(eb) || a.name.localeCompare(b.name)
      if (ea) return -1
      if (eb) return 1
      return a.name.localeCompare(b.name)
    })
  }, [pantryQuery.data])

  const categories = categoriesQuery.data ?? []
  // Se l'utente rinomina il prodotto a mano, il gruppo della scansione non vale più.
  const formGroup =
    (scanned && normalizeName(name) === normalizeName(scanned.name)
      ? scanned.foodGroup
      : '') || mapFoodGroup({ name })
  const shelfHint = shelfLifeHint(formGroup)
  const chipDays = useMemo(
    () =>
      [...new Set([shelfHint?.days, 7, 30, 90, 180].filter((d): d is number => !!d))],
    [shelfHint],
  )
  const coverage = useMemo(() => computeCoverage(items), [items])
  const totals = useMemo(() => estimateTotals(items), [items])

  const doLookup = async (rawCode: string, expiryHint?: string) => {
    const code = rawCode.replace(/\D/g, '')
    if (code.length < 8) {
      setLookupMsg({ tone: 'warn', text: 'Il codice deve avere almeno 8 cifre.' })
      return
    }
    setLookupBusy(true)
    setLookupMsg(null)
    try {
      const product = await lookupBarcode(code)
      if (!product) {
        setBarcode(code)
        setScanned(null)
        setLookupMsg({
          tone: 'warn',
          text: `Codice ${code}: prodotto non trovato su Open Food Facts. Inserisci i dati a mano (il codice resta salvato).${
            expiryHint ? ` Scadenza letta dal codice 2D: ${formatDateIT(expiryHint)} (già inserita nel modulo).` : ''
          }`,
        })
        return
      }
      setScanned(product)
      setBarcode(product.barcode)
      setName(product.name)
      if (product.quantity !== undefined) setQuantity(String(product.quantity))
      if (product.unit) setUnit(product.unit)
      const suggestedCategory = GROUP_TO_CATEGORY_NAME[product.foodGroup]
      if (suggestedCategory) {
        const cat = categories.find((c) => c.name === suggestedCategory)
        if (cat) setCategoryId(cat.id)
      }
      const kcal = product.nutriments['energy-kcal_100g']
      const bits = [
        product.brand || null,
        product.quantity !== undefined
          ? `${product.quantity} ${product.unit ?? ''}`.trim()
          : null,
        kcal !== undefined ? `${Math.round(kcal)} kcal/100g` : null,
      ].filter(Boolean)
      setLookupMsg({
        tone: 'ok',
        text: `Trovato: ${product.name}${bits.length ? ` · ${bits.join(' · ')}` : ''}. Controlla quantità e scadenza, poi salva.${
          expiryHint ? ` Scadenza letta dal codice 2D: ${formatDateIT(expiryHint)} (già inserita).` : ''
        }`,
      })
    } catch (err) {
      console.warn('[barcode] lookup fallito', err)
      setLookupMsg({
        tone: 'error',
        text: 'Ricerca non riuscita (rete assente o servizio non raggiungibile). Puoi compilare a mano.',
      })
    } finally {
      setLookupBusy(false)
    }
  }

  const onDetected = (rawCode: string) => {
    // I codici 2D GS1 possono contenere GTIN e scadenza (AI 17) sulla confezione:
    // estraili prima della ricerca, così la data arriva in automatico quando c'è.
    const gs1 = parseGs1(rawCode)
    setScannerOpen(false)
    setShowForm(true)
    if (gs1.expiryISO) setExpiry(gs1.expiryISO)
    void doLookup(gs1.gtin || rawCode, gs1.expiryISO)
  }

  const resetForm = () => {
    setName('')
    setQuantity('')
    setUnit('')
    setNote('')
    setCategoryId('')
    setExpiry('')
    setBarcode('')
    setScanned(null)
    setLookupMsg(null)
    setShowForm(false)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    const qty = quantity.trim() ? Number(quantity.trim().replace(',', '.')) : undefined
    const digits = barcode.replace(/\D/g, '')
    const foodGroup = formGroup || mapFoodGroup({ name: trimmed })
    try {
      await createRecord('pantry_items', {
        name: trimmed,
        ...(qty !== undefined && !Number.isNaN(qty) ? { quantity: qty } : {}),
        ...(unit.trim() ? { unit: unit.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(categoryId ? { category: categoryId } : {}),
        ...(expiry ? { expiry_date: dateFieldValue(expiry) } : {}),
        ...(user?.id ? { added_by: user.id } : {}),
        ...(digits.length >= 8 ? { barcode: digits } : {}),
        ...(scanned?.brand ? { brand: scanned.brand } : {}),
        ...(scanned?.imageUrl ? { image_url: scanned.imageUrl } : {}),
        ...(scanned && Object.keys(scanned.nutriments).length > 0
          ? { nutriments: scanned.nutriments }
          : {}),
        ...(foodGroup ? { food_group: foodGroup } : {}),
      })
      invalidate(queryClient, 'pantry_items')
      toast(`«${trimmed}» aggiunto alla dispensa`)
      resetForm()
    } catch {
      toast('Non sono riuscito a salvarlo. Controlla la connessione.', 'offline')
    }
  }

  const onStepQuantity = async (item: PantryItem, delta: number) => {
    const next = Math.max(0, (item.quantity ?? 1) + delta)
    try {
      await updateRecord('pantry_items', item.id, { quantity: next })
      invalidate(queryClient, 'pantry_items')
    } catch {
      toast('Non sono riuscito ad aggiornare la quantità', 'offline')
    }
  }

  const onFinished = async (item: PantryItem) => {
    const result = await finishPantryItem(
      queryClient,
      item,
      shoppingQuery.data ?? [],
      user?.id,
    )
    if (result === 'duplicate') {
      toast(`«${item.name}» è già nella lista della spesa`)
    } else if (result === 'queued') {
      toast('Sei offline: andrà in spesa al ritorno della rete', 'offline')
    } else {
      toast(`«${item.name}» finito: aggiunto alla spesa`)
    }
  }

  const onDelete = async (item: PantryItem) => {
    try {
      await deleteRecord('pantry_items', item.id)
      invalidate(queryClient, 'pantry_items')
      toast(`«${item.name}» rimosso dalla dispensa`)
    } catch {
      toast('Non sono riuscito a rimuoverlo', 'offline')
    }
  }

  const onAddMissingGroup = async (group: FoodGroup) => {
    const active = shoppingQuery.data ?? []
    if (active.some((s) => normalizeName(s.name) === normalizeName(group.shoppingName))) {
      toast(`«${group.shoppingName}» è già nella lista della spesa`)
      return
    }
    const sentNow = await addShoppingItem(queryClient, {
      name: group.shoppingName,
      added_by: user?.id,
    })
    toast(
      sentNow
        ? `«${group.shoppingName}» aggiunto alla spesa`
        : 'Sei offline: verrà aggiunto al ritorno della rete',
      sentNow ? 'ok' : 'offline',
    )
  }

  const lookupToneClass =
    lookupMsg?.tone === 'ok'
      ? 'bg-leaf-soft text-leaf-dark'
      : lookupMsg?.tone === 'error'
        ? 'bg-red-50 text-red-700'
        : 'bg-amber-50 text-amber-800'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">Dispensa</h1>
          <p className="text-sm text-stone-500">
            {items.length === 0
              ? 'Niente in dispensa'
              : `${items.length} ${items.length === 1 ? 'prodotto' : 'prodotti'} in casa`}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="btn-ghost"
          >
            <ScanBarcode className="size-5 text-leaf" />
            Scansiona
          </button>
          <button type="button" onClick={() => setShowForm((v) => !v)} className="btn-primary">
            {showForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
            Aggiungi
          </button>
        </div>
      </div>

      <Suspense fallback={null}>
        <BarcodeScanner
          open={scannerOpen}
          onDetected={onDetected}
          onClose={() => setScannerOpen(false)}
        />
      </Suspense>

      {showForm && (
        <form onSubmit={onSubmit} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
          <div className="md:col-span-2">
            <Label>Codice a barre (EAN)</Label>
            <div className="flex gap-2">
              <input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void doLookup(barcode)
                  }
                }}
                inputMode="numeric"
                placeholder="8006900010606"
                className="field min-w-0 flex-1"
                aria-label="Codice a barre"
              />
              <button
                type="button"
                onClick={() => void doLookup(barcode)}
                disabled={lookupBusy || barcode.replace(/\D/g, '').length < 8}
                className="btn-ghost shrink-0 disabled:opacity-40"
              >
                {lookupBusy ? (
                  <LoaderCircle className="size-5 animate-spin" />
                ) : (
                  <Search className="size-5" />
                )}
                Cerca
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                aria-label="Scansiona con la fotocamera"
                className="btn-ghost shrink-0 !px-3.5"
              >
                <ScanBarcode className="size-5 text-leaf" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-stone-400">
              Con la fotocamera o digitando il codice: nome, marca, quantità e valori
              nutrizionali si compilano da soli da Open Food Facts.
            </p>
            {lookupMsg && (
              <p className={cn('mt-2 rounded-2xl px-3.5 py-2.5 text-sm font-medium', lookupToneClass)}>
                {lookupMsg.text}
              </p>
            )}
          </div>

          <div className="md:col-span-2">
            <Label>Prodotto</Label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Es. Olio d'oliva"
              className="field"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Quantità</Label>
              <input
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                inputMode="decimal"
                placeholder="1"
                className="field"
              />
            </div>
            <div>
              <Label>Unità</Label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="bottiglia, kg, pz…"
                className="field"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Categoria</Label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="field"
              >
                <option value="">Nessuna</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon ? `${c.icon} ` : ''}
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Scadenza (facoltativa)</Label>
              <input
                type="date"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
                className="field"
              />
              {shelfHint && (
                <p className="mt-1.5 text-xs text-stone-400">
                  Di solito {shelfHint.label}. Tocca una durata per calcolarla da
                  oggi, poi correggi con la data vera stampata sulla confezione.
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chipDays.map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setExpiry(addDaysISO(todayISO(), days))}
                    className={cn(
                      'min-h-10 rounded-full border px-3 text-xs font-semibold transition active:scale-95',
                      shelfHint?.days === days
                        ? 'border-leaf bg-leaf-soft text-leaf-dark'
                        : 'border-stone-300 bg-white text-stone-600',
                    )}
                  >
                    {chipLabel(days)}
                    {shelfHint?.days === days ? ' · tipica' : ''}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div>
            <Label>Nota (facoltativa)</Label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. aperto, in cantina…"
              className="field"
            />
          </div>
          <button type="submit" className="btn-primary w-full md:col-span-2">
            <Package className="size-5" />
            Salva in dispensa
          </button>
        </form>
      )}

      {items.length > 0 && (
        <section className="card">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold tracking-tight text-ink md:text-2xl">
              Copertura alimentare
            </h2>
            {coverage.missing.length === 0 ? (
              <Badge tone="green">Completa</Badge>
            ) : (
              <Badge tone="amber">
                {coverage.missing.length}{' '}
                {coverage.missing.length === 1 ? 'gruppo mancante' : 'gruppi mancanti'}
              </Badge>
            )}
          </div>
          <p className="mb-3 text-sm text-stone-500">
            Gruppi presenti in dispensa. Tocca un gruppo mancante per aggiungerlo alla spesa.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {coverage.present.map((g) => (
              <div
                key={g.id}
                className="flex items-center gap-2 rounded-2xl bg-leaf-soft px-3 py-2.5 text-sm font-semibold text-leaf-dark"
              >
                <span aria-hidden>{g.icon}</span>
                <span className="min-w-0 flex-1 truncate">{g.label}</span>
                <span className="text-xs font-bold text-leaf">×{coverage.counts[g.id]}</span>
                <Check className="size-4 shrink-0" strokeWidth={3} />
              </div>
            ))}
            {coverage.missing.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onAddMissingGroup(g)}
                className="flex items-center gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50 px-3 py-2.5 text-left text-sm font-semibold text-amber-800 transition active:scale-[0.98]"
                aria-label={`Aggiungi ${g.label} alla spesa`}
              >
                <span aria-hidden>{g.icon}</span>
                <span className="min-w-0 flex-1 truncate">Manca: {g.label}</span>
                <Plus className="size-4 shrink-0" strokeWidth={3} />
              </button>
            ))}
          </div>
          {totals.counted > 0 && (
            <p className="mt-3 text-xs text-stone-400">
              Scorte stimate dalle etichette: circa{' '}
              <strong className="text-stone-600">
                {totals.kcal.toLocaleString('it-IT')} kcal
              </strong>{' '}
              e{' '}
              <strong className="text-stone-600">{totals.proteinG} g di proteine</strong> in{' '}
              {totals.counted} {totals.counted === 1 ? 'prodotto' : 'prodotti'}
              {totals.counted < items.length
                ? ` (gli altri ${items.length - totals.counted} non hanno etichetta completa)`
                : ''}
              . Valore indicativo, non un consiglio medico.
            </p>
          )}
        </section>
      )}

      {pantryQuery.isLoading ? (
        <p className="py-10 text-center text-sm text-stone-400">Caricamento…</p>
      ) : items.length === 0 ? (
        <EmptyState>
          La dispensa è vuota. Aggiungi i prodotti che hai in casa — anche scansionando
          il codice a barre — e ti avviseremo quando stanno per scadere.
        </EmptyState>
      ) : (
        <ul className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const exp = dateFromField(item.expiry_date)
            const expired = exp ? isExpired(exp) : false
            const soon = exp ? !expired && expiryLabel(exp).startsWith('Scade') && (exp <= expiryPlusDays(3)) : false
            const qtyLabel = formatQuantity(item.quantity, item.unit)
            const kcal = kcalPer100g(item)
            const groupLabel =
              groupById(item.food_group || mapFoodGroup({ name: item.name }))?.label
            const subLabel = [item.brand || null, groupLabel || null].filter(Boolean).join(' · ')
            return (
              <li key={item.id} className="card flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="size-11 shrink-0 rounded-2xl bg-stone-100 object-cover"
                    />
                  ) : (
                    <span
                      className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-2xl',
                        expired
                          ? 'bg-red-100 text-red-600'
                          : soon
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-leaf-soft text-leaf-dark',
                      )}
                    >
                      <Package className="size-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">
                      {item.name}
                      {qtyLabel && <span className="font-normal text-stone-500"> · {qtyLabel}</span>}
                    </p>
                    {subLabel && (
                      <p className="truncate text-xs font-medium text-stone-400">{subLabel}</p>
                    )}
                    {item.note && <p className="truncate text-sm text-stone-400">{item.note}</p>}
                    {exp ? (
                      <p
                        className={cn(
                          'mt-0.5 flex flex-wrap items-center gap-1 text-sm font-medium',
                          expired ? 'text-red-600' : soon ? 'text-honey' : 'text-stone-500',
                        )}
                      >
                        <CalendarClock className="size-4" />
                        {expiryLabel(exp)} · {exp.split('-').reverse().join('/')}
                        {kcal !== undefined && (
                          <span className="font-normal text-stone-400">· {kcal} kcal/100g</span>
                        )}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-sm text-stone-400">
                        Nessuna scadenza
                        {kcal !== undefined && (
                          <span> · {kcal} kcal/100g</span>
                        )}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDelete(item)}
                    aria-label={`Rimuovi ${item.name} dalla dispensa`}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                  >
                    <Trash2 className="size-5" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center rounded-2xl border border-stone-200 bg-white">
                    <button
                      type="button"
                      onClick={() => onStepQuantity(item, -1)}
                      aria-label="Diminuisci quantità"
                      className="flex size-11 items-center justify-center text-stone-600 active:scale-90"
                    >
                      <Minus className="size-5" />
                    </button>
                    <span className="min-w-10 text-center text-sm font-bold text-ink">
                      {item.quantity ?? '–'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStepQuantity(item, 1)}
                      aria-label="Aumenta quantità"
                      className="flex size-11 items-center justify-center text-stone-600 active:scale-90"
                    >
                      <Plus className="size-5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onFinished(item)}
                    className="btn-primary ml-auto !min-h-11 whitespace-nowrap !px-4 text-sm"
                  >
                    <ShoppingCart className="size-4" />
                    Finito → spesa
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// piccolo helper locale: data tra X giorni in formato confrontabile con stringhe ISO
function expiryPlusDays(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
