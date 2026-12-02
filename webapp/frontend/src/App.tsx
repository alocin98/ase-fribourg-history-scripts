import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { AuthProvider, useAuth } from './auth/AuthProvider'
import DocumentOverviewPage from './pages/Dashboard/DocumentOverviewPage'
import DocumentsPage from './pages/Dashboard/DocumentsPage'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import WelcomePage from './pages/WelcomePage'
import { AuthMotionLayout } from './pages/auth/useAuthTransition'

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
    <SessionGate redirectTo={user ? undefined : '/login'}>
      <Outlet />
    </SessionGate>
  )
}

// Only signed-out visitors can access login and registration.
function GuestOnly() {
  const { user } = useAuth()
  return (
    <SessionGate redirectTo={user ? '/app/documents' : undefined}>
      <Outlet />
    </SessionGate>
  )
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route element={<GuestOnly />}>
            <Route element={<AuthMotionLayout />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>
          </Route>
          <Route element={<RequireAuth />}>
            <Route path="/app" element={<Navigate to="/app/documents" replace />} />
            <Route path="/app/documents" element={<DocumentsPage />} />
            <Route path="/app/documents/:documentId/overview" element={<DocumentOverviewPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
