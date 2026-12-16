import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { paths } from '@/config/paths'
import { ApiError } from '@/lib/api-client'
import { useAuth } from '@/lib/auth-context'
import type { ErrorKey } from '@/lib/i18n'

const inputClass =
  'w-full rounded-lg border border-[#dccdb3] bg-[#fffdf8] px-3.5 py-2.5 font-sans text-base text-[#2a1d10] outline-none placeholder:text-[0.8rem] placeholder:text-[#a8957b] focus:border-[#8a5a2b] focus:shadow-[0_0_0_3px_rgba(138,90,43,0.12)]'
const labelClass = 'flex flex-col gap-1.5 font-sans text-[0.85rem] font-semibold text-[#33251a]'
const submitClass =
  'w-fit shrink-0 cursor-pointer rounded-full border border-[#8a5a2b] bg-[#fffdf8] px-5 py-2.5 font-sans text-[0.95rem] font-bold text-[#8a5a2b] hover:bg-[#8a5a2b] hover:text-white disabled:cursor-not-allowed disabled:opacity-60'

type LoginFormProps = {
  onSuccess: () => void
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { t } = useTranslation()
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<ErrorKey | ''>('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Validate the fields, start a session, and notify the caller.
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
      onSuccess()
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
            to={paths.auth.register.getHref()}
          >
            {t('login.createAccount')}
          </Link>
        </p>
      </div>
    </form>
  )
}
