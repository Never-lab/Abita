import { useMemo, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, UserCheck, UserX, X } from 'lucide-react'
import { useCollection, createRecord, updateRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
import { invalidate } from '../lib/actions'
import { pb, type AppUser } from '../lib/pb'
import { initials } from '../lib/utils'
import { Badge, EmptyState, Label } from '../components/ui'
import { cn } from '../lib/cn'

type Role = 'admin' | 'member' | 'limited'

export default function Members() {
  const { user } = useAuth()
  const { t } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()

  const authRecord = pb.authStore.record as { collectionName?: string } | null
  const isAdmin = user?.role === 'admin' || authRecord?.collectionName === '_superusers'

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [role, setRole] = useState<Role>('member')

  const usersQuery = useCollection<AppUser>('users', { sort: 'name' })
  const users = usersQuery.data ?? []
  const activeAdmins = useMemo(
    () => users.filter((u) => u.role === 'admin' && u.is_active !== false),
    [users],
  )

  const resetForm = () => {
    setName('')
    setEmail('')
    setPassword('')
    setConfirm('')
    setRole('member')
    setEditingId(null)
    setShowForm(false)
  }

  const openEdit = (member: AppUser) => {
    setEditingId(member.id)
    setName(member.name ?? '')
    setEmail(member.email)
    setRole(member.role === 'admin' || member.role === 'limited' ? member.role : 'member')
    setPassword('')
    setConfirm('')
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    if (!trimmedName || !trimmedEmail) return

    const editing = editingId ? users.find((u) => u.id === editingId) : undefined
    const changingPassword = password.length > 0
    if (!editingId && password.length < 8) {
      toast(t('members.saveFailed'), 'offline')
      return
    }
    if (changingPassword && (password.length < 8 || password !== confirm)) {
      toast(t('members.saveFailed'), 'offline')
      return
    }
    // Mai lasciare la famiglia senza almeno un amministratore attivo.
    if (
      editing &&
      editing.role === 'admin' &&
      editing.is_active !== false &&
      role !== 'admin' &&
      activeAdmins.length <= 1
    ) {
      toast(t('members.lastAdmin'), 'offline')
      return
    }

    const payload: Record<string, unknown> = {
      name: trimmedName,
      email: trimmedEmail,
      role,
      ...(changingPassword
        ? { password, passwordConfirm: confirm }
        : {}),
    }
    try {
      if (editingId) {
        await updateRecord('users', editingId, payload)
      } else {
        await createRecord('users', {
          ...payload,
          is_active: true,
          password,
          passwordConfirm: confirm,
        })
      }
      invalidate(queryClient, 'users')
      toast(t('members.saved', { name: trimmedName }))
      resetForm()
    } catch {
      toast(t('members.saveFailed'), 'offline')
    }
  }

  const onToggleActive = async (member: AppUser) => {
    const nextActive = member.is_active === false
    if (!nextActive && member.role === 'admin' && activeAdmins.length <= 1) {
      toast(t('members.lastAdmin'), 'offline')
      return
    }
    try {
      await updateRecord('users', member.id, { is_active: nextActive })
      invalidate(queryClient, 'users')
      toast(
        nextActive
          ? t('members.activated', { name: member.name || member.email })
          : t('members.deactivated', { name: member.name || member.email }),
      )
    } catch {
      toast(t('members.actionFailed'), 'offline')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">
            {t('nav.members')}
          </h1>
          <p className="text-sm text-stone-500">{t('members.subtitle')}</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => (showForm ? resetForm() : setShowForm(true))}
            className="btn-primary shrink-0"
          >
            {showForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
            {t('members.addMember')}
          </button>
        )}
      </div>

      <p className="text-sm text-stone-500">{t('members.hint')}</p>

      {showForm && isAdmin && (
        <form onSubmit={onSubmit} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
          <h2 className="font-display text-lg font-semibold text-ink md:col-span-2">
            {editingId ? t('members.editMember') : t('members.addMember')}
          </h2>
          <div>
            <Label>{t('members.name')}</Label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="field" required />
          </div>
          <div>
            <Label>{t('setup.email')}</Label>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
              required
            />
          </div>
          <div>
            <Label>{t('members.role')}</Label>
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="field">
              <option value="member">{t('members.roleMember')}</option>
              <option value="limited">{t('members.roleLimited')}</option>
              <option value="admin">{t('members.roleAdmin')}</option>
            </select>
          </div>
          <div>
            <Label>{t('setup.password')}</Label>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field"
              required={!editingId}
              minLength={8}
            />
            {editingId && <p className="mt-1 text-xs text-stone-400">{t('members.passwordKeepHint')}</p>}
          </div>
          <div>
            <Label>{t('setup.passwordConfirm')}</Label>
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="field"
              required={!editingId || password.length > 0}
            />
          </div>
          <div className="flex gap-2 md:col-span-2">
            <button type="submit" className="btn-primary flex-1">
              {t('members.save')}
            </button>
            <button type="button" onClick={resetForm} className="btn-ghost">
              {t('members.cancel')}
            </button>
          </div>
        </form>
      )}

      {usersQuery.isLoading ? (
        <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
      ) : users.length === 0 ? (
        <EmptyState>{t('members.empty')}</EmptyState>
      ) : (
        <div className="grid items-start gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {users.map((member) => {
            const isSelf = member.id === user?.id
            const isActive = member.is_active !== false
            return (
              <article key={member.id} className="card flex flex-col gap-2.5">
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'flex size-11 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                      isActive
                        ? 'bg-leaf-soft text-leaf-dark'
                        : 'bg-stone-200 text-stone-500',
                    )}
                  >
                    {initials(member.name, member.email)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                      <span className="truncate">{member.name || member.email}</span>
                      {isSelf && <Badge tone="green">{t('members.you')}</Badge>}
                    </p>
                    <p className="truncate text-sm text-stone-400">{member.email}</p>
                    <p className="mt-1 flex flex-wrap gap-1.5">
                      <Badge
                        tone={member.role === 'admin' ? 'green' : member.role === 'limited' ? 'amber' : 'stone'}
                      >
                        {member.role === 'admin'
                          ? t('members.roleAdmin')
                          : member.role === 'limited'
                            ? t('members.roleLimited')
                            : t('members.roleMember')}
                      </Badge>
                      <Badge tone={isActive ? 'green' : 'red'}>
                        {isActive ? t('members.active') : t('members.inactive')}
                      </Badge>
                    </p>
                  </div>
                </div>
                {isAdmin && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(member)}
                      aria-label={t('members.editAria', { name: member.name || member.email })}
                      className="btn-ghost !min-h-10 flex-1 !px-3 text-sm"
                    >
                      <Pencil className="size-4" />
                      {t('members.editMember')}
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => onToggleActive(member)}
                        className="btn-ghost !min-h-10 !px-3 text-sm"
                      >
                        {isActive ? (
                          <>
                            <UserX className="size-4 text-red-600" />
                            {t('members.deactivate')}
                          </>
                        ) : (
                          <>
                            <UserCheck className="size-4 text-leaf" />
                            {t('members.activate')}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
