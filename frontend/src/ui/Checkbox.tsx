import { useEffect, useRef } from 'react'
import { cx } from './cx'

/** A native checkbox whose tick is drawn in. `mixed` is the partly-checked state of a parent. */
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
