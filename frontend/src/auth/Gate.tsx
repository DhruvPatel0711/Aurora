import { useEffect, type ReactNode } from 'react'
import { HomePreview } from '../chat/HomePreview'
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
      <div className="login-side">
        <div className="login-brand"><span className="logo" aria-hidden="true"><AuroraMark /></span>Aurora</div>
        <LoginForm first={first} onSubmit={signIn} />
      </div>
      <section className="login-show" aria-label="What Aurora does">
        <h2>Ask, then change the numbers.</h2>
        <p>Aurora answers with drawings that work. This one does too.</p>
        <HomePreview />
      </section>
    </main>
  )
}
