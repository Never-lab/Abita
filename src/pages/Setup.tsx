import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Home, LoaderCircle, ShieldCheck } from 'lucide-react'
import { pb } from '../lib/pb'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import LanguageSelect from '../components/LanguageSelect'
import { Label } from '../components/ui'

/**
 * Prima configurazione guidata (solo finché non esiste un account familiare):
 * accede come superuser PocketBase (credenziali dalle variabili Railway o
 * generate al primo avvio e stampate nei log del servizio), crea gli account
 * familiari e marca il setup come completato in app_meta.
 */
export default function Setup() {
  const { user } = useAuth()
  const { t } = useLocale()

  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [famName, setFamName] = useState('')
  const [famEmail, setFamEmail] = useState('')
  const [famPassword, setFamPassword] = useState('')
  const [famConfirm, setFamConfirm] = useState('')
  const [fam2Name, setFam2Name] = useState('')
  const [fam2Email, setFam2Email] = useState('')
  const [fam2Password, setFam2Password] = useState('')
  const [fam2Confirm, setFam2Confirm] = useState('')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [alreadyDone, setAlreadyDone] = useState(false)
  const [backendReady, setBackendReady] = useState<boolean | null>(null)

  useEffect(() => {
    let alive = true
    pb.collection('app_meta')
      .getFirstListItem('key="initialized"')
      .then((rec) => {
        if (!alive) return
        setBackendReady(true)
        if (rec.value === 'true') setAlreadyDone(true)
      })
      .catch(() => {
        // Collezione assente: il bootstrap non è mai andato a buon fine
        // (es. superuser creato a mano senza PB_ADMIN_*): niente form.
        if (alive) setBackendReady(false)
      })
    return () => {
      alive = false
    }
  }, [])

  if (user) return <Navigate to="/" replace />

  const passwordMismatch =
    (famPassword.length > 0 && famPassword !== famConfirm) ||
    (fam2Password.length > 0 && fam2Password !== fam2Confirm)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const hasSecond = fam2Name.trim() || fam2Email.trim() || fam2Password
    if (
      !famName.trim() ||
      !famEmail.trim() ||
      famPassword.length < 8 ||
      passwordMismatch ||
      (hasSecond && (!fam2Name.trim() || !fam2Email.trim() || fam2Password.length < 8))
    ) {
      setError(t('setup.failed'))
      return
    }
    setBusy(true)
    try {
      // 1) Autenticazione come superuser PocketBase
      await pb.collection('_superusers').authWithPassword(adminEmail.trim(), adminPassword)

      // 2) Creazione account familiari (come superuser bypassa le regole API)
      await pb.collection('users').create({
        email: famEmail.trim(),
        password: famPassword,
        passwordConfirm: famConfirm,
        name: famName.trim(),
        role: 'admin',
        is_active: true,
      })
      if (hasSecond) {
        await pb.collection('users').create({
          email: fam2Email.trim(),
          password: fam2Password,
          passwordConfirm: fam2Confirm,
          name: fam2Name.trim(),
          role: 'member',
          is_active: true,
        })
      }

      // 3) Marca il setup come completato (app_meta è leggibile pubblicamente)
      try {
        const meta = await pb.collection('app_meta').getFirstListItem('key="initialized"')
        await pb.collection('app_meta').update(meta.id, { value: 'true' })
      } catch {
        await pb.collection('app_meta').create({ key: 'initialized', value: 'true' })
      }

      pb.authStore.clear()
      window.location.href = '/login?setup=done'
    } catch (err) {
      console.warn('[setup] fallito', err)
      pb.authStore.clear()
      setError(t('setup.failed'))
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-cream px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-4 flex justify-end">
          <LanguageSelect />
        </div>

        <div className="mb-6 text-center">
          <span className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl bg-leaf text-white shadow-lg shadow-leaf/20">
            <Home className="size-8" strokeWidth={2.2} />
          </span>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            {t('setup.title')}
          </h1>
          <p className="mx-auto mt-2 max-w-sm text-sm text-stone-500">{t('setup.subtitle')}</p>
        </div>

        {backendReady === false ? (
          <div className="card border-amber-300 bg-amber-50 p-5">
            <p className="text-sm font-medium text-amber-800">{t('setup.backendNotReady')}</p>
          </div>
        ) : alreadyDone ? (
          <div className="card flex flex-col items-center gap-3 p-6 text-center">
            <ShieldCheck className="size-10 text-leaf" />
            <p className="font-medium text-ink">{t('login.setupDone')}</p>
            <Link to="/login" className="btn-primary w-full">
              {t('login.submit')}
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="card flex flex-col gap-5 p-6">
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-display text-base font-semibold text-ink">
                {t('setup.adminSection')}
              </legend>
              <div>
                <Label>{t('setup.adminEmail')}</Label>
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="field"
                />
              </div>
              <div>
                <Label>{t('setup.adminPassword')}</Label>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="field"
                />
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-3 border-t border-stone-200 pt-4">
              <legend className="font-display text-base font-semibold text-ink">
                {t('setup.familySection')}
              </legend>
              <div>
                <Label>{t('setup.name')}</Label>
                <input
                  value={famName}
                  onChange={(e) => setFamName(e.target.value)}
                  className="field"
                  required
                />
              </div>
              <div>
                <Label>{t('setup.email')}</Label>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={famEmail}
                  onChange={(e) => setFamEmail(e.target.value)}
                  className="field"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>{t('setup.password')}</Label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={famPassword}
                    onChange={(e) => setFamPassword(e.target.value)}
                    className="field"
                  />
                </div>
                <div>
                  <Label>{t('setup.passwordConfirm')}</Label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    value={famConfirm}
                    onChange={(e) => setFamConfirm(e.target.value)}
                    className="field"
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="flex flex-col gap-3 border-t border-stone-200 pt-4">
              <legend className="font-display text-base font-semibold text-ink">
                {t('setup.family2Section')}
              </legend>
              <div>
                <Label>{t('setup.name')}</Label>
                <input
                  value={fam2Name}
                  onChange={(e) => setFam2Name(e.target.value)}
                  className="field"
                />
              </div>
              <div>
                <Label>{t('setup.email')}</Label>
                <input
                  type="email"
                  autoComplete="email"
                  value={fam2Email}
                  onChange={(e) => setFam2Email(e.target.value)}
                  className="field"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>{t('setup.password')}</Label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={fam2Password}
                    onChange={(e) => setFam2Password(e.target.value)}
                    className="field"
                  />
                </div>
                <div>
                  <Label>{t('setup.passwordConfirm')}</Label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={fam2Confirm}
                    onChange={(e) => setFam2Confirm(e.target.value)}
                    className="field"
                  />
                </div>
              </div>
            </fieldset>

            {error && (
              <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </p>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy && <LoaderCircle className="size-5 animate-spin" />}
              {busy ? t('setup.working') : t('setup.submit')}
            </button>
          </form>
        )}

        <p className="mt-4 px-2 text-center text-xs leading-relaxed text-stone-400">
          {t('setup.altHint')}
        </p>
      </div>
    </div>
  )
}
