import { useEffect, type ReactNode } from 'react'
import { AuroraMark } from '../shell/Nav'
import { usePalette, useTheme } from '../ui/theme'
import { checkLogin, signIn, useAuth } from './auth'
import { LoginForm } from './LoginForm'

/** The app, once someone is logged in; the login page until then. */
export function Gate({ children }: { children: ReactNode }) {
  const { state, first } = useAuth()
  useTheme()
  usePalette()
  useEffect(() => { void checkLogin() }, [])
  if (state === 'checking') return null
  if (state === 'in') return children
  return (
    <main className="login">
      <div className="login-brand"><span className="logo" aria-hidden="true"><AuroraMark /></span>Aurora</div>
      <LoginForm first={first} onSubmit={signIn} />
    </main>
  )
}
