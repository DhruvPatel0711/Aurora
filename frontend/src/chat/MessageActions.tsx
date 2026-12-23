import { Check, Copy, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, Volume2, VolumeX, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useVoice } from '../lab/voice'
import { IconButton } from '../ui/IconButton'
import { rateAnswer, REASONS, type Feedback } from './socket'
import { spokenText } from './spoken'

const NONE: Feedback = { vote: null, reasons: [] }

/** Small actions under an answer: copy it, hear it, rate it, or ask for it as an interactive visual. */
export function MessageActions({ id, feedback, text, canShow, onShow, onAsk, busy }: { id: string; feedback?: Feedback | null; text: string; canShow: boolean; onShow: () => void; onAsk: (text: string) => void; busy: boolean }) {
  const [copied, setCopied] = useState(false)
  const voice = useVoice()
  const speaking = voice.speaking
  const [rating, setRating] = useState(feedback ?? NONE)
  const [why, setWhy] = useState<Feedback['reasons'] | null>(null) // open while asking what went wrong
  const [said, setSaid] = useState('')
  const row = useRef<HTMLDivElement>(null)

  const rate = (next: Feedback, thanks: string) => {
    const before = rating
    setRating(next)
    setSaid(thanks)
    rateAnswer(id, next).catch(() => { setRating(before); setSaid('That could not be saved. Try again.') })
  }
  const vote = (v: 'up' | 'down') => {
    const on = rating.vote !== v
    rate(on ? { vote: v, reasons: [] } : NONE, on && v === 'up' ? 'Thanks for the feedback' : '')
    setWhy(on && v === 'down' ? [] : null)
  }
  const close = () => { setWhy(null); row.current?.querySelector<HTMLElement>('[aria-label="Bad answer"]')?.focus() }
  const wrong = REASONS.filter((r) => r.id !== 'other' && rating.reasons.includes(r.id)).map((r) => r.label.toLowerCase()).join(', ')

  const copy = () => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }
  const speak = () => {
    if (speaking) return voice.cancel()
    voice.speak({ text: spokenText(text), rate: 1 })
  }

  return (
    <>
    <div ref={row} className="actions-row" role="group" aria-label="Answer actions">
      <IconButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy the answer'} onClick={copy} />
      {voice.supported && <IconButton icon={speaking ? VolumeX : Volume2} label={speaking ? 'Stop reading' : 'Read aloud'} pressed={speaking} onClick={speak} />}
      <IconButton icon={ThumbsUp} label="Good answer" pressed={rating.vote === 'up'} onClick={() => vote('up')} />
      <IconButton icon={ThumbsDown} label="Bad answer" pressed={rating.vote === 'down'} onClick={() => vote('down')} />
      <IconButton icon={RefreshCw} label="Answer again differently" onClick={() => !busy && onAsk(`Answer that again, differently: a fresh explanation with a new example.${wrong && ` What was wrong with it: ${wrong}.`}`)} />
      <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk('Explain that more simply, as if I were new to it.')}>Simpler</button>
      <button type="button" className="chip-btn" disabled={busy} onClick={() => onAsk('Go deeper on that: the details and the why behind it.')}>Go deeper</button>
      {canShow && (
        <button type="button" className="chip-btn" disabled={busy} onClick={onShow}>
          <Sparkles size={14} aria-hidden="true" /> Show as a visual
        </button>
      )}
      <span className="rate-said muted" role="status">{said}</span>
    </div>
    {why && (
      <div className="rate-why" role="group" aria-label="What went wrong?" onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
        <div className="rate-head"><strong>What went wrong?</strong><IconButton icon={X} label="Close" onClick={close} /></div>
        <div className="card-actions">
          {REASONS.map((r) => (
            <button key={r.id} type="button" className="chip-btn" aria-pressed={why.includes(r.id)} onClick={() => setWhy(why.includes(r.id) ? why.filter((x) => x !== r.id) : [...why, r.id])}>{r.label}</button>
          ))}
        </div>
        <button type="button" className="btn primary" disabled={!why.length} onClick={() => { rate({ vote: 'down', reasons: why }, 'Thanks. The next answers will use this.'); close() }}>Send</button>
      </div>
    )}
    </>
  )
}
