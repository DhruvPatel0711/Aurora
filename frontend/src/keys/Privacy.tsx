import { ChevronDown, TriangleAlert } from 'lucide-react'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { PRIVACY, RULES } from './privacyText'

/** Everything that leaves this computer, in parts that open, and one "I agree". `onAnswer` gets true or false for an answer. */
export function Privacy({ open, agreed, busy, companies, error, onAnswer, onClose }: { open: boolean; agreed: boolean; busy?: boolean; companies: { name: string; rules: string }[]; error?: string | null; onAnswer: (agree: boolean) => void; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} label="Your privacy" className="au-modal keys-privacy">
      <header className="au-dialog-head"><div><h2 tabIndex={-1} data-autofocus>Your privacy</h2><p className="hint">{agreed ? 'You agreed to this.' : 'Read this once. You find it again under AI and keys.'}</p></div></header>
      <div className="au-dialog-body" tabIndex={0} role="region" aria-label="Your privacy, content">
        <div className="keys-folds">
          {PRIVACY.map((p, i) => (
            <details key={p.title} open={i === 0}>
              <summary><span><strong>{p.title}</strong><small>{p.short}</small></span><ChevronDown size={16} aria-hidden="true" /></summary>
              <ul>{p.lines.map((l) => <li key={l.what} data-strong={l.strong || undefined}>{l.strong && <TriangleAlert size={16} aria-hidden="true" />}<span><strong>{l.what}</strong><small>{l.more}</small></span></li>)}</ul>
            </details>
          ))}
        </div>
        <section>
          <h3>Their rules</h3>
          <p className="hint">{RULES}</p>
          <p className="keys-rules">{companies.map((c) => <a key={c.name} href={c.rules} target="_blank" rel="noreferrer">{c.name}</a>)}</p>
          <p className="hint">For a company you add by its address, read its rules before you agree.</p>
        </section>
      </div>
      <footer className="au-dialog-foot">
        {error && <p className="keys-wrong" role="alert">{error}</p>}
        {agreed && <Button disabled={busy} onClick={() => onAnswer(false)}>Take it back</Button>}
        <Button onClick={onClose}>{agreed ? 'Close' : 'Not now'}</Button>
        {!agreed && <Button variant="primary" loading={busy} onClick={() => onAnswer(true)}>I agree</Button>}
      </footer>
    </Dialog>
  )
}
