import { ArrowLeft, Bold, ChevronRight, Italic, Strikethrough, Underline, Copy, Lightbulb, MessageCircleQuestion, Search, Sparkles, X, type LucideIcon } from 'lucide-react'
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as Press, type ReactNode } from 'react'
import { Button, cx, IconButton, useDismiss, useList } from './controls'

/* ---------- menu: icons, one-letter keys that work while it is open, and second levels ---------- */
export type MenuItem = { label: string; icon?: LucideIcon; hotkey?: string; onPick?: () => void; items?: MenuItem[] }
export function Menu({ label, items, trigger, side = 'bottom', className, compact }: { label: string; items: MenuItem[]; trigger: ReactNode; side?: 'top' | 'bottom'; className?: string; compact?: boolean }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [sub, setSub] = useState<MenuItem | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const rows: MenuItem[] = sub ? [{ label: sub.label, icon: ArrowLeft }, ...sub.items!] : items
  const box = useDismiss(open, () => setOpen(false))
  const close = () => { setOpen(false); button.current?.focus() }
  const list = useList(open, rows.length, pick)
  function enter(item: MenuItem | null) { setSub(item); list.go(item ? 1 : Math.max(0, items.indexOf(sub!))) }
  function pick(i: number) {
    const row = rows[i]
    if (sub && i === 0) return enter(null)
    if (row.items) return enter(row)
    close()
    row.onPick?.()
  }
  const { ref } = list
  useLayoutEffect(() => { if (open) ref.current?.focus({ preventScroll: true }) }, [open, ref])
  const onKeyDown = (e: KeyboardEvent) => {
    const hot = rows.findIndex((r) => r.hotkey?.toLowerCase() === e.key.toLowerCase())
    if (e.key === 'Escape') { e.preventDefault(); if (sub) enter(null); else close() }
    else if (e.key === 'ArrowRight' && rows[list.active].items) pick(list.active)
    else if (e.key === 'ArrowLeft' && sub) enter(null)
    else if (e.key === ' ') { e.preventDefault(); pick(list.active) }
    else if (!list.onKey(e) && hot >= 0 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); pick(hot) }
  }
  return (
    <div className="au-anchor" {...box}>
      <button ref={button} type="button" className={cx('au-btn', className ?? 'outline md')} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={`${id}-menu`} onClick={() => { setSub(null); list.go(0); setOpen(!open) }}>{trigger}</button>
      <div ref={list.ref} className={cx('au-pop au-list', side === 'top' && 'up', compact && 'compact')} id={`${id}-menu`} role="menu" aria-label={label} tabIndex={-1} data-open={open || undefined} aria-activedescendant={open ? `${id}-${list.active}` : undefined} onKeyDown={onKeyDown}>
        {rows.map((r, i) => (
          <div key={`${sub?.label}-${r.label}`} id={`${id}-${i}`} role="menuitem" className={cx('au-row', !!sub && i === 0 && 'back')} data-row="" aria-haspopup={r.items ? 'menu' : undefined} aria-label={sub && i === 0 ? `Back from ${sub.label}` : undefined} onPointerMove={() => list.hover(i)} onClick={() => pick(i)}>
            {r.icon && <r.icon size={16} aria-hidden="true" />}
            <span className="au-row-text">{r.label}</span>
            {r.hotkey && <kbd>{r.hotkey}</kbd>}
            {r.items && <ChevronRight size={15} aria-hidden="true" />}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- native <dialog>: the browser keeps focus inside, closes on Escape and gives focus back ---------- */
function Dialog({ open, onClose, label, className, instant, children }: { open: boolean; onClose: () => void; label: string; className: string; instant?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) { d.showModal(); d.querySelector<HTMLElement>('[data-autofocus]')?.focus() }
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className={`au-dialog ${className}`} aria-label={label} data-instant={instant || undefined} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="au-dialog-in">{children}</div>
    </dialog>
  )
}
type SheetProps = { open: boolean; onClose: () => void; title: string; children: ReactNode; actions?: ReactNode }
const SheetHead = ({ title, onClose }: { title: string; onClose: () => void }) => <header><h3>{title}</h3><IconButton label="Close" icon={X} onClick={onClose} /></header>

export const Modal = ({ open, onClose, title, children, actions }: SheetProps) => (
  <Dialog open={open} onClose={onClose} label={title} className="modal"><SheetHead title={title} onClose={onClose} /><div className="au-dialog-body">{children}</div><footer>{actions}</footer></Dialog>
)
/** From the right edge on wide screens, from the bottom on phones. */
export const Drawer = ({ open, onClose, title, children, actions }: SheetProps) => (
  <Dialog open={open} onClose={onClose} label={title} className="drawer"><SheetHead title={title} onClose={onClose} /><div className="au-dialog-body" tabIndex={0} role="region" aria-label={`${title}, content`}>{children}</div><footer>{actions}</footer></Dialog>
)
/** From the bottom edge. Drag the handle down to close; the close button and Escape do the same. */
export function BottomDrawer({ open, onClose, title, children, actions }: SheetProps) {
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
    <Dialog open={open} onClose={onClose} label={title} className="drawer bottom">
      <div className="au-grab" aria-hidden="true" onPointerDown={(e) => { from.current = { y: e.clientY, at: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={(e) => move(e, false)} onPointerUp={(e) => move(e, true)} onPointerCancel={(e) => move(e, true)} />
      <SheetHead title={title} onClose={onClose} /><div className="au-dialog-body">{children}</div><footer>{actions}</footer>
    </Dialog>
  )
}
/** Fills the screen with one thing, for example a drawing. */
export const Focus = ({ open, onClose, title, children }: SheetProps) => (
  <Dialog open={open} onClose={onClose} label={title} className="focus"><SheetHead title={title} onClose={onClose} /><div className="au-dialog-body">{children}</div></Dialog>
)

/* ---------- command bar ---------- */
export type Command = { id: string; label: string; hint: string; group: string; icon: LucideIcon; hotkey?: string }
export function CommandBar({ open, instant, onClose, commands, onRun, compact }: { open: boolean; instant?: boolean; compact?: boolean; onClose: () => void; commands: Command[]; onRun: (c: Command) => void }) {
  const id = useId()
  const [query, setQuery] = useState('')
  const found = commands.filter((c) => `${c.label} ${c.hint}`.toLowerCase().includes(query.trim().toLowerCase()))
  const close = () => { onClose(); setQuery('') }
  const run = (c: Command) => { close(); onRun(c) }
  const list = useList(open, found.length, (i) => run(found[i]))
  const { go } = list
  const onKeyDown = (e: KeyboardEvent) => {
    const hot = e.altKey && commands.find((c) => c.hotkey && e.code === `Key${c.hotkey}`)
    if (hot) { e.preventDefault(); run(hot) } else list.onKey(e)
  }
  return (
    <Dialog open={open} onClose={close} label="Commands" className="command" instant={instant}>
      <div className="au-command-top"><Search size={17} aria-hidden="true" />
        <input autoFocus role="combobox" aria-label="Type a command or search" aria-expanded aria-controls={`${id}-list`} aria-activedescendant={found.length ? `${id}-${found[list.active].id}` : undefined} placeholder="Type a command or search" value={query} onChange={(e) => { setQuery(e.target.value); go(0) }} onKeyDown={onKeyDown} />
        <kbd>Esc</kbd>
      </div>
      <div ref={list.ref} className="au-list au-command-list" id={`${id}-list`} role="listbox" aria-label="Commands">
        {found.map((c, i) => (
          <Fragment key={c.id}>
            {c.group !== found[i - 1]?.group && <div className="au-list-head" role="presentation">{c.group}</div>}
            <div id={`${id}-${c.id}`} role="option" aria-selected={i === list.active} className={cx('au-row', !compact && 'tall')} data-row="" onPointerMove={() => list.hover(i)} onClick={() => run(c)}>
              <c.icon size={17} aria-hidden="true" /><span className="au-row-text">{c.label}{!compact && <small>{c.hint}</small>}</span>{c.hotkey && <kbd>Alt {c.hotkey}</kbd>}
            </div>
          </Fragment>
        ))}
      </div>
      {!found.length && <p className="au-none" role="status">Nothing matches “{query}”.</p>}
      <div className="au-command-foot" aria-hidden="true"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> run</span></div>
    </Dialog>
  )
}

/* ---------- undo: counts down, and waits while it is hovered or focused ---------- */
type UndoProps = { message: string | null; onUndo: () => void; onDone: () => void; seconds?: number }
function useCountdown(message: string | null, seconds: number, onDone: () => void) {
  const [left, setLeft] = useState(seconds)
  const [held, setHeld] = useState(false)
  const [last, setLast] = useState(message)
  const [run, setRun] = useState(0) // a new number starts the bar or ring again from full
  const [shown, setShown] = useState(message)
  if (message !== last) {
    setLast(message)
    if (message === null) setHeld(false)
    else { setShown(message); setLeft(seconds); setRun(run + 1) } // on null it keeps its words and its time while it leaves
  }
  useEffect(() => {
    if (message === null || held) return
    const t = setTimeout(() => { if (left > 1) setLeft(left - 1); else onDone() }, 1000)
    return () => clearTimeout(t)
  }, [message, held, left, onDone])
  return { left, shown, run, box: { 'data-open': message !== null || undefined, 'data-held': held || undefined, inert: message === null, onPointerEnter: () => setHeld(true), onPointerLeave: () => setHeld(false), onFocus: () => setHeld(true), onBlur: () => setHeld(false) } }
}
/** Wider, with a bar that runs out. It sits above the pill, so both can show at once. */
export function HeldUndoToast({ message, onUndo, onDone, seconds = 6 }: UndoProps) {
  const { left, shown, run, box } = useCountdown(message, seconds, onDone)
  return (
    <div className="au-toast-spot high" role="status">
      <div className="au-toast timed" {...box}>
        <span className="au-toast-text">{shown}</span><span aria-hidden="true">{left} s</span>
        <button type="button" onClick={onUndo}>Undo</button>
        <i key={run} aria-hidden="true" style={{ transform: `scaleX(${(left - 1) / seconds})` }} />
      </div>
    </div>
  )
}
export function UndoPill({ message, onUndo, onDone, seconds = 5 }: UndoProps) {
  const { left, shown, run, box } = useCountdown(message, seconds, onDone)
  return (
    <div className="au-toast-spot" role="status">
      <div className="au-toast" {...box}>
        <span className="au-ring" aria-hidden="true" style={{ '--left': (left - 1) / seconds } as CSSProperties}><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><circle key={run} cx="12" cy="12" r="10" pathLength={1} /></svg>{left}</span>
        <span className="au-toast-text">{shown}</span>
        <button type="button" onClick={onUndo}>Undo</button>
      </div>
    </div>
  )
}

/* ---------- selection toolbar: appears over selected text, below it when there is no room above ---------- */
const ASKS = [{ label: 'Ask', icon: MessageCircleQuestion }, { label: 'Explain', icon: Lightbulb }, { label: 'Simplify', icon: Sparkles }]
export const SelectionToolbar = ({ children, onAsk }: { children: ReactNode; onAsk: (action: string, text: string) => void }) => (
  <OverSelection tools={(text, close) => {
    const act = (action: string) => { onAsk(action, text); getSelection()?.removeAllRanges(); close() }
    return <>
      {ASKS.map((a) => <Button key={a.label} variant="ghost" size="sm" icon={a.icon} onClick={() => act(a.label)}>{a.label}</Button>)}
      <IconButton label="Copy" icon={Copy} onClick={() => { void navigator.clipboard?.writeText(text).catch(() => {}); act('Copied') }} />
    </>
  }}>{children}</OverSelection>
)

const FORMATS = [{ id: 'bold', label: 'Bold', icon: Bold }, { id: 'italic', label: 'Italic', icon: Italic }, { id: 'underline', label: 'Underline', icon: Underline }, { id: 'strikeThrough', label: 'Strike through', icon: Strikethrough }]
/** A note you can write in, with formatting over the selected words. `start` is only the first text: the browser keeps the rest. */
export function NoteEditor({ label, start }: { label: string; start: string }) {
  const note = useRef<HTMLDivElement>(null)
  const [, redraw] = useState(0)
  // shortcut: execCommand is old but every browser has it; the app itself formats through Tiptap
  const format = (id: string) => { note.current?.focus(); document.execCommand(id); redraw((n) => n + 1) }
  return (
    <OverSelection tools={() => FORMATS.map((f) => <IconButton key={f.id} label={f.label} icon={f.icon} aria-pressed={document.queryCommandState(f.id)} onClick={() => format(f.id)} />)}>
      <div ref={note} className="au-note" role="textbox" aria-multiline="true" aria-label={label} contentEditable suppressContentEditableWarning spellCheck={false}>{start}</div>
    </OverSelection>
  )
}

function OverSelection({ children, tools }: { children: ReactNode; tools: (text: string, close: () => void) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ x: number; y: number; below: boolean; text: string } | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const read = () => {
      const s = getSelection()
      const host = box.current
      if (!s || s.isCollapsed || !s.rangeCount || !host || !s.toString().trim() || !host.contains(s.getRangeAt(0).commonAncestorContainer)) return setOpen(false)
      const r = s.getRangeAt(0).getBoundingClientRect()
      const h = host.getBoundingClientRect()
      const below = r.top < 130 // the page's sticky bar plus the toolbar
      const half = Math.min(170, h.width / 2)
      setAt({ x: Math.min(h.width - half, Math.max(half, r.left + r.width / 2 - h.left)), y: (below ? r.bottom : r.top) - h.top, below, text: s.toString().trim() })
      setOpen(true)
    }
    document.addEventListener('selectionchange', read)
    return () => document.removeEventListener('selectionchange', read)
  }, [])
  return (
    <div className="au-selectable" ref={box} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
      {children}
      {at && (
        <div className={cx('au-tools-popover', at.below && 'below')} role="toolbar" aria-label="Selected text" data-open={open || undefined} style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.preventDefault()}>
          {tools(at.text, () => setOpen(false))}
        </div>
      )}
    </div>
  )
}
