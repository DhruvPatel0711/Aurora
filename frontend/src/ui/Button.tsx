import { LoaderCircle, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { cx } from './cx'

export const Spinner = ({ size = 14 }: { size?: number }) => <LoaderCircle className="au-spin" size={size} aria-hidden="true" />

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'soft' | 'ghost' | 'danger' | 'danger-outline' | 'link'
  size?: 'sm' | 'md' | 'lg'
  icon?: LucideIcon
  loading?: boolean
}
/** The app's button. `primary` is the accent: one per area. */
export function Button({ variant = 'outline', size = 'md', icon: Icon, loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={cx('au-btn', variant, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner /> : Icon && <Icon size={size === 'lg' ? 18 : 16} aria-hidden="true" />}
      {children}
    </button>
  )
}
