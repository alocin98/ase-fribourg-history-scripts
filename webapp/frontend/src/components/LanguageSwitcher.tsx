import { useTranslation } from 'react-i18next'

import { LANGUAGES } from '../i18n'

export default function LanguageSwitcher({
  className = '',
  compact = false,
  tone = 'dark',
}: {
  className?: string
  compact?: boolean
  tone?: 'dark' | 'light'
}) {
  const light = tone === 'light'
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage

  return (
    <div
      className={`flex shrink-0 items-center self-center rounded-full border ${light ? 'border-sand/30 bg-night-soft/40 backdrop-blur-sm' : 'border-line-input bg-card'} ${compact ? 'h-8 gap-0.5 p-0.5' : 'h-10 gap-[0.2rem] p-[0.2rem]'} ${className}`}
      role="group"
      aria-label={t('nav.language')}
    >
      {LANGUAGES.map((lng) => {
        const active = current === lng
        return (
          <button
            key={lng}
            type="button"
            lang={lng}
            aria-pressed={active}
            onClick={() => i18n.changeLanguage(lng)}
            className={`cursor-pointer rounded-full border-0 font-sans font-bold ${compact ? 'min-w-6 px-1.5 py-0.5 text-[0.6rem]' : 'min-w-8 px-[0.45rem] py-[0.35rem] text-[0.65rem]'} ${active ? (light ? 'bg-sand text-ink' : 'bg-ink text-cream') : light ? 'bg-transparent text-gold-muted/70 hover:text-cream' : 'bg-transparent text-ink-faint hover:text-accent'}`}
          >
            {lng.toUpperCase()}
          </button>
        )
      })}
    </div>
  )
}
