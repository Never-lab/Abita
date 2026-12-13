import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Pencil,
  Plus,
  Scale,
  Trash2,
  Wallet,
  X,
} from 'lucide-react'
import { useCollection, createRecord, updateRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { localeTag } from '../lib/i18n'
import { formatMoney, storedCurrency, supportedCurrencies } from '../lib/currency'
import { convertAmount, fetchRates, type Rates } from '../lib/rates'
import { useToast } from '../components/Toast'
import { invalidate } from '../lib/actions'
import type { AppUser, Expense, ExpenseCategory, HouseholdDocument } from '../lib/pb'
import DocumentPreview from '../components/DocumentPreview'
import { dateFieldValue, dateFromField, daysUntil, formatDateIT, todayISO } from '../lib/utils'
import { Badge, EmptyState, Label, SectionTitle } from '../components/ui'

const CATEGORIES: ExpenseCategory[] = [
  'shopping',
  'bills',
  'home',
  'health',
  'leisure',
  'other',
]

interface Settlement {
  fromId: string
  toId: string
  amount: number
}

export default function Spese() {
  const { user, canWrite } = useAuth()
  const { t, locale } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()

  const [monthKey, setMonthKey] = useState(() => todayISO().slice(0, 7)) // YYYY-MM
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState('')
  const [paidAt, setPaidAt] = useState(todayISO())
  const [dueDate, setDueDate] = useState('')
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [receiptId, setReceiptId] = useState('')
  const [previewReceipt, setPreviewReceipt] = useState<HouseholdDocument | null>(null)
  const [category, setCategory] = useState<ExpenseCategory>('other')
  const [currency] = useState(() => storedCurrency())
  const [expenseCurrency, setExpenseCurrency] = useState(currency)
  const [rates, setRates] = useState<Rates | null>(null)

  useEffect(() => {
    let alive = true
    void fetchRates(currency).then((r) => {
      if (alive) setRates(r)
    })
    return () => {
      alive = false
    }
  }, [currency])
  const [note, setNote] = useState('')

  const expensesQuery = useCollection<Expense>('expenses', {
    sort: '-paid_at',
    expand: 'paid_by,receipt',
  })
  const documentsQuery = useCollection<HouseholdDocument>('documents')
  const usersQuery = useCollection<AppUser>('users', { sort: 'name' })

  const users = usersQuery.data ?? []
  const userById = useMemo(() => {
    const map = new Map<string, AppUser>()
    for (const u of users) map.set(u.id, u)
    return map
  }, [users])
  const userLabel = (id?: string) => {
    const u = id ? userById.get(id) : undefined
    return u?.name || u?.email || '—'
  }
  const money = (value: number) => formatMoney(value, localeTag(locale), currency)
  // Importo convertito nella valuta del dispositivo (record storici senza
  // currency: trattati come già nella valuta corrente, nessuna conversione).
  const converted = (e: Expense) =>
    convertAmount(e.amount ?? 0, e.currency || currency, currency, rates)

  const monthExpenses = useMemo(
    () =>
      (expensesQuery.data ?? []).filter(
        (e) => dateFromField(e.paid_at).slice(0, 7) === monthKey,
      ),
    [expensesQuery.data, monthKey],
  )

  // Bollette da pagare (scadenza impostata, nessuna data di pagamento):
  // vivono qui invece che nella lista del mese, e nel calendario.
  const unpaidBills = useMemo(
    () =>
      (expensesQuery.data ?? [])
        .filter((e) => dateFromField(e.due_date) && !dateFromField(e.paid_at))
        .sort((a, b) => dateFromField(a.due_date).localeCompare(dateFromField(b.due_date))),
    [expensesQuery.data],
  )

  const monthTotal = useMemo(
    () => monthExpenses.reduce((sum, e) => sum + converted(e), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monthExpenses, rates, currency],
  )

  const paidByUser = useMemo(() => {
    const map = new Map<string, number>()
    for (const u of users) map.set(u.id, 0)
    for (const e of monthExpenses) {
      if (e.paid_by) map.set(e.paid_by, (map.get(e.paid_by) ?? 0) + converted(e))
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthExpenses, users, rates, currency])

  const settlements = useMemo<Settlement[]>(() => {
    if (users.length < 2 || monthTotal <= 0) return []
    const share = monthTotal / users.length
    const balances = users.map((u) => ({
      id: u.id,
      net: (paidByUser.get(u.id) ?? 0) - share,
    }))
    const debtors = balances
      .filter((b) => b.net < -0.004)
      .map((b) => ({ ...b, net: -b.net }))
      .sort((a, b) => b.net - a.net)
    const creditors = balances
      .filter((b) => b.net > 0.004)
      .sort((a, b) => b.net - a.net)
    const result: Settlement[] = []
    let di = 0
    let ci = 0
    const debtLeft = debtors.map((d) => d.net)
    const creditLeft = creditors.map((c) => c.net)
    while (di < debtors.length && ci < creditors.length) {
      const amount = Math.min(debtLeft[di], creditLeft[ci])
      if (amount > 0.004) {
        result.push({ fromId: debtors[di].id, toId: creditors[ci].id, amount })
      }
      debtLeft[di] -= amount
      creditLeft[ci] -= amount
      if (debtLeft[di] <= 0.004) di++
      if (creditLeft[ci] <= 0.004) ci++
    }
    return result
  }, [users, monthTotal, paidByUser])

  const monthLabel = (() => {
    const [y, m] = monthKey.split('-').map(Number)
    const label = new Intl.DateTimeFormat(localeTag(locale), {
      month: 'long',
      year: 'numeric',
    }).format(new Date(y, (m ?? 1) - 1, 1))
    return label.charAt(0).toUpperCase() + label.slice(1)
  })()

  const shiftMonth = (delta: number) => {
    const [y, m] = monthKey.split('-').map(Number)
    const d = new Date(y, (m ?? 1) - 1 + delta, 1)
    setMonthKey(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    )
  }

  const resetForm = () => {
    setTitle('')
    setAmount('')
    setPaidBy('')
    setPaidAt(todayISO())
    setDueDate('')
    setExpenseCurrency(currency)
    setReceiptId('')
    setEditingExpenseId(null)
    setCategory('other')
    setNote('')
    setShowForm(false)
  }

  const openEditExpense = (expense: Expense) => {
    setEditingExpenseId(expense.id)
    setTitle(expense.title)
    setAmount(expense.amount !== undefined ? String(expense.amount) : '')
    setPaidBy(expense.paid_by ?? '')
    setPaidAt(dateFromField(expense.paid_at))
    setDueDate(dateFromField(expense.due_date))
    setExpenseCurrency(expense.currency || currency)
    setReceiptId(expense.receipt ?? '')
    setCategory((expense.category as ExpenseCategory) || 'other')
    setNote(expense.note ?? '')
    setShowForm(true)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = title.trim()
    const value = Number(amount.trim().replace(',', '.'))
    if (!trimmed || Number.isNaN(value) || value <= 0) return
    try {
      // Senza data di pagamento è una bolletta da pagare: finisce nel
      // calendario alla due_date e non nei saldi del mese.
      const isPaid = paidAt.trim() !== ''
      if (editingExpenseId) {
        await updateRecord('expenses', editingExpenseId, {
          title: trimmed,
          amount: value,
          paid_by: isPaid ? paidBy || user?.id || '' : '',
          paid_at: isPaid ? dateFieldValue(paidAt) : '',
          due_date: dueDate ? dateFieldValue(dueDate) : '',
          currency: expenseCurrency,
          receipt: receiptId || '',
          category,
          note: note.trim(),
        })
        invalidate(queryClient, 'expenses')
        toast(t('expenses.updated', { title: trimmed }))
        resetForm()
        return
      }
      await createRecord('expenses', {
        title: trimmed,
        amount: value,
        ...(isPaid
          ? {
              paid_by: paidBy || user?.id || undefined,
              paid_at: dateFieldValue(paidAt),
            }
          : {}),
        ...(dueDate ? { due_date: dateFieldValue(dueDate) } : {}),
        currency: expenseCurrency,
        ...(receiptId ? { receipt: receiptId } : {}),
        category,
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      invalidate(queryClient, 'expenses')
      toast(t('expenses.saved', { title: trimmed }))
      resetForm()
    } catch {
      toast(t('expenses.saveFailed'), 'offline')
    }
  }

  const onDelete = async (expense: Expense) => {
    try {
      await deleteRecord('expenses', expense.id)
      invalidate(queryClient, 'expenses')
      toast(t('expenses.deleted'))
    } catch {
      toast(t('expenses.deleteFailed'), 'offline')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">{t('nav.expenses')}</h1>
          <p className="text-sm text-stone-500">{t('expenses.subtitle')}</p>
          {rates &&
            monthExpenses.some((e) => e.currency && e.currency !== currency) && (
              <p className="text-xs text-stone-400">
                {t('expenses.convertedHint', { currency, date: formatDateIT(rates.date) })}
              </p>
            )}
        </div>
        {canWrite && (
          <button type="button" onClick={() => setShowForm((v) => !v)} className="btn-primary shrink-0">
            {showForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
            {t('expenses.newExpense')}
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => shiftMonth(-1)} aria-label="←" className="btn-ghost !min-h-11 !px-3">
          <ChevronLeft className="size-5" />
        </button>
        <p className="min-w-40 flex-1 text-center font-display text-lg font-semibold capitalize text-ink">
          {monthLabel}
        </p>
        <button type="button" onClick={() => shiftMonth(1)} aria-label="→" className="btn-ghost !min-h-11 !px-3">
          <ChevronRight className="size-5" />
        </button>
      </div>

      {showForm && (
        <form onSubmit={onSubmit} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
          <div className="md:col-span-2">
            <Label>{t('expenses.description')}</Label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('expenses.descriptionPlaceholder')}
              className="field"
              required
            />
          </div>
          <div>
            <Label>{t('expenses.amount')} ({currency})</Label>
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
              className="field"
              required
            />
          </div>
          <div>
            <Label>{t('expenses.paidBy')}</Label>
            <select
              value={paidBy || user?.id || ''}
              onChange={(e) => setPaidBy(e.target.value)}
              className="field"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name || u.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>{t('expenses.date')}</Label>
            <input
              type="date"
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              className="field"
              required
            />
          </div>
          <div>
            <Label>{t('expenses.dueDate')}</Label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="field"
            />
          </div>
          <div>
            <Label>{t('expenses.currencyLabel')}</Label>
            <select
              value={expenseCurrency}
              onChange={(e) => setExpenseCurrency(e.target.value)}
              className="field"
            >
              {supportedCurrencies().map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>{t('expenses.receiptLabel')}</Label>
            <select
              value={receiptId}
              onChange={(e) => setReceiptId(e.target.value)}
              className="field"
            >
              <option value="">{t('expenses.receiptNone')}</option>
              {(documentsQuery.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>{t('expenses.category')}</Label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="field"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`expenses.cat.${c}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <Label>{t('expenses.note')}</Label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('expenses.notePlaceholder')}
              className="field"
            />
          </div>
          <button type="submit" className="btn-primary w-full md:col-span-2">
            <Wallet className="size-5" />
            {editingExpenseId ? t('common.save') : t('expenses.save')}
          </button>
        </form>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <div className="card flex flex-col gap-1">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-stone-500">
            <Wallet className="size-4 text-leaf" />
            {t('expenses.monthTotal')}
          </p>
          <p className="font-display text-3xl font-bold text-ink">{money(monthTotal)}</p>
        </div>

        <div className="card flex flex-col gap-2">
          {users.map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-semibold text-ink">{u.name || u.email}</span>
              <span className="font-bold text-leaf-dark">{money(paidByUser.get(u.id) ?? 0)}</span>
            </div>
          ))}
          {users.length === 0 && (
            <p className="text-sm text-stone-400">{t('common.loading')}</p>
          )}
        </div>

        <div className="card flex flex-col gap-2">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-stone-500">
            <Scale className="size-4 text-leaf" />
            {t('expenses.balanceTitle')}
          </p>
          {settlements.length === 0 ? (
            <p className="text-sm font-medium text-stone-500">{t('expenses.settled')}</p>
          ) : (
            settlements.map((s, i) => (
              <p key={i} className="flex items-center gap-2 text-sm font-semibold text-ink">
                <ArrowLeftRight className="size-4 shrink-0 text-leaf" />
                {t('expenses.owes', {
                  debtor: userLabel(s.fromId),
                  creditor: userLabel(s.toId),
                  amount: money(s.amount),
                })}
              </p>
            ))
          )}
        </div>
      </div>

      {unpaidBills.length > 0 && (
        <section>
          <SectionTitle>{t('expenses.toPayTitle')}</SectionTitle>
          <ul className="flex flex-col gap-2.5">
            {unpaidBills.map((expense) => {
              const due = dateFromField(expense.due_date)
              return (
                <li key={expense.id} className="card flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                      <span className="truncate">{expense.title}</span>
                      <Badge tone={daysUntil(due) < 0 ? 'red' : 'amber'}>
                        {t('expenses.payBy', { date: formatDateIT(due) })}
                      </Badge>
                    </p>
                    {expense.note && (
                      <p className="truncate text-sm text-stone-500">{expense.note}</p>
                    )}
                  </div>
                  <span className="shrink-0 font-display text-lg font-bold text-ink">
                    {money(converted(expense))}
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditExpense(expense)}
                    aria-label={t('expenses.editAria', { title: expense.title })}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 hover:text-leaf-dark"
                  >
                    <Pencil className="size-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(expense)}
                    aria-label={t('expenses.deleteAria', { title: expense.title })}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                  >
                    <Trash2 className="size-5" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {expensesQuery.isLoading ? (
        <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
      ) : monthExpenses.length === 0 ? (
        <EmptyState>{t('expenses.emptyState')}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {monthExpenses.map((expense) => (
            <li key={expense.id} className="card flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                  <span className="truncate">{expense.title}</span>
                  {expense.category && (
                    <Badge>{t(`expenses.cat.${expense.category}`)}</Badge>
                  )}
                  {expense.due_date && !expense.paid_at && (
                    <Badge tone={daysUntil(dateFromField(expense.due_date)) < 0 ? 'red' : 'amber'}>
                      {t('expenses.payBy', { date: formatDateIT(dateFromField(expense.due_date)) })}
                    </Badge>
                  )}
                </p>
                <p className="text-sm text-stone-500">
                  {expense.paid_at ? formatDateIT(dateFromField(expense.paid_at)) : ''}
                  {expense.paid_by ? ` · ${userLabel(expense.paid_by)}` : ''}
                  {expense.note ? ` · ${expense.note}` : ''}
                </p>
              </div>
              <span className="shrink-0 font-display text-lg font-bold text-ink">
                {money(converted(expense))}
              </span>
              {(() => {
                const receiptDoc =
                  expense.expand?.receipt ??
                  (documentsQuery.data ?? []).find((d) => d.id === expense.receipt)
                return receiptDoc?.file ? (
                  <button
                    type="button"
                    onClick={() => setPreviewReceipt(receiptDoc)}
                    aria-label={t('expenses.receiptAria', { title: receiptDoc.title })}
                    className="flex size-11 shrink-0 items-center justify-center rounded-full text-leaf transition active:scale-90"
                  >
                    <Paperclip className="size-5" />
                  </button>
                ) : null
              })()}
              <button
                type="button"
                onClick={() => openEditExpense(expense)}
                aria-label={t('expenses.editAria', { title: expense.title })}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 hover:text-leaf-dark"
              >
                <Pencil className="size-5" />
              </button>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => onDelete(expense)}
                  aria-label={t('expenses.deleteAria', { title: expense.title })}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                >
                  <Trash2 className="size-5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <DocumentPreview doc={previewReceipt} onClose={() => setPreviewReceipt(null)} />
    </div>
  )
}
