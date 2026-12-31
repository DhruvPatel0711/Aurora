import { Check, ChevronDown } from 'lucide-react'
import { Fragment, useId, useRef, useState, type KeyboardEvent } from 'react'
import { cx } from './cx'
import { NO_BOARD, useDismiss, useList, usePopup } from './popup'

export type Option = { id: string; label: string; note?: string; group?: string; disabled?: boolean }
/** One choice from a list: arrow keys, Home, End, or type the first letter. `hideLabel` keeps the name for screen readers only. */
export function Select({ id: buttonId, label, options, value, onChange, disabled, hideLabel, inline, tickFirst, title }: { id?: string; label: string; options: Option[]; value: string; onChange: (id: string) => void; disabled?: boolean; hideLabel?: boolean; inline?: boolean; tickFirst?: boolean; title?: string }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [wanted, setOpen] = useState(false)
  const open = wanted && !disabled
  const rows = options.filter((o) => !o.disabled)
  const pick = (i: number) => { setOpen(false); if (rows[i] && rows[i].id !== value) onChange(rows[i].id) }
  const list = useList(open, rows.length, pick)
  const box = useDismiss(open, () => setOpen(false))
  usePopup(open, button, list.ref, { match: true })
  const show = () => { list.go(Math.max(0, rows.findIndex((o) => o.id === value))); setOpen(true) }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab') return
    if (e.key === 'Escape' && !open) return
    e.stopPropagation() // a lesson's own keys (space, arrows, letters) stay out of it, as with a native select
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
    <div className={cx('au-field', inline && 'inline')} {...box}>
      <span id={`${id}-l`} className={hideLabel ? 'au-sr' : 'au-label'}>{label}</span>
      <button ref={button} id={buttonId} type="button" className="au-select nodrag" title={title} disabled={disabled} role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} aria-labelledby={`${id}-l ${id}-v`} aria-activedescendant={open ? `${id}-${options.indexOf(rows[list.active])}` : undefined} onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown}>
        <span id={`${id}-v`} className="au-row-text">{options.find((o) => o.id === value)?.label ?? 'Choose'}</span><ChevronDown size={16} aria-hidden="true" />
      </button>
      <div ref={list.ref} popover="manual" className={cx('au-pop au-list', NO_BOARD, tickFirst && 'tick-first')} id={`${id}-list`} role="listbox" aria-labelledby={`${id}-l`} data-open={open || undefined} onMouseDown={(e) => e.preventDefault()}>
        {options.map((o, k) => {
          const i = rows.indexOf(o)
          return (
            <Fragment key={k}>
              {o.group && o.group !== options[k - 1]?.group && <div className="au-list-head" role="presentation">{o.group}</div>}
              <div id={`${id}-${k}`} role="option" className="au-row" data-row={o.disabled ? undefined : ''} aria-selected={o.id === value} aria-disabled={o.disabled || undefined} onPointerMove={() => i >= 0 && list.hover(i)} onClick={() => i >= 0 && pick(i)}>
                <span className="au-row-text">{o.label}{o.note && <small>{o.note}</small>}</span>{o.id === value && <Check size={15} aria-hidden="true" />}
              </div>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
