import { Suspense, lazy, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/AuthContext'
import { useLocale } from './lib/LocaleContext'
import WelcomeLanguage from './components/WelcomeLanguage'
import Layout from './components/Layout'
import Login from './pages/Login'
import Oggi from './pages/Oggi'
// Code-splitting per rotta: al primo avvio scarichi solo shell + Home,
// le altre pagine si caricano al primo uso (e restano in cache PWA).
const Spesa = lazy(() => import('./pages/Spesa'))
const Dispensa = lazy(() => import('./pages/Dispensa'))
const TaskPage = lazy(() => import('./pages/Task'))
const Menu = lazy(() => import('./pages/Menu'))
const Spese = lazy(() => import('./pages/Spese'))
const Contatti = lazy(() => import('./pages/Contatti'))
const Calendario = lazy(() => import('./pages/Calendario'))
const Guida = lazy(() => import('./pages/Guida'))
const Members = lazy(() => import('./pages/Members'))
const Setup = lazy(() => import('./pages/Setup'))
const Altro = lazy(() => import('./pages/Altro'))

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth()
  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-cream">
        <p className="text-sm font-medium text-stone-400">Caricamento…</p>
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return <>{children}</>
}

export default function App() {
  const { isSet, setLocale, t } = useLocale()

  // Primo avvio su questo dispositivo: scelta lingua in setup, poi si procede.
  if (!isSet) return <WelcomeLanguage onSelect={setLocale} />

  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-cream">
          <p className="text-sm font-medium text-stone-400">{t('common.loading')}</p>
        </div>
      }
    >
      <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/setup" element={<Setup />} />
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Oggi />} />
        <Route path="spesa" element={<Spesa />} />
        <Route path="dispensa" element={<Dispensa />} />
        <Route path="task" element={<TaskPage />} />
        <Route path="menu" element={<Menu />} />
        <Route path="expenses" element={<Spese />} />
        <Route path="contacts" element={<Contatti />} />
        <Route path="calendario" element={<Calendario />} />
        <Route path="guida" element={<Guida />} />
        <Route path="members" element={<Members />} />
        <Route path="altro" element={<Altro />} />
      </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
