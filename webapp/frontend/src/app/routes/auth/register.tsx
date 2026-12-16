import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { paths } from '@/config/paths'
import { AuthLayout, RegisterForm } from '@/features/auth'

export default function RegisterRoute() {
  const navigate = useNavigate()
  const { t } = useTranslation()

  return (
    <AuthLayout mode="register" title={t('register.title')} hint={t('register.hint')}>
      <RegisterForm onSuccess={() => navigate(paths.app.documents.getHref())} />
    </AuthLayout>
  )
}
