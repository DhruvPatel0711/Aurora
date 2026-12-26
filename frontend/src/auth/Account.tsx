import { Download, LogOut, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Dialog'
import { ErrorNote } from '../ui/ErrorNote'

type Act = (...args: string[]) => Promise<string | null>
type Props = { username: string; onLogOut: Act; onChangePassword: Act; onDelete: Act }

/** The account part of Personalization: log out, a new password, delete everything. */
export function Account({ username, onLogOut, onChangePassword, onDelete }: Props) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [asking, setAsking] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'out' | 'change' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const run = async (what: NonNullable<typeof busy>, act: Promise<string | null>) => {
    setBusy(what)
    setError(null)
    setChanged(false)
    const failed = await act
    setBusy(null)
    setError(failed)
    return !failed
  }
  const change = async () => { if (await run('change', onChangePassword(current, next))) { setCurrent(''); setNext(''); setChanged(true) } }
  const close = () => { setAsking(false); setPassword(''); setError(null) }
  const problem = error && <ErrorNote message={error} plain={error} />
  return (
    <>
      {!asking && problem}
      <div className="setting">
        <div className="setting-label"><span>Logged in as {username}</span><p className="hint">Other people who log in cannot see your chats, boards or files in the app.</p></div>
        <div className="setting-control"><Button icon={LogOut} loading={busy === 'out'} onClick={() => void run('out', onLogOut())}>Log out</Button></div>
      </div>
      <div className="setting">
        <div className="setting-label"><span>Change password</span><p className="hint">This logs you out on your other devices.</p></div>
        <form className="setting-control" onSubmit={(e) => { e.preventDefault(); void change() }}>
          <input type="text" autoComplete="username" value={username} readOnly hidden />
          <input className="au-input" type="password" aria-label="Current password" placeholder="Current password" autoComplete="current-password" required maxLength={200} value={current} onChange={(e) => setCurrent(e.target.value)} />
          <input className="au-input" type="password" aria-label="New password, at least 8 characters" placeholder="New password, at least 8 characters" autoComplete="new-password" required minLength={8} maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} />
          <Button type="submit" loading={busy === 'change'}>Change password</Button>
          {changed && <span className="ok-note" role="status">Password changed.</span>}
        </form>
      </div>
      <div className="setting">
        <div className="setting-label"><span>Download my data</span><p className="hint">One zip with your chats, boards, profile and files. It is not locked, so keep it somewhere private.</p></div>
        <div className="setting-control"><a className="au-btn outline md" href="/api/auth/export" download><Download size={16} aria-hidden="true" />Download my data</a></div>
      </div>
      <div className="setting">
        <div className="setting-label"><span>Delete account</span><p className="hint">Deletes your chats, boards, files and everything the tutor knows about you.</p></div>
        <div className="setting-control"><Button variant="danger-outline" icon={Trash2} onClick={() => { setError(null); setAsking(true) }}>Delete my account</Button></div>
      </div>
      <Modal open={asking} onClose={close} title="Delete your account?" actions={<><Button onClick={close}>Keep it</Button><Button type="submit" form="delete-account" variant="danger" loading={busy === 'delete'}>Delete everything</Button></>}>
        <form id="delete-account" className="au-field" onSubmit={(e) => { e.preventDefault(); void run('delete', onDelete(password)) }}>
          {problem}
          <p>This cannot be undone here. Backups on this computer keep a copy until newer ones replace them.</p>
          <label htmlFor="delete-password">Your password</label>
          <input id="delete-password" className="au-input" type="password" autoComplete="current-password" required maxLength={200} data-autofocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </form>
      </Modal>
    </>
  )
}
