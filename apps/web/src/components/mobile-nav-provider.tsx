'use client'

import { Menu, X } from 'lucide-react'
import { usePathname } from 'next/navigation'
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'

interface MobileNavContextValue {
  isOpen: boolean
  open: () => void
  close: () => void
  toggle: () => void
}

const MobileNavContext = createContext<MobileNavContextValue>({
  isOpen: false,
  open: () => {},
  close: () => {},
  toggle: () => {},
})

export function useMobileNav() {
  return useContext(MobileNavContext)
}

export function MobileNavProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const pathname = usePathname()
  const prevPathnameRef = useRef(pathname)

  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  const toggle = useCallback(() => setIsOpen((prev) => !prev), [])

  // Auto-close mobile drawer on route navigation
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname
      setIsOpen(false)
    }
  }, [pathname])

  // Close on Escape and lock body scroll while drawer is open
  useEffect(() => {
    if (!isOpen) return

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  return (
    <MobileNavContext.Provider value={{ isOpen, open, close, toggle }}>
      {children}
    </MobileNavContext.Provider>
  )
}

export function MobileMenuButton() {
  const { toggle, isOpen } = useMobileNav()

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={
        isOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'
      }
      aria-expanded={isOpen}
      className="lg:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-surface-container bg-surface-container-low text-on-surface hover:bg-surface-container hover:text-primary transition-colors cursor-pointer"
    >
      <Menu className="h-5 w-5" />
    </button>
  )
}

export function MobileSidebarDrawer({ children }: { children: ReactNode }) {
  const { isOpen, close } = useMobileNav()

  if (!isOpen) return null

  return (
    <dialog
      open
      aria-modal="true"
      aria-label="Menu de navegação"
      className="fixed inset-0 z-50 m-0 flex h-dvh w-screen max-h-none max-w-none border-0 bg-transparent p-0 lg:hidden"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Fechar menu"
        onClick={close}
        className="fixed inset-0 bg-on-background/40 backdrop-blur-xs animate-in fade-in-0 duration-150"
      />

      {/* Slide-in Drawer Panel */}
      <aside className="relative z-10 flex h-dvh w-72 max-w-[85vw] flex-col border-r border-surface-container bg-surface shadow-2xl animate-in slide-in-from-left duration-200">
        <button
          type="button"
          onClick={close}
          aria-label="Fechar menu"
          className="absolute right-3 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
        {children}
      </aside>
    </dialog>
  )
}
