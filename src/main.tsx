import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './lib/AuthContext.tsx'
import { LocaleProvider } from './lib/LocaleContext.tsx'
import { ToastProvider } from './components/Toast.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { initTheme } from './lib/theme.ts'

initTheme()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

// Aggiornamento PWA: quando arriva una nuova versione, attivala e ricarica
// subito, così nessuno resta bloccato sulla vecchia interfaccia in cache.
// Controlla anche periodicamente che ci siano aggiornamenti.
let updateSW: (reloadPage?: boolean) => Promise<void>
updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void updateSW(true)
  },
  onRegisteredSW(_swUrl, registration) {
    if (registration) {
      setInterval(
        () => {
          void registration.update()
        },
        60 * 60 * 1000,
      )
    }
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <AuthProvider>
          <ToastProvider>
            <BrowserRouter>
              <ErrorBoundary>
                <App />
              </ErrorBoundary>
            </BrowserRouter>
          </ToastProvider>
        </AuthProvider>
      </LocaleProvider>
    </QueryClientProvider>
  </StrictMode>,
)
