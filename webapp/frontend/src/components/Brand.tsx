import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

// Inlined in the bundle, so the logo shows at once on every page without a separate request.
import logoOnDark from '../assets/logo-on-dark.png?inline'
import logo from '../assets/logo.png?inline'

// App logo linking to the home page. Use the light variant on dark backgrounds such as the landing page.
export default function Brand({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const { t } = useTranslation()

  return (
    <Link to="/" className="inline-flex min-w-0 shrink-0 items-center no-underline">
      <img
        src={tone === 'light' ? logoOnDark : logo}
        alt={t('brand.name')}
        width={482}
        height={144}
        className="h-9 w-auto"
      />
    </Link>
  )
}
