import { Check, ChevronDown, LoaderCircle, Minus, Plus, type LucideIcon } from 'lucide-react'
import { fromHex, toHex } from './colour'
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'

export const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')
const vars = (v: Record<string, string | number>) => v as CSSProperties

export const Spinner = ({ size = 14 }: { size?: number }) => <LoaderCircle className="au-spin" size={size} aria-hidden="true" />

/* ---------- buttons ---------- */
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'soft' | 'ghost' | 'danger' | 'danger-outline' | 'link'
  size?: 'sm' | 'md' | 'lg'
  icon?: LucideIcon
  loading?: boolean
  pill?: boolean
}
export function Button({ variant = 'outline', size = 'md', icon: Icon, loading, pill, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={cx('au-btn', variant, size, pill && 'pill', className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner /> : Icon && <Icon size={size === 'lg' ? 18 : 16} aria-hidden="true" />}
      {children}
    </button>
  )
}
export function IconButton({ label, icon: Icon, size = 16, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon; size?: number }) {
  return <button type="button" className={cx('au-icon', className)} aria-label={label} title={label} {...rest}><Icon size={size} aria-hidden="true" /></button>
}

/* ---------- segmented control and tabs: equal columns, one thumb that slides ---------- */
export type Choice<T extends string> = { id: T; label: string; icon?: LucideIcon; disabled?: boolean }

function useRoving<T extends string>(options: Choice<T>[], value: T, onChange: (id: T) => void) {
  return (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const from = options.findIndex((o) => o.id === value)
    for (let j = 1; j <= options.length; j++) {
      const next = options[(from + step * j + options.length * j) % options.length]
      if (next.disabled) continue
      onChange(next.id)
      e.currentTarget.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus()
      return
    }
  }
}
const thumb = <T extends string>(options: Choice<T>[], value: T) => vars({ '--n': options.length, '--i': Math.max(0, options.findIndex((o) => o.id === value)) })

export function Segmented<T extends string>({ label, options, value, onChange, iconOnly, wide, strong }: { label: string; options: Choice<T>[]; value: T; onChange: (id: T) => void; iconOnly?: boolean; wide?: boolean; strong?: boolean }) {
  return (
    <div className={cx('au-seg', wide && 'wide', strong && 'strong')} role="radiogroup" aria-label={label} onKeyDown={useRoving(options, value, onChange)} style={thumb(options, value)}>
      <span className="au-thumb" aria-hidden="true" />
      {options.map(({ id, label: text, icon: Icon, disabled }) => (
        <button key={id} type="button" role="radio" data-id={id} aria-checked={id === value} aria-label={text} title={iconOnly ? text : undefined} tabIndex={id === value ? 0 : -1} disabled={disabled} onClick={() => onChange(id)}>
          {Icon && <Icon size={15} aria-hidden="true" />}{!iconOnly && <span>{text}</span>}
        </button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({ label, options, value, onChange, vertical, children }: { label: string; options: Choice<T>[]; value: T; onChange: (id: T) => void; vertical?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <div className={cx('au-tabs', vertical && 'vertical')}>
      <div className="au-seg" role="tablist" aria-label={label} aria-orientation={vertical ? 'vertical' : undefined} onKeyDown={useRoving(options, value, onChange)} style={thumb(options, value)}>
        <span className="au-thumb" aria-hidden="true" />
        {options.map((o) => (
          <button key={o.id} type="button" role="tab" id={`${id}-${o.id}`} data-id={o.id} aria-selected={o.id === value} aria-controls={`${id}-panel`} tabIndex={o.id === value ? 0 : -1} disabled={o.disabled} onClick={() => onChange(o.id)}><span>{o.label}</span></button>
        ))}
      </div>
      <div key={value} className="au-tabpanel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`} tabIndex={0}>{children}</div>
    </div>
  )
}

/* ---------- slider: a native range, with step marks and the value above the handle ---------- */
export function Slider({ label, min, max, step = 1, value, onChange, marks, format = String }: { label: string; min: number; max: number; step?: number; value: number; onChange: (n: number) => void; marks?: boolean; format?: (n: number) => string }) {
  const id = useId()
  const steps = Math.round((max - min) / step)
  return (
    <div className="au-slider" style={vars({ '--at': (value - min) / (max - min) })}>
      <div className="au-field-row"><label htmlFor={id}>{label}</label><output htmlFor={id}>{format(value)}</output></div>
      <div className="au-track">
        {marks && <span className="au-marks" aria-hidden="true">{Array.from({ length: steps + 1 }, (_, i) => <i key={i} data-on={i <= (value - min) / step || undefined} />)}</span>}
        <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={format(value)} onChange={(e) => onChange(Number(e.target.value))} />
        <span className="au-bubble" aria-hidden="true">{format(value)}</span>
      </div>
    </div>
  )
}

/** Bottom to top, with a larger handle. */
export function VerticalSlider({ label, min, max, step = 1, value, onChange, format = String }: { label: string; min: number; max: number; step?: number; value: number; onChange: (n: number) => void; format?: (n: number) => string }) {
  const id = useId()
  return (
    <div className="au-vslider" style={vars({ '--at': (value - min) / (max - min) })}>
      <output htmlFor={id}>{format(value)}</output>
      <input id={id} type="range" aria-orientation="vertical" min={min} max={max} step={step} value={value} aria-valuetext={format(value)} onChange={(e) => onChange(Number(e.target.value))} />
      <label htmlFor={id}>{label}</label>
    </div>
  )
}

/* ---------- number field: what is typed stays as typed, and is held to the limits on leaving ---------- */
export function NumberField({ label, min = -Infinity, max = Infinity, step = 1, value, onChange, hint }: { label: string; min?: number; max?: number; step?: number; value: number; onChange: (n: number) => void; hint?: string }) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  const nudge = (by: number) => { setDraft(null); onChange(clamp(Number((value + by).toFixed(6)))) }
  const commit = () => {
    const n = Number(draft)
    if (draft !== null && draft.trim() !== '' && Number.isFinite(n)) onChange(clamp(n))
    setDraft(null)
  }
  return (
    <div className="au-field">
      <label htmlFor={id}>{label}</label>
      <div className="au-number">
        <button type="button" aria-label={`Less: ${label}`} disabled={value <= min} onClick={() => nudge(-step)}><Minus size={16} aria-hidden="true" /></button>
        <input
          id={id} inputMode="decimal" autoComplete="off" role="spinbutton" aria-valuenow={value} aria-valuemin={Number.isFinite(min) ? min : undefined} aria-valuemax={Number.isFinite(max) ? max : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined} value={draft ?? String(value)} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? step : -step) }
          }}
        />
        <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => nudge(step)}><Plus size={16} aria-hidden="true" /></button>
      </div>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  )
}

