import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type ThemePref = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const KEY = 'theme'
const query = () => window.matchMedia('(prefers-color-scheme: dark)')

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
  } catch {
    return 'system'
  }
}
const resolve = (p: ThemePref): ResolvedTheme => (p === 'system' ? (query().matches ? 'dark' : 'light') : p)

type ThemeState = { pref: ThemePref; resolved: ResolvedTheme; setPref: (p: ThemePref) => void }
const Ctx = createContext<ThemeState | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(readPref)
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolve(readPref()))

  // Keep <html data-theme> in step with the choice; follow the operating system while on "system".
  useEffect(() => {
    const apply = () => {
      const r = resolve(pref)
      setResolved(r)
      document.documentElement.dataset.theme = r
    }
    apply()
    if (pref !== 'system') return
    const mq = query()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [pref])

  // Stay in sync with other tabs.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === KEY && setPrefState(readPref())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const setPref = useCallback((p: ThemePref) => {
    try {
      localStorage.setItem(KEY, p)
    } catch {
      /* storage unavailable: the choice still applies for this visit */
    }
    setPrefState(p)
  }, [])

  const value = useMemo(() => ({ pref, resolved, setPref }), [pref, resolved, setPref])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useTheme must be used inside ThemeProvider')
  return v
}
