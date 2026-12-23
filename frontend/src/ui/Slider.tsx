import type { InputHTMLAttributes } from 'react'
import { cx, vars } from './cx'

/** A native range input (keyboard and screen readers work as usual), with the value above the handle
 *  while it moves, and a mark for each step when there are few. `aria-valuetext` is also what the bubble says.
 *  `fill` colours the line up to another value than the handle's. */
export function Slider({ className, fill, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { fill?: number }) {
  const min = Number(props.min ?? 0)
  const max = Number(props.max ?? 100)
  const value = Number(props.value ?? min)
  const part = (v: number) => (max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0)
  const at = part(value)
  const steps = (max - min) / Number(props.step ?? 1) // NaN for step="any"
  const marks = steps >= 1 && steps <= 12 ? Math.round(steps) : 0
  return (
    <span className={cx('au-track', className)} style={vars({ '--at': at, '--fill': part(fill ?? value) })}>
      {marks > 0 && <span className="au-marks" aria-hidden="true">{Array.from({ length: marks + 1 }, (_, i) => <i key={i} data-on={i / marks <= at + 1e-9 || undefined} />)}</span>}
      <input type="range" {...props} />
      <span className="au-bubble" aria-hidden="true">{props['aria-valuetext'] ?? Number(value.toFixed(4))}</span>
    </span>
  )
}
