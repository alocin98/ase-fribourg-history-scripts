import { useEffect, useMemo, useState, type ReactNode } from 'react'

import { ApiError } from '@/lib/api-client'
import {
  getCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
} from '@/lib/auth-api'
import { AuthContext, type AuthContextValue } from '@/lib/auth-context'
import type { User } from '@/types/api'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    getCurrentUser()
      .then((next) => {
        if (active) setUser(next)
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      login: async (email, password) => {
        setUser(await loginRequest(email, password))
      },
      register: async (name, email, password, passwordConfirmation) => {
        setUser(await registerRequest(name, email, password, passwordConfirmation))
      },
      logout: async () => {
        try {
          await logoutRequest()
        } catch (error) {
          if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 204))
            throw error
        }
        setUser(null)
      },
      applyUser: (next) => setUser(next),
      forgetUser: () => setUser(null),
    }),
    [user, ready],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
