import { Check, Copy, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, Volume2, VolumeX, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { sentenceAt, useVoice } from '../lab/voice'
import { AnswerPlayer } from '../ui/AnswerPlayer'
import { Chips } from '../ui/Chips'
import { IconButton } from '../ui/IconButton'
import { rateAnswer, REASONS, type Feedback } from './socket'
import { spokenText } from './spoken'
import { Button } from '../ui/Button'

const NONE: Feedback = { vote: null, reasons: [] }

/** Small actions under an answer: copy it, hear it, rate it, or ask for it as an interactive visual. */
export function MessageActions({ id, feedback, text, canShow, onShow, onAsk, busy }: { id: string; feedback?: Feedback | null; text: string; canShow: boolean; onShow: () => void; onAsk: (text: string) => void; busy: boolean }) {
  const [copied, setCopied] = useState(false)
  const voice = useVoice()
  const speaking = voice.speaking
  const words = speaking ? sentenceAt(spokenText(text), voice.at) : ''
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
    <div ref={row} className="actions-row" role="group" aria-label="Answer actions" data-keep={speaking || !!why || undefined}>
      <div className="au-actions">
      <button type="button" className="au-icon" aria-label={copied ? 'Copied' : 'Copy the answer'} title="Copy the answer" onClick={copy}><span className="au-swap" data-on={copied || undefined}><Copy size={16} aria-hidden="true" /><Check size={16} aria-hidden="true" /></span></button>
      {voice.supported && <IconButton icon={speaking ? VolumeX : Volume2} label={speaking ? 'Stop reading' : 'Read aloud'} pressed={speaking} onClick={speak} />}
      <IconButton icon={ThumbsUp} label="Good answer" pressed={rating.vote === 'up'} onClick={() => vote('up')} />
      <IconButton icon={ThumbsDown} label="Bad answer" pressed={rating.vote === 'down'} onClick={() => vote('down')} />
      <IconButton icon={RefreshCw} label="Answer again differently" onClick={() => !busy && onAsk(`Answer that again, differently: a fresh explanation with a new example.${wrong && ` What was wrong with it: ${wrong}.`}`)} />
      <span className="au-thanks" role="status" data-on={said ? '' : undefined}>{said}</span>
      </div>
      <Chips label="Ask next" disabled={busy} chips={[
        { label: 'Simpler', onPick: () => onAsk('Explain that more simply, as if I were new to it.') },
        { label: 'Go deeper', onPick: () => onAsk('Go deeper on that: the details and the why behind it.') },
        ...(canShow ? [{ label: 'Show as a visual', icon: Sparkles, onPick: onShow }] : []),
      ]} />
    </div>
    {words && <AnswerPlayer title="Being read aloud" sentences={[words]} now={0} />}
    {why && (
      <div className="au-why-box" role="group" aria-label="What went wrong?" onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
        <div className="au-why-head"><strong>What went wrong?</strong><IconButton icon={X} label="Close" onClick={close} /></div>
        <Chips label="Reasons" chips={REASONS.map((r) => ({ label: r.label, pressed: why.includes(r.id), onPick: () => setWhy(why.includes(r.id) ? why.filter((x) => x !== r.id) : [...why, r.id]) }))} />
        <div className="au-end"><Button variant="primary" size="sm" disabled={!why.length} onClick={() => { rate({ vote: 'down', reasons: why }, 'Thanks. The next answers will use this.'); close() }}>Send</Button></div>
      </div>
    )}
    </>
  )
}
