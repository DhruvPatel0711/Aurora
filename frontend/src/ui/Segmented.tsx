import type { LucideIcon } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { cx, vars } from './cx'

export type Choice<T extends string> = { id: T; label: string; icon?: LucideIcon; disabled?: boolean; className?: string }

/** Arrow keys move the choice and the focus, past disabled ones. The key goes no further: a lesson or a board has its own arrow keys. */
export function roving<T extends string>(options: Choice<T>[], value: T, onChange: (id: T) => void) {
  return (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    const from = options.findIndex((o) => o.id === value)
    for (let j = 1; j < options.length; j++) {
      const next = options[(from + step * j + options.length * j) % options.length]
      if (next.disabled) continue
      onChange(next.id)
      e.currentTarget.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus()
      return
    }
  }
}
export const thumb = <T extends string>(options: Choice<T>[], value: T) => vars({ '--n': options.length, '--i': Math.max(0, options.findIndex((o) => o.id === value)) })

/** One choice out of a few: equal columns and a thumb that slides to the chosen one. */
export function Segmented<T extends string>({ label, options, value, onChange, iconOnly, wide, strong }: { label: string; options: Choice<T>[]; value: T; onChange: (id: T) => void; iconOnly?: boolean; wide?: boolean; strong?: boolean }) {
  return (
    <div className={cx('au-seg', wide && 'wide', strong && 'strong')} role="radiogroup" aria-label={label} onKeyDown={roving(options, value, onChange)} style={thumb(options, value)}>
      <span className="au-thumb" aria-hidden="true" />
      {options.map(({ id, label: text, icon: Icon, disabled, className }) => (
        <button key={id} type="button" role="radio" data-id={id} className={className} aria-checked={id === value} aria-label={text} title={text} tabIndex={id === value ? 0 : -1} disabled={disabled} onClick={() => id !== value && onChange(id)}>
          {Icon && <Icon size={15} aria-hidden="true" />}{!iconOnly && <span className="au-seg-text">{text}</span>}
        </button>
      ))}
    </div>
  )
}
