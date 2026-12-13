import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, WifiOff } from 'lucide-react'

type ToastKind = 'ok' | 'offline'

interface ToastState {
  message: string
  kind: ToastKind
  key: number
}

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<number | null>(null)

  const show = useCallback((message: string, kind: ToastKind = 'ok') => {
    setToast({ message, kind, key: Date.now() })
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div
          key={toast.key}
          className="fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 md:bottom-6"
          role="status"
        >
          <div className="flex max-w-sm items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-medium text-white shadow-xl">
            {toast.kind === 'offline' ? (
              <WifiOff className="size-4 shrink-0 text-amber-300" />
            ) : (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-300" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
