'use client'

import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'
import { Toaster } from 'sonner'

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'master-admin-theme'

interface ThemeContextValue {
  theme: ThemePreference
  resolvedTheme: ResolvedTheme
  mounted: boolean
  setTheme: (next: ThemePreference) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  resolvedTheme: 'light',
  mounted: false,
  setTheme: () => {},
  toggleTheme: () => {},
})

export function useTheme() {
  return useContext(ThemeContext)
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

function applyThemeToDocument(resolved: ResolvedTheme) {
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>('light')
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light')
  const [mounted, setMounted] = useState(false)

  const syncTheme = useCallback((pref: ThemePreference) => {
    const resolved: ResolvedTheme = pref === 'system' ? getSystemTheme() : pref
    setThemeState(pref)
    setResolvedTheme(resolved)
    applyThemeToDocument(resolved)
  }, [])

  // Hydrate initial preference from localStorage
  useEffect(() => {
    let saved: ThemePreference = 'light'
    try {
      const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
      if (raw === 'light' || raw === 'dark' || raw === 'system') {
        saved = raw
      }
    } catch {}

    syncTheme(saved)
    setMounted(true)
  }, [syncTheme])

  // Listen to OS theme changes when preference is `system`
  useEffect(() => {
    if (theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      const next = media.matches ? 'dark' : 'light'
      setResolvedTheme(next)
      applyThemeToDocument(next)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [theme])

  // Sync theme across browser tabs
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== THEME_STORAGE_KEY) return
      const next = event.newValue
      if (next === 'light' || next === 'dark' || next === 'system') {
        syncTheme(next)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [syncTheme])

  const setTheme = useCallback(
    (next: ThemePreference) => {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next)
      } catch {}
      syncTheme(next)
    },
    [syncTheme]
  )

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
  }, [resolvedTheme, setTheme])

  return (
    <ThemeContext.Provider
      value={{ theme, resolvedTheme, mounted, setTheme, toggleTheme }}
    >
      {children}
      <Toaster richColors position="top-right" theme={resolvedTheme} />
    </ThemeContext.Provider>
  )
}
