import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import LanguageSwitcher from './LanguageSwitcher'

type Tone = 'dark' | 'light'

const ToneContext = createContext<Tone>('dark')

function itemClass(tone: Tone, active = false): string {
  const base =
    'flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl border-0 bg-transparent px-3 text-left font-sans text-[0.92rem] font-semibold no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-60'
  if (tone === 'light') {
    return `${base} ${active ? 'bg-sand/15 text-cream-light' : 'text-cream hover:bg-sand/10'}`
  }
  return `${base} ${active ? 'bg-surface-hover text-ink' : 'text-ink-muted hover:bg-paper'}`
}

// Navigation link, highlighted on the current page.
export function MenuLink({ to, children }: { to: string; children: ReactNode }) {
  const tone = useContext(ToneContext)
  return (
    <NavLink to={to} end className={({ isActive }) => itemClass(tone, isActive)}>
      {children}
    </NavLink>
  )
}

// Menu action, such as signing out.
export function MenuButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  const tone = useContext(ToneContext)
  return (
    <button type="button" className={itemClass(tone)} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

// Language row at the bottom of the menu, separated from the links.
export function MenuLanguage() {
  const tone = useContext(ToneContext)
  const { t } = useTranslation()
  const light = tone === 'light'
  return (
    <div
      className={`mt-1 flex h-12 items-center justify-between gap-3 border-t px-3 pt-1 font-sans text-[0.85rem] ${light ? 'border-sand/15 text-gold-muted' : 'border-line-soft text-ink-subtle'}`}
    >
      <span>{t('nav.languageLabel')}</span>
      <LanguageSwitcher compact tone={tone} />
    </div>
  )
}

// On small screens, group header links and actions in a collapsible menu.
// On desktop, each page displays its links directly.
export default function HeaderMenu({
  children,
  className = '',
  tone = 'dark',
}: {
  children: ReactNode
  className?: string
  tone?: Tone
}) {
  const { t } = useTranslation()
  const location = useLocation()
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const light = tone === 'light'

  // Close the menu when navigating to another page.
  const [path, setPath] = useState(location.pathname)
  if (path !== location.pathname) {
    setPath(location.pathname)
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('touchstart', onPointerDown, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('touchstart', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <ToneContext.Provider value={tone}>
      <div ref={rootRef} className={`relative shrink-0 ${className}`}>
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? t('nav.closeMenu') : t('nav.openMenu')}
          onClick={() => setOpen((value) => !value)}
          className={`grid size-9 cursor-pointer place-items-center rounded-full border ${light ? 'border-sand/30 bg-night-soft/40 text-cream backdrop-blur-sm' : 'border-line-strong bg-card text-accent-strong'}`}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-[1.1rem]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {open ? (
              <path d="M6 6 L18 18 M18 6 L6 18" />
            ) : (
              <path d="M4 7 H20 M4 12 H20 M4 17 H20" />
            )}
          </svg>
        </button>
        {open && (
          <nav
            aria-label={t('nav.main')}
            className={`absolute top-[calc(100%+0.5rem)] right-0 z-50 flex w-56 max-w-[calc(100vw-1.5rem)] flex-col gap-0.5 rounded-2xl border p-1.5 shadow-[0_16px_40px_rgba(42,29,16,0.18)] ${light ? 'border-sand/25 bg-night-soft/95 backdrop-blur-md' : 'border-line bg-card'}`}
          >
            {children}
          </nav>
        )}
      </div>
    </ToneContext.Provider>
  )
}
