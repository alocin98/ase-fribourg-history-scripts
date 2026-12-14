import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { paths } from '@/config/paths'
import { AuthMotionLayout } from '@/features/auth'
import { useAuth } from '@/lib/auth-context'
import DocumentOverviewRoute from './routes/app/document-overview'
import DocumentsRoute from './routes/app/documents'
import LoginRoute from './routes/auth/login'
import RegisterRoute from './routes/auth/register'
import LandingRoute from './routes/landing'

// Wait for the session check before rendering or redirecting.
function SessionGate({ children, redirectTo }: { children: ReactNode; redirectTo?: string }) {
  const { ready } = useAuth()
  const { t } = useTranslation()
  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center bg-[#f4ede0] font-sans text-[#6b5a45]">
        {t('common.loading')}
      </div>
    )
  }
  if (redirectTo) return <Navigate to={redirectTo} replace />
  return children
}

// /app requires a session. Redirect signed-out visitors to login.
function RequireAuth() {
  const { user } = useAuth()
  return (
    <SessionGate redirectTo={user ? undefined : paths.auth.login.getHref()}>
      <Outlet />
    </SessionGate>
  )
}

// Only signed-out visitors can access login and registration.
function GuestOnly() {
  const { user } = useAuth()
  return (
    <SessionGate redirectTo={user ? paths.app.documents.getHref() : undefined}>
      <Outlet />
    </SessionGate>
  )
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={paths.home.path} element={<LandingRoute />} />
        <Route element={<GuestOnly />}>
          <Route element={<AuthMotionLayout />}>
            <Route path={paths.auth.login.path} element={<LoginRoute />} />
            <Route path={paths.auth.register.path} element={<RegisterRoute />} />
          </Route>
        </Route>
        <Route element={<RequireAuth />}>
          <Route
            path={paths.app.root.path}
            element={<Navigate to={paths.app.documents.getHref()} replace />}
          />
          <Route path={paths.app.documents.path} element={<DocumentsRoute />} />
          <Route path={paths.app.documentOverview.path} element={<DocumentOverviewRoute />} />
        </Route>
        <Route path="*" element={<Navigate to={paths.home.getHref()} replace />} />
      </Routes>
    </BrowserRouter>
  )
}
