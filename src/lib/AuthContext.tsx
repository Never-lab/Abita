import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { pb, type AppUser } from './pb'

interface AuthState {
  user: AppUser | null
  isLoading: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState>({
  user: null,
  isLoading: true,
  login: async () => {},
  logout: () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const sync = () => {
      setUser((pb.authStore.record as AppUser | null) ?? null)
      setIsLoading(false)
    }
    sync()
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
    <AuthContext.Provider value={{ user, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  return useContext(AuthContext)
}