/* ---------- digits that roll to their next value ---------- */
export function Rolling({ text }: { text: string }) {
  return (
    <span className="au-rolling"><span className="au-sr">{text}</span>
      <span aria-hidden="true">{[...text].map((c, i) => (/[0-9]/.test(c) ? <span key={text.length - i} className="au-digit" style={vars({ '--d': c })}><span>{[...'0123456789'].map((d) => <i key={d}>{d}</i>)}</span></span> : <span key={text.length - i}>{c}</span>))}</span>
    </span>
  )
}

/* ---------- quantity stepper: hold to repeat, shakes at the limit ---------- */
export function QuantityStepper({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const now = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => { now.current = value }, [value])
  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  const step = (by: number) => {
    const next = now.current + by
    if (next >= min && next <= max) { now.current = next; onChange(next); return true }
    stop()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) box.current?.animate({ transform: ['none', 'translateX(-5px)', 'translateX(4px)', 'translateX(-2px)', 'none'] }, { duration: 260, easing: 'ease-out' })
    return false
  }
  const hold = (by: number, wait: number) => { timer.current = setTimeout(() => { if (step(by)) hold(by, 80) }, wait) }
  // aria-disabled, not disabled: a press at the limit must still reach us to shake
  const button = (by: number, word: string, off: boolean) => (
    <button type="button" aria-label={`${word}: ${label}`} aria-disabled={off || undefined} onPointerDown={(e) => { if (e.button === 0) { stop(); if (step(by)) hold(by, 400) } }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onBlur={stop} onClick={(e) => { if (e.detail === 0) step(by) }}>
      {by < 0 ? <Minus size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
    </button>
  )
  return (
    <div ref={box} className="au-stepper" role="group" aria-label={label}>
      {button(-1, 'Less', value <= min)}<output><Rolling text={String(value)} /></output>{button(1, 'More', value >= max)}
    </div>
  )
}

/* ---------- lists that open: one highlight that glides under the pointer and jumps for the keyboard ---------- */
export function useList(open: boolean, count: number, pick: (i: number) => void) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ i: 0, keys: true })
  const active = Math.min(at.i, count - 1)
  useLayoutEffect(() => {
    const box = ref.current
    if (!open || !box) return
    const row = box.querySelectorAll<HTMLElement>('[data-row]')[active]
    box.toggleAttribute('data-keys', at.keys)
    box.style.setProperty('--glide-y', `${row?.offsetTop ?? 0}px`)
    box.style.setProperty('--glide-h', `${row?.offsetHeight ?? 0}px`)
    if (row && at.keys) {
      if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop - 28
      else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight + 4
    }
  })
  return {
    ref,
    active,
    go: (i: number) => setAt({ i, keys: true }),
    hover: (i: number) => { if (i !== active) setAt({ i, keys: false }) },
    /** Arrow keys, Home, End and Enter. True when the key was used. */
    onKey: (e: KeyboardEvent) => {
      if (!count) return false
      const to = { ArrowDown: (active + 1) % count, ArrowUp: (active - 1 + count) % count, Home: 0, End: count - 1 }[e.key]
      if (to === undefined && e.key !== 'Enter') return false
      e.preventDefault()
      if (to === undefined) pick(active)
      else setAt({ i: to, keys: true })
      return true
    },
  }
}
/** When `at` moves on, the control that had focus is gone or disabled: this puts focus on the first control of the next one. */
export function useFocusNext(at: number) {
  const box = useRef<HTMLElement>(null)
  const last = useRef(at)
  useEffect(() => {
    if (last.current === at) return
    last.current = at
    box.current?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true })
  }, [at])
  return (el: HTMLElement | null) => { box.current = el }
}
/** Closes a popup when focus or a press lands outside of `ref`. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', down)
    return () => removeEventListener('pointerdown', down)
  })
  return { ref, onBlur: (e: FocusEvent) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close() } }
}

export type Option = { id: string; label: string; group?: string; disabled?: boolean }
export function Select({ label, options, value, onChange, tickFirst }: { label: string; options: Option[]; value: string; onChange: (id: string) => void; tickFirst?: boolean }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const rows = options.filter((o) => !o.disabled)
  const pick = (i: number) => { onChange(rows[i].id); setOpen(false) }
  const list = useList(open, rows.length, pick)
  const box = useDismiss(open, () => setOpen(false))
  const show = () => { list.go(Math.max(0, rows.findIndex((o) => o.id === value))); setOpen(true) }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show() } return }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
    else if (e.key === ' ') { e.preventDefault(); pick(list.active) }
    else if (!list.onKey(e) && e.key.length === 1) {
      const from = [...rows.keys()].map((i) => (list.active + 1 + i) % rows.length)
      const hit = from.find((i) => rows[i].label.toLowerCase().startsWith(e.key.toLowerCase()))
      if (hit !== undefined) list.go(hit)
    }
  }
  return (
    <div className="au-field au-anchor" {...box}>
      <span id={`${id}-l`} className="au-label">{label}</span>
      <button type="button" className="au-select" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} aria-labelledby={`${id}-l ${id}-v`} aria-activedescendant={open ? `${id}-${rows[list.active]?.id}` : undefined} onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown}>
        <span id={`${id}-v`}>{options.find((o) => o.id === value)?.label ?? 'Choose'}</span><ChevronDown size={16} aria-hidden="true" />
      </button>
      <div ref={list.ref} className={cx('au-pop au-list full', tickFirst && 'tick-first')} id={`${id}-list`} role="listbox" aria-labelledby={`${id}-l`} data-open={open || undefined}>
        {options.map((o, k) => {
          const i = rows.indexOf(o)
          return (
            <Fragment key={o.id}>
              {o.group && o.group !== options[k - 1]?.group && <div className="au-list-head" role="presentation">{o.group}</div>}
              <div id={`${id}-${o.id}`} role="option" className="au-row" data-row={o.disabled ? undefined : ''} aria-selected={o.id === value} aria-disabled={o.disabled || undefined} onPointerMove={() => i >= 0 && list.hover(i)} onClick={() => i >= 0 && pick(i)}>
                <span className="au-row-text">{o.label}</span>{o.id === value && <Check size={15} aria-hidden="true" />}
              </div>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- switch, checkbox, swatches: native inputs, drawn ---------- */
