import { Eye, EyeOff } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '../ui/Button'
import { ErrorNote } from '../ui/ErrorNote'
import { IconButton } from '../ui/IconButton'
import type { SignIn } from './auth'

/** Log in, or make an account. `first`: nobody has one yet, and the new one gets what is already on this computer. */
export function LoginForm({ first = false, onSubmit }: { first?: boolean; onSubmit: SignIn }) {
  const [mode, setMode] = useState<'login' | 'signup'>(first ? 'signup' : 'login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  const joining = mode === 'signup'
  const submit = async () => {
    setBusy(true)
    setError(null)
    setError(await onSubmit(mode, username, password))
    setBusy(false)
  }
  return (
    <form className="login-form" onSubmit={(e) => { e.preventDefault(); if (!busy) void submit() }}>
      <header>
        <h1>{joining ? 'Create your account' : 'Log in'}</h1>
        <p className="hint">{first ? 'This is the first account. It gets the chats, boards and files already on this computer.' : joining ? 'You get your own chats, boards and files. Nobody else who logs in here sees them.' : 'Your chats and boards are where you left them.'}</p>
      </header>
      {error && <ErrorNote message={error} plain={error} />}
      <div className="au-field">
        <label htmlFor={`${id}-name`}>Username</label>
        <input id={`${id}-name`} className="au-input" required autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} value={username} onChange={(e) => setUsername(e.target.value)} />
      </div>
      <div className="au-field">
        <label htmlFor={`${id}-pass`}>Password</label>
        <div className="login-pass">
          <input id={`${id}-pass`} className="au-input" type={shown ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" required minLength={joining ? 8 : undefined} maxLength={200} autoComplete={joining ? 'new-password' : 'current-password'} aria-describedby={joining ? `${id}-help` : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
          <IconButton icon={shown ? EyeOff : Eye} label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown((s) => !s)} />
        </div>
        {joining && <p className="hint" id={`${id}-help`}>At least 8 characters. There is no reset by email, so keep it somewhere safe.</p>}
      </div>
      <Button type="submit" variant="primary" size="lg" loading={busy}>{joining ? 'Create account' : 'Log in'}</Button>
      {!first && <p className="login-switch">{joining ? 'Have an account?' : 'New here?'} <Button variant="link" onClick={() => { setMode(joining ? 'login' : 'signup'); setError(null) }}>{joining ? 'Log in instead' : 'Create an account'}</Button></p>}
    </form>
  )
}
