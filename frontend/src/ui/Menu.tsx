import { ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { NO_BOARD, useDismiss, useList, usePopup } from './popup'

/** `hotkey` is one letter that works while the menu is open; `items` is a second level. */
export type MenuItem = { label: string; hint?: string; icon?: LucideIcon; hotkey?: string; danger?: boolean; onPick?: () => void; items?: MenuItem[] }

function MenuList({ id, label, items, open, onClose, anchor, side, compact }: { id: string; label: string; items: MenuItem[]; open: boolean; onClose: () => void; anchor: RefObject<HTMLElement | null>; side?: 'top' | 'bottom'; compact?: boolean }) {
  const [sub, setSub] = useState<MenuItem | null>(null)
  const rows: MenuItem[] = sub ? [{ label: sub.label, icon: ArrowLeft }, ...sub.items!] : items
  const list = useList(open, rows.length, pick)
  const [was, setWas] = useState(open)
  if (open !== was) { setWas(open); if (open) { setSub(null); list.go(0) } }
  function enter(item: MenuItem | null) { setSub(item); list.go(item ? 1 : Math.max(0, items.findIndex((i) => i.label === sub!.label))) }
  function pick(i: number) {
    const row = rows[i]
    if (sub && i === 0) return enter(null)
    if (row.items) return enter(row)
    onClose()
    row.onPick?.()
  }
  usePopup(open, anchor, list.ref, { side })
  const { ref } = list
  useLayoutEffect(() => { if (open) ref.current?.focus({ preventScroll: true }) }, [open, ref])
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopPropagation() // the page's own keys stay out of it
    const hot = rows.findIndex((r) => r.hotkey?.toLowerCase() === e.key.toLowerCase())
    if (e.key === 'Escape') { e.preventDefault(); if (sub) enter(null); else onClose() }
    else if (e.key === 'Tab') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowRight' && rows[list.active].items) pick(list.active)
    else if (e.key === 'ArrowLeft' && sub) enter(null)
    else if (e.key === ' ') { e.preventDefault(); pick(list.active) }
    else if (!list.onKey(e) && hot >= 0) { e.preventDefault(); pick(hot) }
  }
  return (
    <div ref={list.ref} popover="manual" className={cx('au-pop au-list', NO_BOARD, compact && 'au-compact')} id={id} role="menu" aria-label={label} tabIndex={-1} data-open={open || undefined} aria-activedescendant={open ? `${id}-${list.active}` : undefined} onKeyDown={onKeyDown} onMouseDown={(e) => e.preventDefault()}>
      {rows.map((r, i) => (
        <div key={`${sub?.label}-${r.label}`} id={`${id}-${i}`} role="menuitem" className={cx('au-row', !!sub && i === 0 && 'back', r.danger && 'danger')} data-row="" aria-haspopup={r.items ? 'menu' : undefined} aria-keyshortcuts={r.hotkey} aria-label={sub && i === 0 ? `Back from ${sub.label}` : undefined} onPointerMove={() => list.hover(i)} onClick={() => pick(i)}>
          {r.icon && <r.icon size={16} aria-hidden="true" />}
          <span className="au-row-text">{r.label}{r.hint && <small>{r.hint}</small>}</span>
          {r.hotkey && <kbd aria-hidden="true">{r.hotkey}</kbd>}
          {r.items && <ChevronRight size={15} aria-hidden="true" />}
        </div>
      ))}
    </div>
  )
}

/** A button that opens a menu. */
export function Menu({ label, items, trigger, side = 'bottom', className, compact, title, disabled }: { label: string; items: MenuItem[]; trigger: ReactNode; side?: 'top' | 'bottom'; className?: string; compact?: boolean; title?: string; disabled?: boolean }) {
  const id = useId()
  const [wanted, setOpen] = useState(false)
  const open = wanted && !disabled
  const button = useRef<HTMLButtonElement>(null)
  const box = useDismiss(open, () => setOpen(false))
  return (
    <div className="au-anchor" {...box}>
      <button ref={button} type="button" className={className ?? 'au-btn outline md'} aria-label={label} title={title} disabled={disabled} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{trigger}</button>
      <MenuList id={id} label={label} items={items} open={open} side={side} compact={compact} anchor={button} onClose={() => { setOpen(false); button.current?.focus() }} />
    </div>
  )
}

/** The same menu at the pointer, for a right click or a long press. It shows for as long as it is rendered. */
export function MenuAt({ at, label, items, onClose }: { at: { x: number; y: number }; label: string; items: MenuItem[]; onClose: () => void }) {
  const id = useId()
  const point = useRef<HTMLSpanElement>(null)
  const [before] = useState(() => document.activeElement as HTMLElement | null)
  const box = useDismiss(true, onClose)
  // in a portal: inside a zoomed board, "fixed" would be relative to the moving board
  return createPortal(
    <div {...box}>
      <span ref={point} style={{ position: 'fixed', left: at.x, top: at.y }} />
      <MenuList id={id} label={label} items={items} open compact anchor={point} onClose={() => { onClose(); before?.focus({ preventScroll: true }) }} />
    </div>,
    document.querySelector('main') ?? document.body,
  )
}
