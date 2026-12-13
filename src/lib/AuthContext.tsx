import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { pb, type AppUser } from './pb'

interface AuthState {
  user: AppUser | null
  isLoading: boolean
  /** False per i profili limitati (sola lettura/spunta): le scritture complete sono bloccate anche lato server. */
  canWrite: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState>({
  user: null,
  isLoading: true,
  canWrite: false,
  login: async () => {},
  logout: () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const sync = () => {
      const record = pb.authStore.record as (AppUser & { collectionName?: string }) | null
      // Account disattivato da un admin: chiudi la sessione anche lato client
      // (le regole API con is_active sono la barriera vera, questa è la UX).
      if (record?.collectionName === 'users' && record.is_active === false) {
        pb.authStore.clear()
        setUser(null)
        setIsLoading(false)
        return
      }
      setUser(record)
      setIsLoading(false)
    }
    sync()
    // Il record salvato nel token può essere più vecchio del DB (es. campo
    // `role` aggiunto dopo): riallinea i campi custom con un refresh auth.
    if (pb.authStore.record?.collectionName === 'users') {
      pb.collection('users')
        .authRefresh()
        .catch(() => {
          /* token non più valido: la route protetta gestirà il redirect */
        })
    }
    const unsubscribe = pb.authStore.onChange(() => sync())
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe()
    }
  }, [])

  const login = async (email: string, password: string) => {
    await pb.collection('users').authWithPassword(email.trim(), password)
  }

  const logout = () => {
    pb.authStore.clear()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, canWrite: user?.role !== 'limited', login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  return useContext(AuthContext)
}
