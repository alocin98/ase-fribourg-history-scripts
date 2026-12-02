// The /login page accepts an email and password, then redirects to the account.
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { ErrorKey } from '../../i18n'

import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthProvider'
import Brand from '../../components/Brand'
import HeaderMenu, { MenuLanguage, MenuLink } from '../../components/HeaderMenu'
import LanguageSwitcher from '../../components/LanguageSwitcher'
import { useAuthTransition } from './useAuthTransition'

const inputClass =
  'w-full rounded-lg border border-[#dccdb3] bg-[#fffdf8] px-3.5 py-2.5 font-sans text-base text-[#2a1d10] outline-none placeholder:text-[0.8rem] placeholder:text-[#a8957b] focus:border-[#8a5a2b] focus:shadow-[0_0_0_3px_rgba(138,90,43,0.12)]'
const labelClass = 'flex flex-col gap-1.5 font-sans text-[0.85rem] font-semibold text-[#33251a]'
const navigationClass =
  'flex w-full items-center justify-between gap-3 px-5 py-5 sm:px-8 lg:px-10 max-[640px]:flex-wrap max-sm:flex-nowrap max-sm:px-4 max-sm:py-3'
const homeLinkClass =
  'inline-flex h-8 items-center rounded-full border border-[#dfcfb2] bg-[#fffdf8] px-2.5 font-sans text-[0.72rem] font-bold text-[#7a4d22] no-underline hover:bg-[#8a5a2b] hover:text-white'
const submitClass =
  'w-fit shrink-0 cursor-pointer rounded-full border border-[#8a5a2b] bg-[#fffdf8] px-5 py-2.5 font-sans text-[0.95rem] font-bold text-[#8a5a2b] hover:bg-[#8a5a2b] hover:text-white disabled:cursor-not-allowed disabled:opacity-60'

export default function LoginPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { login } = useAuth()
  const enterAnimation = useAuthTransition()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<ErrorKey | ''>('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Validate the fields, start a session, and show the account page.
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const emailValue = email.trim()
    if (!emailValue || !password) {
      setError('errors.requiredFields')
      return
    }

    setError('')
    setIsSubmitting(true)
    try {
      await login(emailValue, password)
      navigate('/app/documents')
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0
      if (status === 401) setError('errors.invalidCredentials')
      else if (status === 422) setError('errors.invalidEmail')
      else setError('errors.server')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#f4ede0] font-sans text-[#2a1d10]">
      <nav className={navigationClass} aria-label={t('nav.auth')}>
        <Brand />
        <div className="flex items-center gap-1.5 max-[640px]:w-full max-[640px]:justify-between max-sm:hidden">
          <LanguageSwitcher compact />
          <Link to="/" className={homeLinkClass}>
            {t('nav.home')}
          </Link>
        </div>
        <HeaderMenu className="sm:hidden">
          <MenuLink to="/">{t('nav.home')}</MenuLink>
          <MenuLink to="/register">{t('landing.create')}</MenuLink>
          <MenuLanguage />
        </HeaderMenu>
      </nav>

      <main
        className={`mx-auto flex min-h-0 w-full max-w-[580px] flex-1 items-center px-5 py-4 max-lg:items-start max-lg:overflow-y-auto max-lg:pt-4 sm:px-8 md:max-lg:pt-12 ${enterAnimation}`}
      >
        <div className="w-full overflow-hidden rounded-2xl border border-[#dfd1b9] bg-[#fffdf8] bg-[radial-gradient(16px_16px_at_0_0,rgba(138,90,43,0.7),transparent_72%),radial-gradient(16px_16px_at_100%_100%,rgba(138,90,43,0.7),transparent_72%)] px-7 py-6 shadow-[0_10px_28px_rgba(90,60,25,0.06)] max-[480px]:px-4">
          <h1 className="m-0 font-serif text-[1.6rem] leading-[1.2] font-semibold text-[#2a1d10]">
            {t('login.title')}
          </h1>
          <p className="mt-1.5 mb-4 font-sans text-base leading-[1.55] text-[#6b5a45]">
            {t('login.hint')}
          </p>

          <form
            className="flex flex-col gap-3 rounded-xl border border-[#e8dcc8] bg-[#faf5ec] p-4"
            onSubmit={handleSubmit}
          >
            <label className={labelClass}>
              {t('login.email')}
              <input
                className={inputClass}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t('login.emailPlaceholder')}
              />
            </label>
            <label className={labelClass}>
              {t('login.password')}
              <input
                className={inputClass}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={t('login.passwordPlaceholder')}
              />
            </label>
            {error && <p className="m-0 text-[0.9rem] text-[#dc2626]">{t(error)}</p>}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <button type="submit" className={submitClass} disabled={isSubmitting}>
                {isSubmitting ? t('login.submitting') : t('login.submit')}
              </button>
              <p className="m-0 ml-auto font-sans text-[0.9rem] text-[#6b5a45]">
                {t('login.noAccount')}{' '}
                <Link
                  className="font-bold text-[#8a5a2b] underline decoration-[#8a5a2b] underline-offset-[3px]"
                  to="/register"
                >
                  {t('login.createAccount')}
                </Link>
              </p>
            </div>
          </form>
        </div>
      </main>
    </div>
  )
}
