import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, History, Plus, Repeat, Trash2, X } from 'lucide-react'
import { useCollection, createRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../components/Toast'
import { completeTask, invalidate } from '../lib/actions'
import type { AppUser, FrequencyType, Task, TaskCompletion } from '../lib/pb'
import {
  addDaysISO,
  dateFieldValue,
  dateFromField,
  initials,
  relativeDueLabel,
  todayISO,
} from '../lib/utils'
import { Badge, EmptyState, Label, SectionTitle } from '../components/ui'

const WEEKDAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato']

function frequencyLabel(task: Task): string {
  switch (task.frequency_type) {
    case 'days':
      return `ogni ${task.frequency_value ?? 1} giorni`
    case 'weekly':
      return `ogni ${WEEKDAYS[task.weekday ?? 0].toLowerCase()}`
    case 'monthly':
      return `il giorno ${task.frequency_value ?? 1} del mese`
    default:
      return 'una tantum'
  }
}

export default function TaskPage() {
  const { user } = useAuth()
  const toast = useToast()
  const queryClient = useQueryClient()
  const today = todayISO()

  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [assignedTo, setAssignedTo] = useState('')
  const [freqType, setFreqType] = useState<FrequencyType>('weekly')
  const [freqDays, setFreqDays] = useState('7')
  const [freqWeekday, setFreqWeekday] = useState('1')
  const [freqMonthDay, setFreqMonthDay] = useState('1')
  const [firstDue, setFirstDue] = useState(today)

  const tasksQuery = useCollection<Task>('tasks', {
    filter: 'is_active = true',
    sort: 'next_due_date',
    expand: 'assigned_to',
  })
  const completionsQuery = useCollection<TaskCompletion>('task_completions', {
    sort: '-completed_at',
    expand: 'task,completed_by',
  })
  const usersQuery = useCollection<AppUser>('users')
  const allTasksQuery = useCollection<Task>('tasks')

  const tasks = tasksQuery.data ?? []
  const overdue = tasks.filter((t) => {
    const due = dateFromField(t.next_due_date)
    return due && due < today
  })
  const dueToday = tasks.filter((t) => dateFromField(t.next_due_date) === today)
  const upcoming = tasks.filter((t) => {
    const due = dateFromField(t.next_due_date)
    return due && due > today
  })
  const noDate = tasks.filter((t) => !dateFromField(t.next_due_date))
  const users = usersQuery.data ?? []
  const taskTitleById = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of allTasksQuery.data ?? []) map.set(t.id, t.title)
    return map
  }, [allTasksQuery.data])

  const resetForm = () => {
    setTitle('')
    setNote('')
    setAssignedTo('')
    setShowForm(false)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return
    const payload: Record<string, unknown> = {
      title: trimmed,
      frequency_type: freqType,
      is_active: true,
      next_due_date: dateFieldValue(firstDue || today),
    }
    if (note.trim()) payload.note = note.trim()
    if (assignedTo) payload.assigned_to = assignedTo
    if (freqType === 'days') {
      payload.frequency_value = Math.max(1, parseInt(freqDays, 10) || 1)
    }
    if (freqType === 'weekly') {
      payload.weekday = parseInt(freqWeekday, 10) || 0
    }
    if (freqType === 'monthly') {
      payload.frequency_value = Math.min(28, Math.max(1, parseInt(freqMonthDay, 10) || 1))
    }
    try {
      await createRecord('tasks', payload)
      invalidate(queryClient, 'tasks')
      toast(`Task «${trimmed}» creato`)
      resetForm()
    } catch {
      toast('Non sono riuscito a creare il task', 'offline')
    }
  }

  const onComplete = async (task: Task) => {
    if (!user) return
    try {
      await completeTask(queryClient, task, user.id)
      toast(`«${task.title}» fatto ✓`)
    } catch {
      toast('Non sono riuscito a completare il task', 'offline')
    }
  }

  const onDelete = async (task: Task) => {
    try {
      await deleteRecord('tasks', task.id)
      invalidate(queryClient, 'tasks')
      toast(`Task «${task.title}» eliminato`)
    } catch {
      toast('Non sono riuscito a eliminare il task', 'offline')
    }
  }

  const renderTask = (task: Task) => {
    const due = dateFromField(task.next_due_date)
    const assignee = task.expand?.assigned_to
    return (
      <li key={task.id} className="card flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{task.title}</p>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-stone-500">
            <span
              className={
                due && due < today
                  ? 'font-semibold text-red-600'
                  : due === today
                    ? 'font-semibold text-honey'
                    : ''
              }
            >
              {due ? relativeDueLabel(due) : 'senza scadenza'}
            </span>
            <span className="inline-flex items-center gap-1 text-stone-400">
              <Repeat className="size-3.5" />
              {frequencyLabel(task)}
            </span>
          </p>
          {task.note && <p className="truncate text-xs text-stone-400">{task.note}</p>}
        </div>
        {assignee && (
          <span
            title={assignee.name || assignee.email}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800"
          >
            {initials(assignee.name, assignee.email)}
          </span>
        )}
        <button
          type="button"
          onClick={() => onComplete(task)}
          className="btn-primary shrink-0 !px-4"
          aria-label={`Segna «${task.title}» come fatto`}
        >
          <Check className="size-5" strokeWidth={3} />
          Fatto
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`Elimina ${task.title}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-400 active:text-red-600"
        >
          <Trash2 className="size-5" />
        </button>
      </li>
    )
  }

  const recentCompletions = completionsQuery.data ?? []

  return (
    <div className="flex flex-col gap-7">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">Task</h1>
          <p className="text-sm text-stone-500">
            Faccende, turni e scadenze ricorrenti
          </p>
        </div>
        <button type="button" onClick={() => setShowForm((v) => !v)} className="btn-primary shrink-0">
          {showForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
          Nuovo
        </button>
      </div>

      {showForm && (
        <form onSubmit={onSubmit} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
          <div className="md:col-span-2">
            <Label>Titolo</Label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Es. Portare fuori la differenziata"
              className="field"
              required
            />
          </div>
          <div>
            <Label>Assegnatario</Label>
            <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="field">
              <option value="">Entrambi</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name || u.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>Frequenza</Label>
            <select
              value={freqType}
              onChange={(e) => setFreqType(e.target.value as FrequencyType)}
              className="field"
            >
              <option value="weekly">Settimanale</option>
              <option value="days">Ogni tot giorni</option>
              <option value="monthly">Mensile</option>
              <option value="once">Una tantum</option>
            </select>
          </div>
          {freqType === 'days' && (
            <div>
              <Label>Ogni quanti giorni?</Label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={freqDays}
                onChange={(e) => setFreqDays(e.target.value)}
                className="field"
              />
            </div>
          )}
          {freqType === 'weekly' && (
            <div>
              <Label>Quale giorno della settimana?</Label>
              <select
                value={freqWeekday}
                onChange={(e) => setFreqWeekday(e.target.value)}
                className="field"
              >
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          )}
          {freqType === 'monthly' && (
            <div>
              <Label>Quale giorno del mese? (1–28)</Label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={28}
                value={freqMonthDay}
                onChange={(e) => setFreqMonthDay(e.target.value)}
                className="field"
              />
            </div>
          )}
          <div>
            <Label>Prima scadenza</Label>
            <input
              type="date"
              value={firstDue}
              onChange={(e) => setFirstDue(e.target.value)}
              className="field"
            />
          </div>
          <div>
            <Label>Nota (facoltativa)</Label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. contenitore organico"
              className="field"
            />
          </div>
          <button type="submit" className="btn-primary w-full md:col-span-2">
            <Check className="size-5" strokeWidth={3} />
            Crea task
          </button>
        </form>
      )}

      {tasksQuery.isLoading ? (
        <p className="py-10 text-center text-sm text-stone-400">Caricamento…</p>
      ) : tasks.length === 0 ? (
        <EmptyState>
          Nessun task attivo. Creane uno: raccolta differenziata, pulizie, filtri,
          bollette… e verrà riproposto in automatico.
        </EmptyState>
      ) : (
        <>
          {overdue.length > 0 && (
            <section>
              <SectionTitle>
                In ritardo <Badge tone="red">{overdue.length}</Badge>
              </SectionTitle>
              <ul className="grid items-start gap-2.5 md:grid-cols-2">{overdue.map(renderTask)}</ul>
            </section>
          )}
          {dueToday.length > 0 && (
            <section>
              <SectionTitle>
                Oggi <Badge tone="amber">{dueToday.length}</Badge>
              </SectionTitle>
              <ul className="grid items-start gap-2.5 md:grid-cols-2">{dueToday.map(renderTask)}</ul>
            </section>
          )}
          {upcoming.length > 0 && (
            <section>
              <SectionTitle>Prossimi</SectionTitle>
              <ul className="grid items-start gap-2.5 md:grid-cols-2">{upcoming.map(renderTask)}</ul>
            </section>
          )}
          {noDate.length > 0 && (
            <section>
              <SectionTitle>Senza scadenza</SectionTitle>
              <ul className="grid items-start gap-2.5 md:grid-cols-2">{noDate.map(renderTask)}</ul>
            </section>
          )}
        </>
      )}

      {recentCompletions.length > 0 && (
        <section>
          <SectionTitle>
            <span className="inline-flex items-center gap-2">
              <History className="size-5 text-stone-400" />
              Completati di recente
            </span>
          </SectionTitle>
          <ul className="card flex flex-col divide-y divide-stone-100 !p-0">
            {recentCompletions.slice(0, 8).map((c) => {
              const title =
                c.task_title ?? c.expand?.task?.title ?? taskTitleById.get(c.task) ?? 'task'
              const when = c.completed_at ? dateFromField(c.completed_at) : ''
              const who =
                c.expand?.completed_by?.name || c.expand?.completed_by?.email || ''
              return (
                <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-leaf-soft text-leaf-dark">
                    <Check className="size-4" strokeWidth={3} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-stone-600">{title}</p>
                    <p className="text-xs text-stone-400">
                      {when && `${relativeDueLabel(when)}`}
                      {who && ` · ${who}`}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <p className="text-xs text-stone-400">
        Suggerimento: la prossima scadenza riparte sempre dal giorno in cui segni
        «Fatto» (tra {relativeDueLabel(addDaysISO(today, 7))} sarebbe il giro
        successivo di un task settimanale).
      </p>
    </div>
  )
}
