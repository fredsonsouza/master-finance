'use client'

import { Monitor, Moon, Sun } from 'lucide-react'
import { type ThemePreference, useTheme } from './theme-provider'

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { resolvedTheme, mounted, toggleTheme } = useTheme()

  const isDark = mounted && resolvedTheme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
      title={isDark ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
      className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-surface-container bg-surface-container-low text-on-surface-variant hover:border-primary/40 hover:text-primary transition-colors cursor-pointer ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
    </button>
  )
}

const OPTIONS: {
  value: ThemePreference
  label: string
  icon: typeof Sun
}[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
]

export function ThemeModeSelector() {
  const { theme, mounted, setTheme } = useTheme()
  const active = mounted ? theme : 'light'

  return (
    <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-surface-container bg-surface-container-low p-1">
      {OPTIONS.map((opt) => {
        const Icon = opt.icon
        const isSelected = active === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => setTheme(opt.value)}
            aria-pressed={isSelected}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              isSelected
                ? 'bg-primary text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
