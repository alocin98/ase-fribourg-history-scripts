import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { paths } from '@/config/paths'
import { AuthLayout, LoginForm } from '@/features/auth'

export default function LoginRoute() {
  const navigate = useNavigate()
  const { t } = useTranslation()

  return (
    <AuthLayout mode="login" title={t('login.title')} hint={t('login.hint')}>
      <LoginForm onSuccess={() => navigate(paths.app.documents.getHref())} />
    </AuthLayout>
  )
}
