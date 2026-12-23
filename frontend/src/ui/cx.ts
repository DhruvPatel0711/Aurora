import type { CSSProperties } from 'react'

export const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')
/** CSS variables as a style prop. */
export const vars = (v: Record<string, string | number>) => v as CSSProperties
