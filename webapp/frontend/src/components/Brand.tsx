import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

// App name in a classic typeface. Use the light variant on dark backgrounds such as the landing page.
export default function Brand({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const { t } = useTranslation()
  const light = tone === 'light'

  return (
    <Link
      to="/"
      className={`inline-flex min-w-0 shrink items-baseline font-serif text-[1.35rem] tracking-[0.01em] whitespace-nowrap no-underline ${light ? 'text-cream' : 'text-ink'}`}
      aria-label={t('brand.name')}
    >
      Manuscript&nbsp;<em className={light ? 'text-gold' : 'text-accent'}>AI</em>
    </Link>
  )
}
