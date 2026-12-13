import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  Check,
  LoaderCircle,
  Minus,
  Package,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react'
import { useCollection, createRecord, updateRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
// ZXing è pesante: caricalo solo quando si apre davvero lo scanner
const BarcodeScanner = lazy(() => import('../components/BarcodeScanner'))
import {
  addShoppingItem,
  findKnownProduct,
  finishPantryItem,
  invalidate,
  rememberProduct,
} from '../lib/actions'
import { lookupBarcode, searchProductsByName, type BarcodeProduct } from '../lib/barcode'
import {
  assessQuality,
  classifyProduct,
  computeCoverage,
  estimateTotals,
  groupById,
  GROUP_TO_CATEGORY_NAME,
  kcalPer100g,
  mapFoodGroup,
  rolesForSignals,
  shelfLifeDays,
  type FoodGroup,
} from '../lib/nutrition'
import { parseGs1 } from '../lib/gs1'
import { localeTag } from '../lib/i18n'
import { computeHabits, type Habit } from '../lib/habits'
import type { AppMeta, Category, KnownProduct, MealEntry, PantryItem, ShoppingItem } from '../lib/pb'
import {
  addDaysISO,
  dateFieldValue,
  dateFromField,
  daysUntil,
  expiryLabel,
  formatDateIT,
  formatQuantity,
  isExpired,
  normalizeName,
  todayISO,
} from '../lib/utils'
import { Badge, categoryDisplayName, EmptyState, Label } from '../components/ui'
import { cn } from '../lib/cn'

function nutriscoreColor(grade?: string): string {
  switch (grade?.toLowerCase()) {
    case 'a':
      return 'bg-emerald-600'
    case 'b':
      return 'bg-lime-600'
    case 'c':
      return 'bg-amber-500'
    case 'd':
      return 'bg-orange-600'
    case 'e':
      return 'bg-red-600'
    default:
      return 'bg-stone-400'
  }
}

/** Miniatura OFF: la stessa immagine a risoluzione piena spreca banda/CPU. */
function thumbUrl(url?: string): string | undefined {
  return url?.replace(/\.(\d+)\.jpg$/, '.200.jpg')
}

interface LookupMsg {
  tone: 'ok' | 'warn' | 'error'
  text: string
}

export default function Dispensa() {
  const { user, canWrite } = useAuth()
  const { t } = useLocale()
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
  const [showContribute, setShowContribute] = useState(false)
  const [editingPantryId, setEditingPantryId] = useState<string | null>(null)
  const [eName, setEName] = useState('')
  const [eQuantity, setEQuantity] = useState('')
  const [eUnit, setEUnit] = useState('')
  const [eNote, setENote] = useState('')
  const [eCategoryId, setECategoryId] = useState('')
  const [eExpiry, setEExpiry] = useState('')
  const [eBusy, setEBusy] = useState(false)
  const [nameSearch, setNameSearch] = useState('')
  const [nameSearching, setNameSearching] = useState(false)
  const [nameResults, setNameResults] = useState<
    Array<{ code?: string; name: string; brand?: string; source: 'off' | 'local' }>
  >([])

  const pantryQuery = useCollection<PantryItem>('pantry_items', { expand: 'category' })
  const categoriesQuery = useCollection<Category>('categories', { sort: 'sort_order' })
  const shoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    filter: "status = 'to_buy'",
  })
  const allShoppingQuery = useCollection<ShoppingItem>('shopping_items', {
    expand: 'category',
  })
  const knownQuery = useCollection<KnownProduct>('known_products')
  const mealsQuery = useCollection<MealEntry>('meal_entries')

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
  const hintDays = shelfLifeDays(formGroup)
  const hintText = hintDays ? t(`shelfHints.${formGroup}`) : undefined
  const chipDays = useMemo(
    () => [...new Set([hintDays, 7, 30, 90, 180].filter((d): d is number => !!d))],
    [hintDays],
  )
  const coverage = useMemo(() => computeCoverage(items), [items])

  // Per ogni gruppo mancante: il prodotto più frequente delle tue abitudini
  // in quel gruppo, se non è già in dispensa o in lista.
  const coverageSuggestions = useMemo(() => {
    const habits = computeHabits({
      shoppingItems: allShoppingQuery.data ?? [],
      knownProducts: knownQuery.data ?? [],
      mealEntries: mealsQuery.data ?? [],
    })
    const pantryNameSet = new Set(items.map((p) => normalizeName(p.name)))
    const activeNameSet = new Set(
      (shoppingQuery.data ?? []).map((s) => normalizeName(s.name)),
    )
    return coverage.missing.flatMap((group) => {
      const candidate = habits.find(
        (h) =>
          h.foodGroup === group.id &&
          !pantryNameSet.has(normalizeName(h.name)) &&
          !activeNameSet.has(normalizeName(h.name)),
      )
      return candidate ? [{ group, habit: candidate }] : []
    })
  }, [allShoppingQuery.data, knownQuery.data, mealsQuery.data, items, shoppingQuery.data, coverage.missing])

  const onAddHabitProduct = async (habit: Habit) => {
    const active = shoppingQuery.data ?? []
    if (active.some((s) => normalizeName(s.name) === normalizeName(habit.name))) {
      toast(t('common.alreadyInList', { name: habit.name }))
      return
    }
    const sentNow = await addShoppingItem(queryClient, {
      name: habit.name,
      category: habit.categoryId,
      added_by: user?.id,
    })
    toast(
      sentNow
        ? t('pantry.groupAddedToList', { name: habit.name })
        : t('pantry.groupAddedOffline'),
      sentNow ? 'ok' : 'offline',
    )
  }
  const totals = useMemo(() => estimateTotals(items), [items])
  const groupLabel = (g: FoodGroup) => t(`groups.${g.id}.label`)

  const doLookup = async (rawCode: string, expiryHint?: string) => {
    const code = rawCode.replace(/\D/g, '')
    if (code.length < 8) {
      setLookupMsg({ tone: 'warn', text: t('pantry.codeTooShort') })
      return
    }
    setLookupBusy(true)
    setLookupMsg(null)
    const expiryNote = expiryHint
      ? ` ${t('pantry.expiryFromCode', { date: formatDateIT(expiryHint) })}`
      : ''
    try {
      // Prima la memoria locale: se questo EAN è già stato inserito (o trovato
      // su Open Food Facts in passato), ritrovi i dati anche offline.
      const known = await findKnownProduct(code)
      if (known?.name) {
        setScanned({
          barcode: code,
          name: known.name,
          brand: known.brand ?? '',
          quantity: known.quantity,
          unit: known.unit,
          imageUrl: known.image_url,
          nutriments: (known.nutriments as Record<string, number> | undefined) ?? {},
          nutriscore: known.nutriscore,
          novaGroup: known.nova_group,
          categoriesTags: known.categories_tags ?? [],
          pnns1: known.pnns1,
          pnns2: known.pnns2,
          roles: rolesForSignals({
            roles: known.roles,
            name: known.name,
            categoriesTags: known.categories_tags,
            pnns1: known.pnns1,
            pnns2: known.pnns2,
            nutriments: known.nutriments,
            nutriscore: known.nutriscore,
          }),
          foodGroup: known.food_group ?? '',
        })
        setBarcode(code)
        setName(known.name)
        if (known.quantity !== undefined) setQuantity(String(known.quantity))
        if (known.unit) setUnit(known.unit)
        if (known.category) setCategoryId(known.category)
        const knownKcal = known.nutriments?.['energy-kcal_100g']
        const knownBits = [
          known.brand || null,
          known.quantity !== undefined
            ? `${known.quantity} ${known.unit ?? ''}`.trim()
            : null,
          knownKcal !== undefined
            ? t('pantry.kcalSuffix', { kcal: Math.round(knownKcal) })
            : null,
        ].filter(Boolean)
        setShowContribute(false)
        setLookupMsg({
          tone: 'ok',
          text:
            t('pantry.foundLocal', {
              name: known.name,
              bits: knownBits.length ? ` · ${knownBits.join(' · ')}` : '',
            }) + expiryNote,
        })
        return
      }

      const product = await lookupBarcode(code)
      if (!product) {
        setBarcode(code)
        setScanned(null)
        setShowContribute(true)
        setLookupMsg({
          tone: 'warn',
          text: t('pantry.notFound', { code }) + expiryNote,
        })
        return
      }
      setScanned(product)
      setBarcode(product.barcode)
      setName(product.name)
      if (product.quantity !== undefined) setQuantity(String(product.quantity))
      if (product.unit) setUnit(product.unit)
      setShowContribute(false)
      const suggestedCategory = GROUP_TO_CATEGORY_NAME[product.foodGroup]
      let suggestedCategoryId = ''
      if (suggestedCategory) {
        const cat = categories.find((c) => c.code === suggestedCategory)
        if (cat) {
          setCategoryId(cat.id)
          suggestedCategoryId = cat.id
        }
      }
      const kcal = product.nutriments['energy-kcal_100g']
      const bits = [
        product.brand || null,
        product.quantity !== undefined
          ? `${product.quantity} ${product.unit ?? ''}`.trim()
          : null,
        kcal !== undefined ? t('pantry.kcalSuffix', { kcal: Math.round(kcal) }) : null,
      ].filter(Boolean)
      setLookupMsg({
        tone: 'ok',
        text:
          t('pantry.found', {
            name: product.name,
            bits: bits.length ? ` · ${bits.join(' · ')}` : '',
          }) + expiryNote,
      })
      // Memorizza anche i dati Open Food Facts: alla prossima scansione
      // dello stesso EAN li ritroverai subito, anche senza rete.
      void rememberProduct({
        barcode: product.barcode,
        name: product.name,
        brand: product.brand || undefined,
        quantity: product.quantity,
        unit: product.unit,
        category: suggestedCategoryId || undefined,
        foodGroup: product.foodGroup || undefined,
        imageUrl: product.imageUrl,
        nutriments: product.nutriments,
        nutriscore: product.nutriscore,
        novaGroup: product.novaGroup,
        roles: product.roles,
        categoriesTags: product.categoriesTags,
        pnns1: product.pnns1,
        pnns2: product.pnns2,
      }).catch(() => {})
    } catch (err) {
      console.warn('[barcode] lookup fallito', err)
      setShowContribute(false)
      const httpMatch = err instanceof Error ? err.message.match(/^HTTP (\d+)$/) : null
      setLookupMsg({
        tone: 'error',
        text:
          (httpMatch
            ? t('pantry.lookupHttpError', { status: httpMatch[1] })
            : t('pantry.lookupFailed')) + expiryNote,
      })
    } finally {
      setLookupBusy(false)
    }
  }

  // Ricerca per nome (fallback quando l'EAN non è leggibile): prima la
  // memoria locale, poi Open Food Facts; la selezione carica il dettaglio
  // completo con lo stesso flusso della scansione barcode.
  const onSearchByName = async () => {
    const q = nameSearch.trim()
    if (q.length < 3) {
      setLookupMsg({ tone: 'warn', text: t('pantry.searchNameTooShort') })
      return
    }
    setNameSearching(true)
    setLookupMsg(null)
    const qLower = q.toLowerCase()
    const localHits = (knownQuery.data ?? [])
      .filter((k) => k.name.toLowerCase().includes(qLower))
      .slice(0, 3)
      .map((k) => ({ code: k.barcode, name: k.name, brand: k.brand ?? '', source: 'local' as const }))
    let remoteHits: Array<{ code: string; name: string; brand: string }> = []
    try {
      remoteHits = await searchProductsByName(q)
    } catch {
      remoteHits = []
    }
    const merged = [
      ...localHits,
      ...remoteHits
        .filter((h) => !localHits.some((l) => l.code === h.code))
        .map((h) => ({ ...h, source: 'off' as const })),
    ].slice(0, 8)
    setNameResults(merged)
    setNameSearching(false)
    if (merged.length === 0) {
      setLookupMsg({ tone: 'warn', text: t('pantry.searchNameEmpty', { query: q }) })
    }
  }

  const onPickNameResult = (code?: string) => {
    setNameResults([])
    setNameSearch('')
    if (code) void doLookup(code)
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
    setShowContribute(false)
    setShowForm(false)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    const qty = quantity.trim() ? Number(quantity.trim().replace(',', '.')) : undefined
    const digits = barcode.replace(/\D/g, '')
    const foodGroup = formGroup || mapFoodGroup({ name: trimmed })
    const itemRoles =
      scanned?.roles && scanned.roles.length > 0
        ? scanned.roles
        : classifyProduct({ name: trimmed, nutriments: scanned?.nutriments, nutriscore: scanned?.nutriscore })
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
        ...(scanned?.nutriscore ? { nutriscore: scanned.nutriscore } : {}),
        ...(scanned?.novaGroup ? { nova_group: scanned.novaGroup } : {}),
        ...(itemRoles.length > 0 ? { roles: itemRoles } : {}),
        ...(foodGroup ? { food_group: foodGroup } : {}),
      })
      invalidate(queryClient, 'pantry_items')
      // Memorizza questo EAN con i dati confermati a schermo: alla prossima
      // scansione dello stesso articolo li ritrovi già compilati.
      try {
        await rememberProduct({
          barcode: digits,
          name: trimmed,
          brand: scanned?.brand,
          quantity: qty,
          unit: unit.trim() || undefined,
          category: categoryId || undefined,
          foodGroup: foodGroup || undefined,
          imageUrl: scanned?.imageUrl,
          nutriments: scanned?.nutriments,
          nutriscore: scanned?.nutriscore,
          novaGroup: scanned?.novaGroup,
          roles: itemRoles.length > 0 ? itemRoles : undefined,
          categoriesTags: scanned?.categoriesTags,
          pnns1: scanned?.pnns1,
          pnns2: scanned?.pnns2,
        })
      } catch (err) {
        console.warn('[known] salvataggio locale fallito', err)
      }
      toast(t('pantry.addedToPantry', { name: trimmed }))
      resetForm()
    } catch {
      toast(t('pantry.saveFailed'), 'offline')
    }
  }

  const onStepQuantity = async (item: PantryItem, delta: number) => {
    const next = Math.max(0, (item.quantity ?? 1) + delta)
    try {
      await updateRecord('pantry_items', item.id, { quantity: next })
      invalidate(queryClient, 'pantry_items')
    } catch {
      toast(t('pantry.qtyUpdateFailed'), 'offline')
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
      toast(t('common.alreadyInList', { name: item.name }))
    } else if (result === 'queued') {
      toast(t('pantry.finishedOffline', { name: item.name }), 'offline')
    } else {
      toast(t('pantry.finishedAdded', { name: item.name }))
    }
  }

  const openEditPantry = (item: PantryItem) => {
    setEditingPantryId(item.id)
    setEName(item.name)
    setEQuantity(item.quantity !== undefined ? String(item.quantity) : '')
    setEUnit(item.unit ?? '')
    setENote(item.note ?? '')
    setECategoryId(item.category ?? '')
    setEExpiry(dateFromField(item.expiry_date))
  }

  const resetPantryEdit = () => {
    setEditingPantryId(null)
    setEName('')
    setEQuantity('')
    setEUnit('')
    setENote('')
    setECategoryId('')
    setEExpiry('')
  }

  const onSubmitPantryEdit = async (e: FormEvent, item: PantryItem) => {
    e.preventDefault()
    const trimmed = eName.trim()
    if (!trimmed) return
    setEBusy(true)
    try {
      const qty = eQuantity.trim() ? Number(eQuantity.trim().replace(',', '.')) : undefined
      // Se cambia il nome, ricalcola ruoli/gruppo dai segnali disponibili.
      const roles = rolesForSignals({
        name: trimmed,
        nutriments: item.nutriments,
        nutriscore: item.nutriscore,
      })
      await updateRecord('pantry_items', item.id, {
        name: trimmed,
        quantity: qty,
        unit: eUnit.trim() || '',
        note: eNote.trim(),
        category: eCategoryId || '',
        expiry_date: eExpiry ? dateFieldValue(eExpiry) : '',
        roles,
        food_group: roles[0]?.group ?? item.food_group ?? '',
      })
      invalidate(queryClient, 'pantry_items')
      toast(t('pantry.itemUpdated', { name: trimmed }))
      resetPantryEdit()
    } catch {
      toast(t('common.saveFailed'), 'offline')
    } finally {
      setEBusy(false)
    }
  }

  const onDelete = async (item: PantryItem) => {
    try {
      await deleteRecord('pantry_items', item.id)
      invalidate(queryClient, 'pantry_items')
      toast(t('pantry.removedFromPantry', { name: item.name }))
    } catch {
      toast(t('pantry.removeFailed'), 'offline')
    }
  }

  const onAddMissingGroup = async (group: FoodGroup) => {
    const shoppingName = t(`groups.${group.id}.shoppingName`)
    const active = shoppingQuery.data ?? []
    if (active.some((s) => normalizeName(s.name) === normalizeName(shoppingName))) {
      toast(t('common.alreadyInList', { name: shoppingName }))
      return
    }
    const sentNow = await addShoppingItem(queryClient, {
      name: shoppingName,
      added_by: user?.id,
    })
    toast(
      sentNow
        ? t('pantry.groupAddedToList', { name: shoppingName })
        : t('pantry.groupAddedOffline'),
      sentNow ? 'ok' : 'offline',
    )
  }

  const lookupToneClass =
    lookupMsg?.tone === 'ok'
      ? 'bg-leaf-soft text-leaf-dark'
      : lookupMsg?.tone === 'error'
        ? 'bg-red-50 text-red-700'
        : 'bg-amber-50 text-amber-800'

  const inHomeLabel =
    items.length === 0
      ? t('pantry.inHomeNone')
      : items.length === 1
        ? t('pantry.inHomeOne', { count: items.length })
        : t('pantry.inHomeMany', { count: items.length })

  const metaQuery = useCollection<AppMeta>('app_meta', { filter: "key = 'family_size'" })
  const familySize = (() => {
    const v = parseInt(metaQuery.data?.[0]?.value ?? '', 10)
    return Number.isFinite(v) && v >= 2 && v <= 20 ? v : null
  })()
  const perPersonLine =
    familySize !== null && totals.counted > 0
      ? t('pantry.perPersonTotals', {
          kcal: new Intl.NumberFormat(localeTag()).format(Math.round(totals.kcal / familySize)),
          protein: Math.round(totals.proteinG / familySize),
        })
      : null

  const totalsLine =
    totals.counted > 0
      ? [
          `${t('pantry.totalsPrefix')} ${t('pantry.totalsKcal', {
            kcal: new Intl.NumberFormat(localeTag()).format(totals.kcal),
          })} ${t('pantry.totalsAnd')} ${t('pantry.totalsProtein', { protein: totals.proteinG })}`,
          totals.counted === 1
            ? t('pantry.totalsInOne', { count: totals.counted })
            : t('pantry.totalsInMany', { count: totals.counted }),
          totals.counted < items.length
            ? t('pantry.totalsOthers', { count: items.length - totals.counted })
            : null,
          `. ${t('pantry.totalsDisclaimer')}`,
        ]
          .filter(Boolean)
          .join(' ')
      : null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">{t('nav.pantry')}</h1>
          <p className="text-sm text-stone-500">{inHomeLabel}</p>
        </div>
        {canWrite && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="btn-ghost"
            >
              <ScanBarcode className="size-5 text-leaf" />
              {t('pantry.scan')}
            </button>
            <button type="button" onClick={() => setShowForm((v) => !v)} className="btn-primary">
              {showForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
              {t('common.add')}
            </button>
          </div>
        )}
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
            <Label>{t('pantry.barcodeLabel')}</Label>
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
                placeholder={t('pantry.barcodePlaceholder')}
                className="field min-w-0 flex-1"
                aria-label={t('pantry.barcodeLabel')}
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
                {t('common.search')}
              </button>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                aria-label={t('pantry.scanAria')}
                className="btn-ghost shrink-0 !px-3.5"
              >
                <ScanBarcode className="size-5 text-leaf" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-stone-400">{t('pantry.barcodeHint')}</p>
            <div className="mt-3">
              <Label>{t('pantry.searchByName')}</Label>
              <div className="flex gap-2">
                <input
                  value={nameSearch}
                  onChange={(e) => setNameSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void onSearchByName()
                    }
                  }}
                  placeholder={t('pantry.searchNamePlaceholder')}
                  className="field min-w-0 flex-1"
                  aria-label={t('pantry.searchByName')}
                />
                <button
                  type="button"
                  onClick={() => void onSearchByName()}
                  disabled={nameSearching}
                  className="btn-ghost shrink-0 disabled:opacity-40"
                >
                  {nameSearching ? (
                    <LoaderCircle className="size-5 animate-spin" />
                  ) : (
                    <Search className="size-5" />
                  )}
                  {t('common.search')}
                </button>
              </div>
              {nameResults.length > 0 && (
                <ul className="mt-2 flex flex-col divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
                  {nameResults.map((r, i) => (
                    <li key={`${r.code ?? 'local'}-${i}`}>
                      <button
                        type="button"
                        onClick={() => onPickNameResult(r.code)}
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition active:bg-stone-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{r.name}</span>
                          <span className="block truncate text-xs text-stone-400">{r.brand || r.code}</span>
                        </span>
                        {r.source === 'local' && <Badge tone="green">{t('pantry.searchLocal')}</Badge>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {lookupMsg && (
              <p className={cn('mt-2 rounded-2xl px-3.5 py-2.5 text-sm font-medium', lookupToneClass)}>
                {lookupMsg.text}
              </p>
            )}
            {showContribute && barcode.replace(/\D/g, '').length >= 8 && (
              <p className="mt-2">
                <a
                  href={`https://world.openfoodfacts.org/product/${barcode.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-semibold text-leaf-dark underline underline-offset-2"
                >
                  {t('pantry.contributeOff')}
                </a>
              </p>
            )}
          </div>

          <div className="md:col-span-2">
            <Label>{t('pantry.product')}</Label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('pantry.productPlaceholder')}
              className="field"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{t('pantry.quantity')}</Label>
              <input
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                inputMode="decimal"
                placeholder="1"
                className="field"
              />
            </div>
            <div>
              <Label>{t('pantry.unit')}</Label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder={t('pantry.unitPlaceholder')}
                className="field"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{t('pantry.category')}</Label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="field"
              >
                <option value="">{t('pantry.categoryNone')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon ? `${c.icon} ` : ''}
                    {categoryDisplayName(c, t)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>{t('pantry.expiry')}</Label>
              <input
                type="date"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
                className="field"
              />
              {hintText && (
                <p className="mt-1.5 text-xs text-stone-400">
                  {t('pantry.expiryHint', { hint: hintText })}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chipDays.map((days) => {
                  const key = `chips.d${days}`
                  const label = t(key)
                  return (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setExpiry(addDaysISO(todayISO(), days))}
                      className={cn(
                        'min-h-10 rounded-full border px-3 text-xs font-semibold transition active:scale-95',
                        hintDays === days
                          ? 'border-leaf bg-leaf-soft text-leaf-dark'
                          : 'border-stone-300 bg-white text-stone-600',
                      )}
                    >
                      {label === key ? t('chips.generic', { days }) : label}
                      {hintDays === days ? t('pantry.chipTypical') : ''}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
          <div>
            <Label>{t('pantry.note')}</Label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('pantry.notePlaceholder')}
              className="field"
            />
          </div>
          <button type="submit" className="btn-primary w-full md:col-span-2">
            <Package className="size-5" />
            {t('pantry.saveToPantry')}
          </button>
        </form>
      )}

      {items.length > 0 && (
        <section className="card">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold tracking-tight text-ink md:text-2xl">
              {t('pantry.coverageTitle')}
            </h2>
            {coverage.missing.length === 0 ? (
              <Badge tone="green">{t('pantry.coverageComplete')}</Badge>
            ) : (
              <Badge tone="amber">
                {coverage.missing.length === 1
                  ? t('pantry.coverageMissingOne', { count: coverage.missing.length })
                  : t('pantry.coverageMissingMany', { count: coverage.missing.length })}
              </Badge>
            )}
          </div>
          <p className="mb-3 text-sm text-stone-500">{t('pantry.coverageIntro')}</p>
          <ul className="divide-y divide-stone-100">
            {coverage.groups.map(({ group: g, count, poorCount, examples, status, avgFiber, avgSalt }) => (
              <li key={g.id} className="flex items-center gap-3 py-2.5">
                <span
                  className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-2xl text-lg',
                    status === 'good'
                      ? 'bg-leaf-soft'
                      : status === 'present'
                        ? 'bg-stone-100'
                        : 'bg-amber-50',
                  )}
                  aria-hidden
                >
                  {g.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                    {groupLabel(g)}
                    <Badge tone={status === 'good' ? 'green' : status === 'present' ? 'stone' : 'amber'}>
                      {status === 'good'
                        ? t('pantry.covGood')
                        : status === 'present'
                          ? t('pantry.covPresent')
                          : t('pantry.covMissing')}
                    </Badge>
                    {count > 0 && (
                      <span className="text-xs font-bold text-stone-400">×{count}</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-stone-500">
                    {status === 'missing'
                      ? t('pantry.covMissingHint')
                      : status === 'good'
                        ? t('pantry.covGoodEx', { examples: examples.join(' · ') })
                        : t('pantry.covPresentEx', { examples: examples.join(' · ') })}
                    {poorCount > 0 && (
                      <span className="font-medium text-amber-700">
                        {' '}
                        · {t('pantry.covHighSugar', { count: poorCount })}
                      </span>
                    )}
                    {(avgFiber !== undefined || avgSalt !== undefined) && (
                      <span className="text-stone-400">
                        {' '}
                        ·{' '}
                        {t('pantry.groupNutrition', {
                          fiber:
                            avgFiber !== undefined
                              ? new Intl.NumberFormat(localeTag(), {
                                  minimumFractionDigits: 1,
                                  maximumFractionDigits: 1,
                                }).format(avgFiber)
                              : '—',
                          salt:
                            avgSalt !== undefined
                              ? new Intl.NumberFormat(localeTag(), {
                                  minimumFractionDigits: 1,
                                  maximumFractionDigits: 1,
                                }).format(avgSalt)
                              : '—',
                        })}
                      </span>
                    )}
                  </p>
                </div>
                {status === 'missing' && (
                  <button
                    type="button"
                    onClick={() => onAddMissingGroup(g)}
                    aria-label={t('pantry.addGroupAria', { label: groupLabel(g) })}
                    className="btn-ghost shrink-0 !min-h-10 !px-3 text-sm"
                  >
                    <Plus className="size-4 text-leaf" strokeWidth={3} />
                    {t('pantry.missingLabel', { label: groupLabel(g) })}
                  </button>
                )}
                {status === 'good' && <Check className="size-5 shrink-0 text-leaf" strokeWidth={3} />}
              </li>
            ))}
          </ul>
          {totalsLine && <p className="mt-3 text-xs text-stone-400">{totalsLine}</p>}
          {perPersonLine && <p className="mt-1 text-xs text-stone-400">{perPersonLine}</p>}
          {coverageSuggestions.length > 0 && (
            <div className="mt-4 border-t border-stone-200/70 pt-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-500">
                {t('pantry.coverageSuggestions')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {coverageSuggestions.map(({ group, habit }) => (
                  <button
                    key={habit.name}
                    type="button"
                    onClick={() => onAddHabitProduct(habit)}
                    className="flex min-h-10 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 text-sm font-semibold text-ink transition active:scale-95"
                  >
                    <Plus className="size-4 text-leaf" />
                    {habit.name}
                    <span className="text-xs font-normal text-stone-400">
                      · {t(`groups.${group.id}.label`)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {pantryQuery.isLoading ? (
        <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
      ) : items.length === 0 ? (
        <EmptyState>{t('pantry.emptyState')}</EmptyState>
      ) : (
        <ul className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const exp = dateFromField(item.expiry_date)
            const expired = exp ? isExpired(exp) : false
            const soon = exp ? !expired && daysUntil(exp) <= 3 : false
            const qtyLabel = formatQuantity(item.quantity, item.unit)
            const kcal = kcalPer100g(item)
            const itemGroupId = item.food_group || mapFoodGroup({ name: item.name })
            const knownGroup = groupById(itemGroupId)
            const subLabel = [
              item.brand || null,
              knownGroup ? t(`groups.${knownGroup.id}.label`) : null,
            ]
              .filter(Boolean)
              .join(' · ')
            const itemRoles = rolesForSignals({
              roles: item.roles,
              name: item.name,
              nutriments: item.nutriments,
              nutriscore: item.nutriscore,
            })
            const itemQuality = assessQuality({
              nutriments: item.nutriments,
              nutriscore: item.nutriscore,
            })
            const fiberValue = item.nutriments?.['fiber_100g']
            const kcalText =
              kcal !== undefined ? t('pantry.kcalSuffix', { kcal }) : null
            return (
              <li key={item.id} className="card flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  {item.image_url ? (
                    <img
                      src={thumbUrl(item.image_url)}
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
                    {(itemRoles.length > 0 ||
                      item.nutriscore ||
                      itemQuality !== 'unknown' ||
                      (fiberValue !== undefined && fiberValue >= 3)) && (
                      <p className="mt-1 flex flex-wrap items-center gap-1">
                        {itemRoles.slice(0, 2).map((r) => (
                          <Badge key={r.group} tone="stone">
                            {t(`groups.${r.group}.label`)}
                          </Badge>
                        ))}
                        {item.nutriscore ? (
                          <span
                            title="Nutri-Score"
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[10px] font-bold leading-none text-white',
                              nutriscoreColor(item.nutriscore),
                            )}
                          >
                            {item.nutriscore.toUpperCase()}
                          </span>
                        ) : (
                          itemQuality !== 'unknown' && (
                            <Badge
                              tone={
                                itemQuality === 'good'
                                  ? 'green'
                                  : itemQuality === 'poor'
                                    ? 'red'
                                    : 'amber'
                              }
                            >
                              {t(
                                itemQuality === 'good'
                                  ? 'pantry.qualityGood'
                                  : itemQuality === 'poor'
                                    ? 'pantry.qualityPoor'
                                    : 'pantry.qualityMixed',
                              )}
                            </Badge>
                          )
                        )}
                        {fiberValue !== undefined && fiberValue >= 3 && (
                          <span className="text-[11px] font-medium text-leaf-dark">
                            {t('pantry.fiberSource', {
                              fiber: new Intl.NumberFormat(localeTag()).format(fiberValue),
                            })}
                          </span>
                        )}
                      </p>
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
                        {kcalText && (
                          <span className="font-normal text-stone-400">· {kcalText}</span>
                        )}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-sm text-stone-400">
                        {t('pantry.noExpiry')}
                        {kcalText && <span> · {kcalText}</span>}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => (editingPantryId === item.id ? resetPantryEdit() : openEditPantry(item))}
                    aria-label={t('pantry.editAria', { name: item.name })}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 hover:text-leaf-dark"
                  >
                    <Pencil className="size-5" />
                  </button>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => onDelete(item)}
                      aria-label={t('pantry.removeAria', { name: item.name })}
                      className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  )}
                </div>

                {editingPantryId === item.id && (
                  <form
                    onSubmit={(e) => void onSubmitPantryEdit(e, item)}
                    className="flex flex-col gap-2 rounded-2xl bg-stone-50 p-3"
                  >
                    <div>
                      <Label>{t('pantry.product')}</Label>
                      <input
                        autoFocus
                        value={eName}
                        onChange={(e) => setEName(e.target.value)}
                        className="field"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label>{t('pantry.quantity')}</Label>
                        <input
                          value={eQuantity}
                          onChange={(e) => setEQuantity(e.target.value)}
                          inputMode="decimal"
                          className="field"
                        />
                      </div>
                      <div>
                        <Label>{t('pantry.unit')}</Label>
                        <input
                          value={eUnit}
                          onChange={(e) => setEUnit(e.target.value)}
                          className="field"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label>{t('pantry.expiry')}</Label>
                        <input
                          type="date"
                          value={eExpiry}
                          onChange={(e) => setEExpiry(e.target.value)}
                          className="field"
                        />
                      </div>
                      <div>
                        <Label>{t('pantry.category')}</Label>
                        <select
                          value={eCategoryId}
                          onChange={(e) => setECategoryId(e.target.value)}
                          className="field"
                        >
                          <option value="">{t('shopping.categoryNone')}</option>
                          {(categoriesQuery.data ?? []).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.icon ? `${c.icon} ` : ''}
                              {categoryDisplayName(c, t)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <Label>{t('pantry.note')}</Label>
                      <input
                        value={eNote}
                        onChange={(e) => setENote(e.target.value)}
                        className="field"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button type="submit" disabled={eBusy} className="btn-primary flex-1 !min-h-11 text-sm">
                        {t('common.save')}
                      </button>
                      <button type="button" onClick={resetPantryEdit} className="btn-ghost !min-h-11 text-sm">
                        {t('common.cancel')}
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-2xl border border-stone-200 bg-white">
                    <button
                      type="button"
                      onClick={() => onStepQuantity(item, -1)}
                      aria-label={t('pantry.decreaseQty')}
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
                      aria-label={t('pantry.increaseQty')}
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
                    {t('pantry.finishedButton')}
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
