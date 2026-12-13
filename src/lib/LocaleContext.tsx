import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import {
  detectLocale,
  isLocale,
  persistLocale,
  setCurrentLocale,
  storedLocale,
  translate,
  localeTag,
  type Locale,
} from './i18n'

export type Vars = Record<string, string | number>
export type TranslateFn = (key: string, vars?: Vars) => string

interface LocaleState {
  locale: Locale
  /** False finché l'utente non ha scelto esplicitamente una lingua (setup). */
  isSet: boolean
  setLocale: (code: Locale) => void
  t: TranslateFn
}

const LocaleContext = createContext<LocaleState>({
  locale: 'it',
  isSet: false,
  setLocale: () => {},
  t: (key) => key,
})

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => storedLocale() ?? detectLocale())
  const [isSet, setIsSet] = useState<boolean>(() => storedLocale() !== null)

  useEffect(() => {
    setCurrentLocale(locale)
    document.documentElement.lang = localeTag(locale)
  }, [locale])

  const setLocale = useCallback((code: Locale) => {
    persistLocale(isLocale(code) ? code : 'en')
    setLocaleState(code)
    setIsSet(true)
  }, [])

  const t = useCallback<TranslateFn>((key, vars) => translate(locale, key, vars), [locale])

  return (
    <LocaleContext.Provider value={{ locale, isSet, setLocale, t }}>
      {children}
    </LocaleContext.Provider>
  )
}

export function useLocale(): LocaleState {
  return useContext(LocaleContext)
}