export function Switch({ label, hint, checked, onChange, disabled, accent }: { label: string; hint?: string; checked: boolean; onChange?: (on: boolean) => void; disabled?: boolean; accent?: boolean }) {
  return (
    <label className={cx('au-switch', accent && 'accent')}>
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
    </label>
  )
}
export function Checkbox({ label, hint, checked, mixed = false, onChange, disabled, strike }: { label: string; hint?: string; checked: boolean; mixed?: boolean; onChange: (on: boolean) => void; disabled?: boolean; strike?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current!.indeterminate = mixed }, [mixed])
  return (
    <label className={cx('au-check', strike && 'strike')}>
      <span className="au-box">
        <input ref={ref} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <svg viewBox="0 0 16 16" aria-hidden="true"><path className="tick" d="M4 8.4 6.8 11 12 5.4" pathLength={1} /><path className="dash" d="M4.5 8h7" pathLength={1} /></svg>
      </span>
      <span><span className="au-check-text">{label}</span>{hint && <small>{hint}</small>}</span>
    </label>
  )
}
export function Swatches({ label, options, value, onChange }: { label: string; options: { id: string; label: string; colours: string[] }[]; value: string; onChange: (id: string) => void }) {
  const name = useId()
  return (
    <div className="au-swatches" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.id} title={o.label} style={vars({ '--c1': o.colours[0], '--c2': o.colours[1] ?? o.colours[0] })}>
          <input type="radio" name={name} value={o.id} checked={o.id === value} aria-label={o.label} onChange={() => onChange(o.id)} />
          <Check size={14} strokeWidth={3} aria-hidden="true" />
        </label>
      ))}
    </div>
  )
}

