export type ThemeSetting = 'auto' | 'light' | 'dark'

const STORAGE_KEY = 'abita-theme'
let listenerRegistered = false

export function storedTheme(): ThemeSetting {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'auto') return raw
  } catch {
    /* storage non disponibile */
  }
  return 'auto'
}

function systemPrefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

export function applyTheme(setting: ThemeSetting): void {
  const dark = setting === 'dark' || (setting === 'auto' && systemPrefersDark())
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
}

/** Da chiamare prima del primo render: applica la scelta salvata (default: sistema). */
export function initTheme(): ThemeSetting {
  const setting = storedTheme()
  applyTheme(setting)
  if (!listenerRegistered) {
    listenerRegistered = true
    try {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      mq.addEventListener('change', () => {
        if (storedTheme() === 'auto') applyTheme('auto')
      })
    } catch {
      /* matchMedia non disponibile */
    }
  }
  return setting
}

export function persistTheme(setting: ThemeSetting): void {
  try {
    localStorage.setItem(STORAGE_KEY, setting)
  } catch {
    /* storage non disponibile */
  }
  applyTheme(setting)
}
