import { CornerDownLeft } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from './Button'

type Lines = { name: string; options: string[]; many?: boolean; picked: number[]; own: string; ownLabel: string; onChange: (picked: number[], own: string) => void }
/** Numbered rows: press the number, or the arrow keys; the last row takes your own words. */
export function NumberedLines({ name, options, many, picked, own, ownLabel, onChange }: Lines) {
  const last = options.length
  const field = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const toggle = (i: number) => {
    onChange(many ? (picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i]) : [i], own)
    if (i === last && !picked.includes(i)) setTimeout(() => field.current?.focus())
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const i = Number(e.key) - 1
    if (e.target === field.current || e.ctrlKey || e.metaKey || e.altKey || !(i >= 0 && i <= last)) return
    e.preventDefault()
    toggle(i)
    if (i < last) box.current?.querySelectorAll<HTMLInputElement>('.au-line > input')[i].focus()
  }
  return (
    <div ref={box} className="au-lines" onKeyDown={onKeyDown}>
      {[...options, ownLabel].map((o, i) => <label key={i} className="au-line"><input type={many ? 'checkbox' : 'radio'} name={name} checked={picked.includes(i)} onChange={() => toggle(i)} /><kbd>{i + 1}</kbd><span>{o}</span></label>)}
      {picked.includes(last) && <input ref={field} className="au-input" aria-label={ownLabel} placeholder="Write it here" maxLength={2000} value={own} onChange={(e) => onChange(picked, e.target.value)} />}
    </div>
  )
}
/** Something is picked, and the row for your own words is not empty. */
export const ready = (picked: number[], own: string, last: number) => picked.length > 0 && (!picked.includes(last) || !!own.trim())

/** One question with numbered answers. `onAsk` gets the words, and the row they came from (null: the learner's own). */
export function FollowUps({ ask, options, busy, onAsk, onSkip }: { ask: string; options: string[]; busy?: boolean; onAsk: (text: string, row: number | null) => void; onSkip: () => void }) {
  const name = useId()
  const [picked, setPicked] = useState<number[]>([0])
  const [own, setOwn] = useState('')
  const ok = !busy && ready(picked, own, options.length)
  return (
    <form className="au-follow" onSubmit={(e) => {
      e.preventDefault()
      if (!ok) return
      const row = picked[0]
      if (row < options.length) onAsk(options[row], row)
      else onAsk(own.trim(), null)
    }}>
      <fieldset><legend>{ask}</legend><NumberedLines {...{ name, options, picked, own }} ownLabel="Ask something else" onChange={(p, o) => { setPicked(p); setOwn(o) }} /></fieldset>
      <div className="au-end"><Button variant="ghost" size="sm" onClick={onSkip}>Skip</Button><Button type="submit" variant="primary" size="sm" disabled={!ok}>Ask<CornerDownLeft size={14} aria-hidden="true" /></Button></div>
    </form>
  )
}
