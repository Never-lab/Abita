import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Home, KeyRound, Mail, LoaderCircle, Sparkles } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { pb } from '../lib/pb'
import { useToast } from '../components/Toast'
import LanguageSelect from '../components/LanguageSelect'

export default function Login() {
  const { user, isLoading, login } = useAuth()
  const { t } = useLocale()
  const toast = useToast()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [setupNeeded, setSetupNeeded] = useState(false)
  const [metaMissing, setMetaMissing] = useState(false)

  // Setup mai completato su questo server? Mostra l'ingresso al setup guidato.
  useEffect(() => {
    let alive = true
    pb.collection('app_meta')
      .getFirstListItem('key="initialized"')
      .then((rec) => {
        if (alive) setSetupNeeded(rec.value !== 'true')
      })
      .catch(() => {
        if (alive) {
          setSetupNeeded(true)
          setMetaMissing(true)
        }
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (new URLSearchParams(location.search).get('setup') === 'done') {
      toast(t('login.setupDone'))
      window.history.replaceState({}, '', location.pathname)
    }
    // solo al mount: il parametro viene rimosso subito dopo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!isLoading && user) return <Navigate to="/" replace />

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(email, password)
    } catch {
      setError(t('login.invalidCredentials'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-cream px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-4 flex justify-end">
          <LanguageSelect />
        </div>

        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl bg-leaf text-white shadow-lg shadow-leaf/20">
            <Home className="size-8" strokeWidth={2.2} />
          </span>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">{t('app.name')}</h1>
          <p className="mt-1 text-sm text-stone-500">{t('login.subtitle')}</p>
        </div>

        {setupNeeded && (
          <div className="card mb-4 border-leaf/30 bg-leaf-soft/60 p-4">
            <p className="text-sm font-medium text-leaf-dark">
              {metaMissing ? t('setup.backendNotReady') : t('login.setupHint')}
            </p>
            <Link to="/setup" className="btn-primary mt-3 w-full">
              <Sparkles className="size-5" />
              {t('login.setupCta')}
            </Link>
          </div>
        )}

        <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-6">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-stone-700">
              {t('login.email')}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-stone-400" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('login.emailPlaceholder')}
                className="field pl-12"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-sm font-semibold text-stone-700"
            >
              {t('login.password')}
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-stone-400" />
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('login.passwordPlaceholder')}
                className="field pl-12"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? <LoaderCircle className="size-5 animate-spin" /> : null}
            {t('login.submit')}
          </button>
          <p className="text-center text-xs text-stone-400">{t('login.reservedNote')}</p>
        </form>
      </div>
    </div>
  )
}
