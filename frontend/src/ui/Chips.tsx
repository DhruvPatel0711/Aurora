import type { LucideIcon } from 'lucide-react'
import { cx } from './cx'

export type Chip = { label: string; icon?: LucideIcon; pressed?: boolean; onPick: () => void }
/** Short things to press, side by side: ways to start, what to ask next, reasons. `pressed` makes one a toggle. */
export function Chips({ label, chips, disabled, centre }: { label: string; chips: Chip[]; disabled?: boolean; centre?: boolean }) {
  return (
    <div className={cx('au-chips', centre && 'centre')} role="group" aria-label={label}>
      {chips.map(({ label: name, icon: Icon, pressed, onPick }) => (
        <button key={name} type="button" disabled={disabled} aria-pressed={pressed} onClick={onPick}>{Icon && <Icon size={14} aria-hidden="true" />}{name}</button>
      ))}
    </div>
  )
}
