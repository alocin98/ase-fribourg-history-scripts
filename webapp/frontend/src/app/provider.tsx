import type { ReactNode } from 'react'

import { AuthProvider } from '@/lib/auth-provider'

export function AppProvider({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>
}
