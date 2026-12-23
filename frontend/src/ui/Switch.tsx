import { cx } from './cx'

/** On or off, at once. A native checkbox, drawn. */
export function Switch({ id, label, hint, checked, onChange, disabled, accent, title }: { id?: string; label: string; hint?: string; checked: boolean; onChange?: (on: boolean) => void; disabled?: boolean; accent?: boolean; title?: string }) {
  return (
    <label className={cx('au-switch', accent && 'accent')} title={title}>
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
    </label>
  )
}
