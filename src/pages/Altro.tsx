import { Link } from 'react-router-dom'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  BookOpenText,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  Check,
  Download,
  HardDriveDownload,
  LogOut,
  NotebookTabs,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { SUPPORTED_LOCALES } from '../lib/i18n'
import { persistCurrency, storedCurrency, supportedCurrencies } from '../lib/currency'
import { persistTheme, storedTheme, type ThemeSetting } from '../lib/theme'
import { useCollection, createRecord, updateRecord, deleteRecord } from '../lib/hooks'
import { invalidate } from '../lib/actions'
import { exportAllData, importAllData } from '../lib/backup'
import { useToast } from '../components/Toast'
import { pb, type AppMeta, type AppUser, type Category, type FrequentItem, type KnownProduct, type PantryItem, type ShoppingItem } from '../lib/pb'
import { categoryDisplayName, Label, SectionTitle } from '../components/ui'
import { cn } from '../lib/cn'

export default function Altro() {
  const { user, logout } = useAuth()
  const { t, locale, setLocale } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [currency, setCurrency] = useState(() => storedCurrency())
  const [theme, setTheme] = useState<ThemeSetting>(() => storedTheme())
  const [familySizeInput, setFamilySizeInput] = useState('')
  const [familySizeBusy, setFamilySizeBusy] = useState(false)
  const usersQuery = useCollection<AppUser>('users')
  const metaQuery = useCollection<AppMeta>('app_meta', { filter: "key = 'family_size'" })

  useEffect(() => {
    const saved = metaQuery.data?.[0]?.value
    if (saved) setFamilySizeInput(saved)
  }, [metaQuery.data])

  const onSaveFamilySize = async () => {
    const n = parseInt(familySizeInput, 10)
    if (!Number.isFinite(n) || n < 1 || n > 20) {
      toast(t('settings.familySizeInvalid'), 'offline')
      return
    }
    setFamilySizeBusy(true)
    try {
      const existing = metaQuery.data?.[0]
      if (existing) {
        await pb.collection('app_meta').update(existing.id, { value: String(n) })
      } else {
        await pb.collection('app_meta').create({ key: 'family_size', value: String(n) })
      }
      invalidate(queryClient, 'app_meta')
      toast(t('settings.familySizeSaved'))
    } catch {
      toast(t('common.saveFailed'), 'offline')
    } finally {
      setFamilySizeBusy(false)
    }
  }
  const [exportBusy, setExportBusy] = useState(false)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importBusy, setImportBusy] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)

  // --- Gestione categorie e reparti ---
  const [showCatForm, setShowCatForm] = useState(false)
  const [editingCatId, setEditingCatId] = useState<string | null>(null)
  const [catName, setCatName] = useState('')
  const [catIcon, setCatIcon] = useState('')
  const [catSort, setCatSort] = useState('')

  const categoriesQuery = useCollection<Category>('categories', { sort: 'sort_order' })
  const shoppingAllQuery = useCollection<ShoppingItem>('shopping_items')
  const pantryAllQuery = useCollection<PantryItem>('pantry_items')
  const frequentAllQuery = useCollection<FrequentItem>('frequent_items')
  const knownAllQuery = useCollection<KnownProduct>('known_products')

  const categories = categoriesQuery.data ?? []
  const editingCategory = editingCatId
    ? categories.find((c) => c.id === editingCatId)
    : undefined
  const usedCategoryIds = new Set<string>([
    ...(shoppingAllQuery.data ?? []).map((i) => i.category),
    ...(pantryAllQuery.data ?? []).map((i) => i.category),
    ...(frequentAllQuery.data ?? []).map((i) => i.category),
    ...(knownAllQuery.data ?? []).map((i) => i.category),
  ].filter((id): id is string => !!id))

  const resetCatForm = () => {
    setEditingCatId(null)
    setCatName('')
    setCatIcon('')
    setCatSort('')
    setShowCatForm(false)
  }

  const openNewCategory = () => {
    resetCatForm()
    const nextSort = categories.reduce((max, c) => Math.max(max, c.sort_order ?? 0), 0) + 1
    setCatSort(String(nextSort))
    setShowCatForm(true)
  }

  const openEditCategory = (cat: Category) => {
    setEditingCatId(cat.id)
    setCatName(cat.name)
    setCatIcon(cat.icon ?? '')
    setCatSort(cat.sort_order !== undefined ? String(cat.sort_order) : '')
    setShowCatForm(true)
  }

  const onSubmitCategory = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = catName.trim()
    if (!trimmed) return
    const sortValue = parseInt(catSort, 10)
    const payload: Record<string, unknown> = {
      icon: catIcon.trim(),
      ...(Number.isNaN(sortValue) ? {} : { sort_order: sortValue }),
    }
    try {
      if (editingCatId) {
        await updateRecord('categories', editingCatId, {
          ...payload,
          // Le categorie di sistema (con codice) mantengono il nome nel DB:
          // la UI mostra l'etichetta tradotta per codice.
          ...(editingCategory?.code ? {} : { name: trimmed }),
        })
      } else {
        await createRecord('categories', { name: trimmed, ...payload })
      }
      invalidate(queryClient, 'categories')
      toast(t('categoriesManage.saved'))
      resetCatForm()
    } catch {
      toast(t('categoriesManage.saveFailed'), 'offline')
    }
  }

  const onDeleteCategory = async (cat: Category) => {
    if (usedCategoryIds.has(cat.id)) {
      toast(t('categoriesManage.inUse'), 'offline')
      return
    }
    try {
      await deleteRecord('categories', cat.id)
      invalidate(queryClient, 'categories')
      if (editingCatId === cat.id) resetCatForm()
      toast(t('categoriesManage.deleted'))
    } catch {
      toast(t('categoriesManage.deleteFailed'), 'offline')
    }
  }

  const onExportBackup = async () => {
    setExportBusy(true)
    try {
      const { json, totalRecords } = await exportAllData()
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `abita-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      toast(t('more.backupExportDone', { count: totalRecords }))
    } catch {
      toast(t('more.backupExportFailed'), 'offline')
    } finally {
      setExportBusy(false)
    }
  }

  const onConfirmImport = async () => {
    if (!importFile) return
    setImportBusy(true)
    try {
      const text = await importFile.text()
      const result = await importAllData(text)
      await queryClient.invalidateQueries()
      toast(
        t('more.backupImportDone', {
          created: result.created,
          updated: result.updated,
          failed: result.failed,
        }),
      )
      setImportFile(null)
      if (importInputRef.current) importInputRef.current.value = ''
    } catch {
      toast(t('more.backupImportFailed'), 'offline')
    } finally {
      setImportBusy(false)
    }
  }

  const phase2 = [
    {
      icon: CalendarRange,
      route: '/menu',
      title: t('more.phase2MealsTitle'),
      text: t('more.phase2MealsText'),
    },
    {
      icon: CalendarDays,
      route: '/calendario',
      title: t('more.phase2CalendarTitle'),
      text: t('more.phase2CalendarText'),
    },
    {
      icon: BookOpenText,
      route: '/guida',
      title: t('more.phase2GuideTitle'),
      text: t('more.phase2GuideText'),
    },
    {
      icon: Wallet,
      route: '/expenses',
      title: t('more.phase2ExpensesTitle'),
      text: t('more.phase2ExpensesText'),
    },
    {
      icon: NotebookTabs,
      route: '/contacts',
      title: t('more.phase2DocsTitle'),
      text: t('more.phase2DocsText'),
    },
  ]

  return (
    <div className="flex flex-col gap-7">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">{t('nav.more')}</h1>
        <p className="text-sm text-stone-500">{t('more.subtitle')}</p>
      </div>

      <section className="card flex items-center gap-3 md:max-w-2xl">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-leaf-soft font-display text-lg font-bold text-leaf-dark">
          {(user?.name || user?.email || '?').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{user?.name || t('more.memberFallback')}</p>
          <p className="truncate text-sm text-stone-500">{user?.email}</p>
        </div>
        <button type="button" onClick={logout} className="btn-ghost shrink-0 !px-3.5 text-sm">
          <LogOut className="size-4" />
          {t('more.logout')}
        </button>
      </section>

      <Link
        to="/members"
        className="btn-ghost w-full justify-start md:w-auto"
      >
        <Users className="size-5 text-leaf" />
        {t('nav.members')}
        <ChevronRight className="size-4 text-stone-300" />
      </Link>

      <section className="md:max-w-2xl">
        <SectionTitle>{t('settings.language')}</SectionTitle>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('settings.language')}>
          {SUPPORTED_LOCALES.map((l) => {
            const active = l.code === locale
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setLocale(l.code)}
                className={cn(
                  'flex min-h-12 items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98]',
                  active
                    ? 'border-leaf bg-leaf text-white shadow-sm'
                    : 'border-stone-300 bg-paper text-stone-600',
                )}
              >
                <span aria-hidden>{l.flag}</span>
                {l.label}
                {active && <Check className="size-4" strokeWidth={3} />}
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-xs text-stone-400">{t('settings.languageHint')}</p>
      </section>

      <section className="md:max-w-2xl">
        <SectionTitle>{t('settings.currency')}</SectionTitle>
        <select
          value={currency}
          onChange={(e) => {
            setCurrency(e.target.value)
            persistCurrency(e.target.value)
          }}
          aria-label={t('settings.currency')}
          className="field md:max-w-64"
        >
          {supportedCurrencies().map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <p className="mt-2 text-xs text-stone-400">{t('settings.currencyHint')}</p>
      </section>

      <section className="md:max-w-2xl">
        <SectionTitle>{t('settings.theme')}</SectionTitle>
        <select
          value={theme}
          onChange={(e) => {
            const next = e.target.value as ThemeSetting
            setTheme(next)
            persistTheme(next)
          }}
          aria-label={t('settings.theme')}
          className="field md:max-w-64"
        >
          <option value="auto">{t('settings.themeAuto')}</option>
          <option value="light">{t('settings.themeLight')}</option>
          <option value="dark">{t('settings.themeDark')}</option>
        </select>
        <p className="mt-2 text-xs text-stone-400">{t('settings.themeHint')}</p>
      </section>

      <section className="md:max-w-2xl">
        <SectionTitle>{t('settings.familySize')}</SectionTitle>
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            max={20}
            inputMode="numeric"
            value={familySizeInput}
            onChange={(e) => setFamilySizeInput(e.target.value)}
            placeholder={String(usersQuery.data?.length ?? 2)}
            aria-label={t('settings.familySize')}
            className="field min-w-0 flex-1 md:max-w-40"
          />
          <button
            type="button"
            onClick={() => void onSaveFamilySize()}
            disabled={familySizeBusy}
            className="btn-primary shrink-0 !min-h-11 !px-4 text-sm disabled:opacity-40"
          >
            {t('common.save')}
          </button>
        </div>
        <p className="mt-2 text-xs text-stone-400">{t('settings.familySizeHint')}</p>
      </section>

      <section className="flex flex-wrap gap-2">
        <Link to="/guida" className="btn-ghost !min-h-11 !px-4 text-sm">
          <BookOpenText className="size-4" />
          {t('settings.guideButton')}
        </Link>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('abita-show-tutorial'))}
          className="btn-ghost !min-h-11 !px-4 text-sm"
        >
          {t('settings.tutorialButton')}
        </button>
      </section>

      <section>
        <SectionTitle
          action={
            <button
              type="button"
              onClick={() => (showCatForm ? resetCatForm() : openNewCategory())}
              className="btn-ghost !min-h-10 !px-3 text-sm"
            >
              {showCatForm ? <X className="size-4" /> : <Plus className="size-4" strokeWidth={3} />}
              {t('categoriesManage.addCategory')}
            </button>
          }
        >
          {t('categoriesManage.title')}
        </SectionTitle>
        <p className="mb-3 text-sm text-stone-500">{t('categoriesManage.subtitle')}</p>

        {showCatForm && (
          <form onSubmit={onSubmitCategory} className="card mb-3 flex flex-col gap-3 md:grid md:grid-cols-2">
            <h3 className="font-display text-base font-semibold text-ink md:col-span-2">
              {editingCatId ? t('categoriesManage.editCategory') : t('categoriesManage.addCategory')}
            </h3>
            <div>
              <Label>{t('categoriesManage.name')}</Label>
              <input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="field"
                required
                disabled={!!editingCategory?.code}
              />
              {editingCategory?.code && (
                <p className="mt-1 text-xs text-stone-400">{t('categoriesManage.systemHint')}</p>
              )}
            </div>
            <div>
              <Label>{t('categoriesManage.icon')}</Label>
              <input
                value={catIcon}
                onChange={(e) => setCatIcon(e.target.value)}
                placeholder="🥕"
                className="field"
              />
            </div>
            <div>
              <Label>{t('categoriesManage.sortOrder')}</Label>
              <input
                type="number"
                inputMode="numeric"
                value={catSort}
                onChange={(e) => setCatSort(e.target.value)}
                className="field"
              />
            </div>
            <div className="flex gap-2 md:col-span-2">
              <button type="submit" className="btn-primary flex-1">
                {t('categoriesManage.save')}
              </button>
              <button type="button" onClick={resetCatForm} className="btn-ghost">
                {t('categoriesManage.cancel')}
              </button>
            </div>
          </form>
        )}

        {categoriesQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-stone-400">{t('common.loading')}</p>
        ) : categories.length === 0 ? (
          <p className="card text-center text-sm text-stone-500">{t('categoriesManage.empty')}</p>
        ) : (
          <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
            {categories.map((cat) => (
              <li key={cat.id} className="flex items-center gap-2 px-3 py-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center text-lg" aria-hidden>
                  {cat.icon || '•'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{categoryDisplayName(cat, t)}</p>
                  {cat.code && (
                    <p className="truncate font-mono text-[11px] text-stone-400">{cat.code}</p>
                  )}
                </div>
                <span className="text-xs font-medium text-stone-400">#{cat.sort_order ?? '—'}</span>
                <button
                  type="button"
                  onClick={() => openEditCategory(cat)}
                  aria-label={t('categoriesManage.editAria', { name: categoryDisplayName(cat, t) })}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-500 transition active:scale-90 hover:text-leaf-dark"
                >
                  <Pencil className="size-4.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCategory(cat)}
                  aria-label={t('categoriesManage.deleteAria', { name: categoryDisplayName(cat, t) })}
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                >
                  <Trash2 className="size-4.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>{t('moreModules.title')}</SectionTitle>
        <ul className="grid items-start gap-2.5 md:grid-cols-3">
          {phase2.map(({ icon: Icon, route, title, text }) => (
            <li key={title}>
              <Link
                to={route}
                className="card flex items-start gap-3 transition active:scale-[0.98]"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{title}</span>
                  <span className="block text-sm text-stone-500">{text}</span>
                </span>
                <ChevronRight className="mt-1 size-5 shrink-0 text-stone-300" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>{t('more.installTitle')}</SectionTitle>
        <div className="grid items-start gap-2.5 md:grid-cols-3">
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <Download className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('more.installAppTitle')}</p>
              <p>{t('more.installAppText')}</p>
            </div>
          </div>
          <div className="card flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
                <HardDriveDownload className="size-5" />
              </span>
              <div className="min-w-0 flex-1 text-sm text-stone-600">
                <p className="font-semibold text-ink">{t('more.backupTitle')}</p>
                <p>{t('more.backupText')}</p>
                <p className="mt-1">{t('more.backupFilesHint')}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void onExportBackup()}
                disabled={exportBusy}
                className="btn-primary !min-h-11 !px-4 text-sm disabled:opacity-40"
              >
                <Download className="size-4" />
                {t('more.backupExport')}
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="btn-ghost !min-h-11 !px-4 text-sm"
              >
                <Upload className="size-4" />
                {t('more.backupImport')}
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="field"
                aria-label={t('more.backupImport')}
                onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
              />
            </div>
            {importFile && (
              <div className="flex flex-col gap-2 rounded-2xl bg-amber-50 px-3.5 py-3">
                <p className="truncate text-sm font-medium text-amber-900">{importFile.name}</p>
                <p className="text-xs text-amber-800">{t('more.backupImportWarning')}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void onConfirmImport()}
                    disabled={importBusy}
                    className="btn-primary !min-h-11 flex-1 text-sm disabled:opacity-40"
                  >
                    {t('more.backupImportConfirm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportFile(null)
                      if (importInputRef.current) importInputRef.current.value = ''
                    }}
                    className="btn-ghost !min-h-11 text-sm"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <BookOpenText className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">{t('more.offlineTitle')}</p>
              <p>{t('more.offlineText')}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
