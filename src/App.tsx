import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/AuthContext'
import { useLocale } from './lib/LocaleContext'
import WelcomeLanguage from './components/WelcomeLanguage'
import Layout from './components/Layout'
import Login from './pages/Login'
import Oggi from './pages/Oggi'
import Spesa from './pages/Spesa'
import Dispensa from './pages/Dispensa'
import TaskPage from './pages/Task'
import Menu from './pages/Menu'
import Spese from './pages/Spese'
import Contatti from './pages/Contatti'
import Setup from './pages/Setup'
import Altro from './pages/Altro'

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
  const { isSet, setLocale } = useLocale()

  // Primo avvio su questo dispositivo: scelta lingua in setup, poi si procede.
  if (!isSet) return <WelcomeLanguage onSelect={setLocale} />

  return (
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
        <Route path="altro" element={<Altro />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
