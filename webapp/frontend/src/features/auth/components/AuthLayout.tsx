import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import HeaderMenu, { MenuLanguage, MenuLink } from '@/components/layouts/HeaderMenu'
import Brand from '@/components/ui/Brand'
import LanguageSwitcher from '@/components/ui/LanguageSwitcher'
import { paths } from '@/config/paths'
import { useAuthTransition } from '../hooks/useAuthTransition'

const navigationClass =
  'flex w-full items-center justify-between gap-3 px-5 py-5 sm:px-8 lg:px-10 max-[640px]:flex-wrap max-sm:flex-nowrap max-sm:px-4 max-sm:py-3'
const navLinkClass =
  'inline-flex h-8 items-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-2.5 font-sans text-[0.72rem] font-bold text-[#7a4d22] no-underline hover:bg-[#8a5a2b] hover:text-white'

type AuthLayoutProps = {
  title: string
  hint: string
  mode: 'login' | 'register'
  children: ReactNode
}

export function AuthLayout({ title, hint, mode, children }: AuthLayoutProps) {
  const { t } = useTranslation()
  const enterAnimation = useAuthTransition()
  const isRegister = mode === 'register'

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#f4ede0] font-sans text-[#2a1d10]">
      <nav className={navigationClass} aria-label={t('nav.auth')}>
        <Brand />
        <div
          className={
            isRegister
              ? 'flex flex-wrap items-center gap-1.5 max-sm:hidden'
              : 'flex items-center gap-1.5 max-[640px]:w-full max-[640px]:justify-between max-sm:hidden'
          }
        >
          <LanguageSwitcher compact />
          <Link to={paths.home.getHref()} className={navLinkClass}>
            {t('nav.home')}
          </Link>
          {isRegister && (
            <Link to={paths.auth.login.getHref()} className={navLinkClass}>
              {t('nav.signIn')}
            </Link>
          )}
        </div>
        <HeaderMenu className="sm:hidden">
          <MenuLink to={paths.home.getHref()}>{t('nav.home')}</MenuLink>
          {isRegister ? (
            <MenuLink to={paths.auth.login.getHref()}>{t('nav.signIn')}</MenuLink>
          ) : (
            <MenuLink to={paths.auth.register.getHref()}>{t('landing.create')}</MenuLink>
          )}
          <MenuLanguage />
        </HeaderMenu>
      </nav>

      <main
        className={`mx-auto flex min-h-0 w-full ${isRegister ? 'max-w-[760px]' : 'max-w-[580px]'} flex-1 items-center px-5 py-4 max-lg:items-start max-lg:overflow-y-auto max-lg:pt-4 sm:px-8 md:max-lg:pt-12 ${enterAnimation}`}
      >
        <div
          className={`w-full overflow-hidden rounded-2xl border border-[#dfd1b9] bg-[#fffdf8] bg-[radial-gradient(16px_16px_at_0_0,rgba(138,90,43,0.7),transparent_72%),radial-gradient(16px_16px_at_100%_100%,rgba(138,90,43,0.7),transparent_72%)] shadow-[0_10px_28px_rgba(90,60,25,0.06)] max-[480px]:px-4 ${isRegister ? 'px-7 py-7 max-[640px]:px-5' : 'px-7 py-6'}`}
        >
          <h1 className="m-0 font-serif text-[1.6rem] leading-[1.2] font-semibold text-[#2a1d10]">
            {title}
          </h1>
          <p
            className={`font-sans text-base text-[#6b5a45] ${isRegister ? 'mt-2 mb-5 leading-[1.6]' : 'mt-1.5 mb-4 leading-[1.55]'}`}
          >
            {hint}
          </p>
          {children}
        </div>
      </main>
    </div>
  )
}
