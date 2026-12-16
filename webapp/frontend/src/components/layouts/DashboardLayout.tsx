import { useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import HeaderMenu, { MenuButton, MenuLanguage, MenuLink } from '@/components/layouts/HeaderMenu'
import Brand from '@/components/ui/Brand'
import LanguageSwitcher from '@/components/ui/LanguageSwitcher'
import { paths } from '@/config/paths'
import { useAuth } from '@/lib/auth-context'

type ShellLocationState = { logoutFailed?: boolean }

export default function DashboardLayout({
  children,
  headerCenter,
}: {
  children: ReactNode
  headerCenter?: ReactNode
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { logout } = useAuth()
  const [isLeaving, setIsLeaving] = useState(false)
  const logoutFailed = Boolean((location.state as ShellLocationState | null)?.logoutFailed)

  const handleLogout = async () => {
    const returnTo = `${location.pathname}${location.search}`
    setIsLeaving(true)
    navigate(paths.home.getHref(), { replace: true })
    try {
      await logout()
    } catch {
      setIsLeaving(false)
      navigate(returnTo, {
        replace: true,
        state: { logoutFailed: true } satisfies ShellLocationState,
      })
    }
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#f4ede0] font-sans text-[#2a1d10]">
      <header className="relative flex min-h-16 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#e8dcc8] bg-[#fffdf8] px-5 py-3 max-[640px]:px-3">
        <Brand />
        {headerCenter && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-1/2 z-50 hidden -translate-y-1/2 justify-center px-4 lg:flex">
              <div className="pointer-events-auto w-full max-w-[17.25rem]">{headerCenter}</div>
            </div>
            <div className="order-last w-full min-w-0 lg:hidden">{headerCenter}</div>
          </>
        )}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 max-sm:hidden">
          <nav className="flex items-center" aria-label={t('nav.main')}>
            <NavLink
              to={paths.app.documents.getHref()}
              end
              className={({ isActive }) =>
                `px-2 py-1.5 font-sans text-[0.88rem] font-semibold underline decoration-[#dcc49c] underline-offset-[4px] ${
                  isActive
                    ? 'text-[#5e3b18] decoration-[#7a4d22]'
                    : 'text-[#4a3b2a] hover:text-[#5e3b18] hover:decoration-[#7a4d22]'
                }`
              }
            >
              {t('documents.nav')}
            </NavLink>
          </nav>
          <LanguageSwitcher compact />
          <button
            type="button"
            className="inline-flex h-8 cursor-pointer items-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-2.5 font-sans text-[0.72rem] font-bold text-[#7a4d22] hover:bg-[#8a5a2b] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
            onClick={handleLogout}
            disabled={isLeaving}
          >
            {t('nav.signOut')}
          </button>
        </div>
        <HeaderMenu className="ml-auto sm:hidden">
          <MenuLink to={paths.app.documents.getHref()}>{t('documents.nav')}</MenuLink>
          <MenuButton onClick={handleLogout} disabled={isLeaving}>
            {t('nav.signOut')}
          </MenuButton>
          <MenuLanguage />
        </HeaderMenu>
      </header>
      {logoutFailed && (
        <p
          className="m-0 bg-[#fffdf8] px-5 pb-2 text-right text-[0.85rem] text-[#dc2626]"
          role="alert"
        >
          {t('errors.server')}
        </p>
      )}

      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{children}</div>
    </div>
  )
}
