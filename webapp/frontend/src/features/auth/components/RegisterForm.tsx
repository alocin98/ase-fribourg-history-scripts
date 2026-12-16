import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { paths } from '@/config/paths'
import { ApiError } from '@/lib/api-client'
import { useAuth } from '@/lib/auth-context'
import type { ErrorKey } from '@/lib/i18n'

const inputClass =
  'w-full rounded-lg border border-[#dccdb3] bg-[#fffdf8] px-3.5 py-2 font-sans text-base text-[#2a1d10] outline-none placeholder:text-[0.8rem] placeholder:text-[#a8957b] focus:border-[#8a5a2b] focus:shadow-[0_0_0_3px_rgba(138,90,43,0.12)]'
const labelClass = 'flex flex-col gap-1.5 font-sans text-[0.85rem] font-semibold text-[#33251a]'
const submitClass =
  'w-fit shrink-0 cursor-pointer rounded-full border border-[#8a5a2b] bg-[#fffdf8] px-5 py-2.5 font-sans text-[0.95rem] font-bold text-[#8a5a2b] hover:bg-[#8a5a2b] hover:text-white disabled:cursor-not-allowed disabled:opacity-60'

type RegisterFormProps = {
  onSuccess: () => void
}

export function RegisterForm({ onSuccess }: RegisterFormProps) {
  const { t } = useTranslation()
  const { register } = useAuth()
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [error, setError] = useState<ErrorKey | ''>('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const updateField = (fieldName: keyof typeof formData, value: string) => {
    setFormData((current) => ({ ...current, [fieldName]: value }))
  }

  // Require all fields and matching passwords before creating the account.
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = formData.name.trim()
    const email = formData.email.trim()
    const password = formData.password
    const confirmPassword = formData.confirmPassword
    if (!name || !email || !password || !confirmPassword) {
      setError('errors.requiredFields')
      return
    }
    if (
      password.length < 12 ||
      !/\p{Ll}/u.test(password) ||
      !/\p{Lu}/u.test(password) ||
      !/\p{Nd}/u.test(password) ||
      !/[^\p{L}\p{N}\s]/u.test(password)
    ) {
      setError('errors.passwordTooShort')
      return
    }
    if (password !== confirmPassword) {
      setError('errors.passwordMismatch')
      return
    }

    setError('')
    setIsSubmitting(true)
    try {
      await register(name, email, password, confirmPassword)
      onSuccess()
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0
      if (status === 409) setError('errors.emailTaken')
      else if (status === 422) setError('errors.invalidEmail')
      else setError('errors.server')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form
      className="grid grid-cols-2 gap-4 rounded-xl border border-[#e8dcc8] bg-[#faf5ec] p-5 max-[640px]:grid-cols-1"
      onSubmit={handleSubmit}
    >
      <label className={labelClass}>
        {t('register.name')}
        <input
          className={inputClass}
          type="text"
          autoComplete="name"
          value={formData.name}
          onChange={(event) => updateField('name', event.target.value)}
          placeholder={t('register.namePlaceholder')}
        />
      </label>
      <label className={labelClass}>
        {t('register.email')}
        <input
          className={inputClass}
          type="email"
          autoComplete="email"
          value={formData.email}
          onChange={(event) => updateField('email', event.target.value)}
          placeholder={t('register.emailPlaceholder')}
        />
      </label>
      <label className={labelClass}>
        {t('register.password')}
        <input
          className={inputClass}
          type="password"
          autoComplete="new-password"
          minLength={12}
          value={formData.password}
          onChange={(event) => updateField('password', event.target.value)}
          placeholder={t('register.passwordPlaceholder')}
        />
        <span className="text-[0.75rem] font-normal text-[#5d657c]">
          {t('register.passwordHint')}
        </span>
      </label>
      <label className={labelClass}>
        {t('register.confirmPassword')}
        <input
          className={inputClass}
          type="password"
          autoComplete="new-password"
          value={formData.confirmPassword}
          onChange={(event) => updateField('confirmPassword', event.target.value)}
          placeholder={t('register.confirmPlaceholder')}
        />
      </label>
      {error && <p className="col-span-full m-0 text-[0.9rem] text-[#dc2626]">{t(error)}</p>}
      <div className="col-span-full mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <button type="submit" className={submitClass} disabled={isSubmitting}>
          {isSubmitting ? t('register.submitting') : t('register.submit')}
        </button>
        <p className="m-0 ml-auto text-right font-sans text-[0.9rem] text-[#6b5a45]">
          {t('register.hasAccount')}{' '}
          <Link
            className="font-bold text-[#8a5a2b] underline decoration-[#8a5a2b] underline-offset-[3px]"
            to={paths.auth.login.getHref()}
          >
            {t('register.login')}
          </Link>
        </p>
      </div>
    </form>
  )
}
