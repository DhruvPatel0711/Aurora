import { RotateCcw, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from './Button'
import { IconButton } from './IconButton'

/** A plain sentence for what went wrong; the raw message stays folded underneath. */
export function friendly(message: string): string {
  const m = message.toLowerCase()
  if (/429|rate limit|quota|resource_exhausted|tokens per (day|minute)/.test(m)) {
    const wait = /try again in (\d+)m/.exec(m)?.[1]
    return wait ? `The free models are out of quota for now. Try again in about ${wait} minutes.` : 'The free models are busy right now. Try again in a minute.'
  }
  if (/413|too large/.test(m)) return 'That request was too large for the free model. Try a shorter question.'
  if (/\b50[0234]\b|failed to fetch|did not reach/.test(m)) return "The app's server is not answering. Check that it is running, then try again."
  if (/connection|not connected|socket|network/.test(m)) return 'The connection to the tutor dropped. Check that the app is running, then try again.'
  if (/timeout|timed out/.test(m)) return 'The tutor took too long to answer. Try again.'
  if (/picture|image/.test(m)) return message
  return 'Something went wrong while answering. Try again.'
}

/** What went wrong, what to do, and Retry. The first sentence is the heading. `onRetry` may return a promise: the button waits for it. */
export function ErrorNote({ message, onRetry, onDismiss, plain: given }: { message: string; onRetry?: () => unknown; onDismiss?: () => void; plain?: string }) {
  const [busy, setBusy] = useState(false)
  const plain = given ?? friendly(message)
  const [title, ...rest] = plain.split(/(?<=[.!?])\s+/)
  const retry = () => { setBusy(true); void Promise.resolve(onRetry?.()).finally(() => setBusy(false)) }
  return (
    <div className="au-card au-error" role="alert">
      <TriangleAlert size={18} aria-hidden="true" />
      <div>
        <strong>{title}</strong>{' '}{rest.length > 0 && <p>{rest.join(' ')}</p>}
        {plain !== message && <details><summary>Details</summary><code>{message}</code></details>}
        {onRetry && <Button variant="soft" size="sm" icon={RotateCcw} loading={busy} onClick={retry}>Retry</Button>}
      </div>
      {onDismiss && <IconButton label="Dismiss" icon={X} onClick={onDismiss} />}
    </div>
  )
}
