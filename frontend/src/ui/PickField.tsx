import { FileText } from 'lucide-react'
import { Fragment, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { cx } from './cx'
import { NO_BOARD, useDismiss, useList, usePopup } from './popup'

export type PickItem = { id: string; name: string; kind?: string; group?: string }
type ListProps = { id: string; label: string; items: PickItem[]; list: ReturnType<typeof useList>; onPick: (i: number) => void }

/** The rows under a text box that filters them. The text box keeps the focus. */
export function PickList({ id, label, items, list, onPick }: ListProps) {
  return (
    <div ref={list.ref} className="au-list" id={id} role="listbox" aria-label={label}>
      {items.map((f, i) => (
        <Fragment key={f.id}>
          {f.group && f.group !== items[i - 1]?.group && <div className="au-list-head" role="presentation">{f.group}</div>}
          <div id={`${id}-${i}`} role="option" aria-selected={i === list.active} className="au-row" data-row="" onPointerMove={() => list.hover(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(i)}>
            {f.kind && <FileText size={16} aria-hidden="true" />}<span className="au-row-text" title={f.name}>{f.name}</span>{f.kind && <small>{f.kind}</small>}
          </div>
        </Fragment>
      ))}
    </div>
  )
}

export const matching = (items: PickItem[], query: string) => { const q = query.trim().toLowerCase(); return items.filter((f) => f.name.toLowerCase().includes(q)) }

type Props = {
  id?: string; label: string; hideLabel?: boolean; placeholder: string; noun: string; items: PickItem[]
  /** The words in the box, and what happens when they change (typed or picked). */
  text: string; onText: (text: string) => void
  onPick?: (item: PickItem) => void
  /** The list is always there under the box, as in a dialog, in place of opening over the page. */
  inline?: boolean
  /** Words that are not in the list are fine too. */
  free?: boolean
  maxLength?: number
}
/** Pick from a long list by typing a part of the name, or by scrolling. */
export function PickField({ id: inputId, label, hideLabel, placeholder, noun, items, text, onText, onPick, inline, free, maxLength }: Props) {
  const own = useId()
  const id = inputId ?? own
  const input = useRef<HTMLInputElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [wanted, setOpen] = useState(false)
  const picked = !inline && items.some((f) => f.name === text) // open again on the full list
  const found = picked ? items : matching(items, text)
  const open = inline || (wanted && (found.length > 0 || !free))
  const pick = (i: number) => { const f = found[i]; if (!f) return; if (!inline) onText(f.name); onPick?.(f); setOpen(false) }
  const list = useList(open, found.length, pick)
  const box = useDismiss(open && !inline, () => setOpen(false))
  usePopup(open && !inline, input, pop as RefObject<HTMLElement | null>, { match: true })
  const show = () => { if (inline || wanted) return; list.go(Math.max(0, found.findIndex((f) => f.name === text))); setOpen(true) }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.key === 'Home' || e.key === 'End') return // these move the caret
    if (!open) { if (e.key === 'ArrowDown') { e.preventDefault(); show() } return }
    if (e.key === 'Escape' && !inline) { e.preventDefault(); e.stopPropagation(); setOpen(false) } else list.onKey(e)
  }
  const rows = <><PickList id={`${id}-list`} label={label} items={found} list={list} onPick={pick} />{!found.length && <p className="au-none" role="status">No {noun} has that name.</p>}</>
  return (
    <div className="au-field" {...box}>
      {!hideLabel && <label htmlFor={id}>{label}</label>}
      <input ref={input} id={id} className="au-input" role="combobox" aria-label={hideLabel ? label : undefined} autoComplete="off" data-autofocus={inline || undefined} maxLength={maxLength} aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open && found.length ? `${id}-list-${list.active}` : undefined} placeholder={placeholder} value={text} onClick={show} onChange={(e) => { const v = e.target.value; onText(v); setOpen(true); list.go(Math.max(0, inline ? 0 : items.findIndex((f) => f.name === v))) /* a full name shows the whole list again */ }} onKeyDown={onKeyDown} />
      {inline ? <div className="au-pick-inline">{rows}</div> : <div ref={pop} popover="manual" className={cx('au-pop au-pick', NO_BOARD)} data-open={open || undefined}>{rows}</div>}
    </div>
  )
}
