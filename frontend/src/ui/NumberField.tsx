import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react'
import { Rolling } from './Rolling'

const clamp = (n: number, min = -Infinity, max = Infinity) => Math.min(max, Math.max(min, n))

type BoxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'min' | 'max' | 'value'> & { label: string; min?: number; max?: number; value: string; onNudge: (n: number) => void }
/** The box: less, the number, more. What is typed belongs to the caller; `onNudge` gets the number after a press on less or more. */
export function NumberBox({ label, onNudge, min, max, step, value, disabled, ...rest }: BoxProps) {
  const now = Number(value)
  const by = Number(step) || 1
  const nudge = (d: number) => onNudge(clamp(Number((now + d).toFixed(6)), min, max))
  return (
    <span className="au-number">
      <button type="button" aria-label={`Less: ${label}`} disabled={disabled || (min !== undefined && now <= min)} onClick={() => nudge(-by)}><Minus size={16} aria-hidden="true" /></button>
      <input type="number" min={min} max={max} step={step} value={value} disabled={disabled} {...rest} />
      <button type="button" aria-label={`More: ${label}`} disabled={disabled || (max !== undefined && now >= max)} onClick={() => nudge(by)}><Plus size={16} aria-hidden="true" /></button>
    </span>
  )
}

/**
 * A typed number that is not fought while being typed: the half-written number stays as typed and
 * only reaches the caller once it is within range (typing 10000 passes through 1, 10, 100,
 * which a minimum of 500 would otherwise snap up at every key). Leaving the field, or Enter,
 * commits what is there, and the caller clamps it.
 */
export function NumberField({ value, min, max, onCommit, ...rest }: { id?: string; label: string; min?: number; max?: number; step?: number; value: unknown; disabled?: boolean; onCommit: (raw: string) => void; 'aria-describedby'?: string }) {
  const [draft, setDraft] = useState<string | null>(null) // null: show the stored value
  return (
    <NumberBox
      {...rest}
      min={min}
      max={max}
      value={draft ?? (typeof value === 'number' ? String(value) : '')}
      onNudge={(n) => { setDraft(null); onCommit(String(n)) }}
      onChange={(e) => {
        const typed = e.target.value
        setDraft(typed)
        if (typed !== '' && Number.isFinite(Number(typed)) && Number(typed) === clamp(Number(typed), min, max)) onCommit(typed)
      }}
      onBlur={() => {
        if (draft !== null && draft !== '') onCommit(draft)
        setDraft(null)
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    />
  )
}

/** For a small whole number: hold a button to repeat; it shakes at the limit. Digits and arrow keys work on the number. */
export function QuantityStepper({ id, label, min, max, value, disabled, onChange }: { id?: string; label: string; min: number; max: number; value: number; disabled?: boolean; onChange: (n: number) => void }) {
  const box = useRef<HTMLSpanElement>(null)
  const now = useRef(value)
  const typed = useRef('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => { now.current = value }, [value])
  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  useEffect(() => { if (disabled) stop() }, [disabled])
  const step = (by: number) => {
    const next = now.current + by
    if (next >= min && next <= max) { now.current = next; onChange(next); return true }
    stop()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) box.current?.animate({ transform: ['none', 'translateX(-5px)', 'translateX(4px)', 'translateX(-2px)', 'none'] }, { duration: 260, easing: 'ease-out' })
    return false
  }
  const hold = (by: number, wait: number) => { timer.current = setTimeout(() => { if (step(by)) hold(by, 80) }, wait) }
  const onKeyDown = (e: KeyboardEvent) => {
    if (disabled || e.ctrlKey || e.metaKey || e.altKey) return
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]
    if (!by && !/^\d$/.test(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    if (by) { typed.current = ''; step(by); return }
    // 1 then 2 is 12, when 12 fits; else the new digit starts over
    typed.current = Number(typed.current + e.key) <= max ? typed.current + e.key : e.key
    const n = Number(typed.current)
    if (n >= min && n <= max) { now.current = n; onChange(n) }
  }
  // aria-disabled at the limit, not disabled: a press there must still reach us to shake
  const button = (by: number, word: string, off: boolean) => (
    <button type="button" aria-label={`${word}: ${label}`} disabled={disabled} aria-disabled={off || undefined} onPointerDown={(e) => { if (e.button === 0) { stop(); if (step(by)) hold(by, 400) } }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onBlur={stop} onClick={(e) => { if (e.detail === 0) step(by) }}>
      {by < 0 ? <Minus size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
    </button>
  )
  return (
    <span ref={box} className="au-stepper">
      {button(-1, 'Less', value <= min)}
      <output id={id} role="spinbutton" tabIndex={disabled ? -1 : 0} aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} aria-disabled={disabled || undefined} onKeyDown={onKeyDown} onBlur={() => { typed.current = '' }}><Rolling text={String(value)} /></output>
      {button(1, 'More', value >= max)}
    </span>
  )
}
