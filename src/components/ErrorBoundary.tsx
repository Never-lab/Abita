import { Component, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import { translateStatic } from '../lib/i18n'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Rete di sicurezza UI: un errore di render non deve mai lasciare
 * una pagina bianca senza spiegazioni né via di uscita.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('[ui] errore di rendering', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-dvh items-center justify-center bg-cream px-4 py-10">
        <div className="card flex w-full max-w-sm flex-col items-center gap-3 p-6 text-center">
          <span className="flex size-14 items-center justify-center rounded-3xl bg-red-100 text-red-600">
            <TriangleAlert className="size-7" />
          </span>
          <h1 className="font-display text-xl font-bold text-ink">
            {translateStatic('common.errorTitle')}
          </h1>
          <p className="text-sm text-stone-500">{translateStatic('common.errorMessage')}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary mt-1 w-full"
          >
            {translateStatic('common.errorReload')}
          </button>
        </div>
      </div>
    )
  }
}
