import type { LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { cx } from './cx'

/** A small icon-only button. The label is its accessible name and its tooltip. */
export function IconButton({ label, icon: Icon, size = 16, pressed, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon; size?: number; pressed?: boolean }) {
  return <button type="button" className={cx('au-icon', className)} aria-label={label} title={label} aria-pressed={pressed} {...rest}><Icon size={size} aria-hidden="true" /></button>
}