/* ---------- any colour: a hue strip, ready colours and the code ---------- */
export function ColourPicker({ label, value, onChange, presets }: { label: string; value: string; onChange: (hex: string) => void; presets: { id: string; label: string; colours: string[] }[] }) {
  const id = useId()
  const [hue, setHue] = useState(() => fromHex(value)?.h ?? 0) // kept apart: a grey has no hue of its own
  const [draft, setDraft] = useState<string | null>(null)
  const bad = draft !== null && !fromHex(draft)
  const set = (hex: string) => { const c = fromHex(hex)!; if (c.s) setHue(c.h); setDraft(null); onChange(toHex(c)) }
  const slide = (h: number) => { const c = fromHex(value)!; setHue(h); setDraft(null); onChange(toHex({ h, s: Math.max(c.s, 0.6), l: Math.min(0.6, Math.max(0.35, c.l)) })) }
  return (
    <div className="au-colour" role="group" aria-label={label} style={vars({ '--c': value, '--hue': hue, '--at': hue / 359 })}>
      <div className="au-colour-now" aria-hidden="true" />
      <input type="range" min={0} max={359} value={Math.round(hue)} aria-label="Hue" aria-valuetext={`${Math.round(hue)} degrees`} onChange={(e) => slide(Number(e.target.value))} />
      <Swatches label="Ready colours" options={presets} value={presets.find((p) => p.colours[0] === value)?.id ?? ''} onChange={(p) => set(presets.find((x) => x.id === p)!.colours[0])} />
      <div className="au-field">
        <label htmlFor={id}>Colour code</label>
        <input id={id} className="au-input" spellCheck={false} autoComplete="off" value={draft ?? value} aria-invalid={bad || undefined} aria-describedby={`${id}-h`} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== null && !bad) set(draft) }} onKeyDown={(e) => { if (e.key === 'Enter' && draft !== null && !bad) set(draft) }} />
        <small id={`${id}-h`} role="status">{bad ? '✕ Write it like #1d4ed8.' : 'Six letters or digits, like #1d4ed8'}</small>
      </div>
    </div>
  )
}
