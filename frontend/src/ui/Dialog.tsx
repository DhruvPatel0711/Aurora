import { X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react'
import { create } from 'zustand'
import { cx } from './cx'
import { IconButton } from './IconButton'

const useModals = create<{ open: HTMLDialogElement[] }>(() => ({ open: [] }))
/** The dialog that has the screen, if any: the rest of the page cannot be reached while it is open. */
export const useTopModal = () => useModals((s) => s.open.at(-1) ?? null)

type DialogProps = {
  open: boolean; onClose: () => void; label: string; className?: string; children: ReactNode
  instant?: boolean // opened from the keyboard: no motion
  modal?: boolean // false: the page stays in use beside it
  keys?: boolean // let keys other than Escape through to the page (a lesson's own keys)
}
/** The native <dialog>: the browser keeps focus inside, closes on Escape and gives focus back. Keep it in the page
 *  and drive it with `open`; what is inside exists only while it shows. */
export function Dialog({ open, onClose, label, className, children, instant, modal = true, keys }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressed = useRef(false)
  const [present, setPresent] = useState(open)
  if (open && !present) setPresent(true)
  useEffect(() => {
    if (open) return
    const t = window.setTimeout(() => setPresent(false), 300) // after the way out
    return () => window.clearTimeout(t)
  }, [open])
  useLayoutEffect(() => {
    const d = ref.current
    if (!open || !d) return
    if (modal) { d.showModal(); useModals.setState((s) => ({ open: [...s.open, d] })) } else d.show()
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      if (d.open) d.close() // while it is still in the page, so the browser can give focus back
      useModals.setState((s) => ({ open: s.open.filter((x) => x !== d) }))
    }
  }, [open, modal])
  return (
    <dialog ref={ref} className={cx('au-dialog', !modal && 'beside', className)} aria-label={label} data-instant={instant || undefined}
      onClose={() => { if (open && !ref.current?.open) onClose() }}
      onPointerDown={(e) => { pressed.current = e.target === e.currentTarget }}
      onClick={(e) => { if (modal && pressed.current && e.target === e.currentTarget) onClose() }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.stopPropagation(); if (!modal && !e.defaultPrevented) onClose() }
        else if (!keys && (modal || !(e.ctrlKey || e.metaKey))) e.stopPropagation()
      }}>
      {present && <div className="au-dialog-in">{children}</div>}
    </dialog>
  )
}

type SheetProps = { open: boolean; onClose: () => void; title: string; children: ReactNode; actions?: ReactNode; closeLabel?: string }
const SheetHead = ({ title, onClose, closeLabel = 'Close' }: { title: string; onClose: () => void; closeLabel?: string }) => <header className="au-dialog-head"><h2>{title}</h2><IconButton label={closeLabel} icon={X} onClick={onClose} /></header>
const SheetFoot = ({ children }: { children?: ReactNode }) => children && <footer className="au-dialog-foot">{children}</footer>

export const Modal = ({ open, onClose, title, children, actions, closeLabel }: SheetProps) => (
  <Dialog open={open} onClose={onClose} label={title} className="au-modal"><SheetHead title={title} onClose={onClose} closeLabel={closeLabel} /><div className="au-dialog-body">{children}</div><SheetFoot>{actions}</SheetFoot></Dialog>
)

/** Fills the screen with one thing, for example a drawing. Without `title` the content brings its own way out. */
export const Focus = ({ open, onClose, label, title, children, closeLabel, className }: { open: boolean; onClose: () => void; label: string; title?: string; children: ReactNode; closeLabel?: string; className?: string }) => (
  <Dialog open={open} onClose={onClose} label={label} className={cx('au-focus', className)} keys>{title && <SheetHead title={title} onClose={onClose} closeLabel={closeLabel} />}<div className="au-dialog-body">{children}</div></Dialog>
)

/** From the right edge; from the bottom on phones, or always with `bottom`. There the handle can be dragged down
 *  to close; the close button and Escape do the same. */
export function Drawer({ open, onClose, title, children, actions, closeLabel, bottom, modal }: SheetProps & { bottom?: boolean; modal?: boolean }) {
  const from = useRef<{ y: number; at: number } | null>(null)
  const move = (e: Press<HTMLElement>, done: boolean) => {
    if (!from.current) return
    const sheet = e.currentTarget.closest('dialog')!
    const dy = Math.max(0, e.clientY - from.current.y)
    sheet.toggleAttribute('data-drag', !done)
    sheet.style.transform = done ? '' : `translateY(${dy}px)`
    if (!done) return
    const quick = dy > 24 && dy / (e.timeStamp - from.current.at) > 0.6
    from.current = null
    if (e.type === 'pointerup' && (dy > 110 || quick)) onClose()
  }
  return (
    <Dialog open={open} onClose={onClose} label={title} modal={modal} className={cx('au-drawer', bottom && 'au-bottom')}>
      <div className="au-grab" aria-hidden="true" onPointerDown={(e) => { from.current = { y: e.clientY, at: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={(e) => move(e, false)} onPointerUp={(e) => move(e, true)} onPointerCancel={(e) => move(e, true)} />
      <SheetHead title={title} onClose={onClose} closeLabel={closeLabel} />
      <div className="au-dialog-body" tabIndex={0} role="region" aria-label={`${title}, content`}>{children}</div>
      <SheetFoot>{actions}</SheetFoot>
    </Dialog>
  )
}
