import { X } from 'lucide-react'
import { useEffect, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { useTopModal } from './Dialog'

type Toast = { id: string; text: string; undo?: () => void; onDone?: () => void; seconds: number; left: number; open: boolean }
const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }))
const timers = new Map<string, number>()
const holds = new Map<string, Set<string>>() // what is holding a toast: the pointer, the focus
const find = (id: string) => useToasts.getState().toasts.find((t) => t.id === id && t.open)
const change = (id: string, part: Partial<Toast>) => useToasts.setState((s) => ({ toasts: s.toasts.map((t) => (t.id === id ? { ...t, ...part } : t)) }))

export const UNDO_SECONDS = 6
const LEAVE = 200 // ms, while it fades

/** One timer for each toast: it owns the number in the ring and what happens at the end. */
function run(id: string) {
  window.clearTimeout(timers.get(id))
  timers.set(id, window.setTimeout(() => {
    const t = find(id)
    if (!t) return
    if (t.left <= 1) return finish(id)
    change(id, { left: t.left - 1 })
    run(id)
  }, 1000))
}
function hold(id: string, by: string, on: boolean) {
  if (!find(id)) return
  const set = holds.get(id) ?? new Set()
  if (on) set.add(by); else set.delete(by)
  holds.set(id, set)
  if (set.size) window.clearTimeout(timers.get(id)); else run(id)
}
/** Takes it off the screen once; false when it had already gone. */
function leave(id: string) {
  if (!find(id)) return false
  window.clearTimeout(timers.get(id))
  timers.delete(id)
  holds.delete(id)
  change(id, { open: false })
  window.setTimeout(() => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), LEAVE)
  return true
}
function finish(id: string) {
  const t = find(id)
  if (leave(id)) t?.onDone?.()
}

/** A short message at the bottom of the screen, with Undo when one is given. It waits while it is pointed at or
 *  focused. `onDone` runs once when it leaves in any way other than Undo. */
export function toast(text: string, undo?: () => void, onDone?: () => void) {
  const id = crypto.randomUUID()
  const open = useToasts.getState().toasts.filter((t) => t.open)
  if (open.length > 2) finish(open[0].id)
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, text, undo, onDone, seconds: UNDO_SECONDS, left: UNDO_SECONDS, open: true }] }))
  run(id)
  return id
}

/** Delete at once, with Undo: the item leaves the screen now and the server is told only when the
 *  toast is gone, so Undo is real. `restore` puts it back (usually: load the list again).
 *  shortcut: a delete still waiting when the tab is closed never happens (the item stays), which
 *  fails safe; send it on pagehide if that ever matters. */
export function deleteWithUndo(text: string, hide: () => void, restore: () => void, commit: () => Promise<unknown>) {
  hide()
  toast(text, restore, () => { commit().catch(() => { restore(); toast('That could not be deleted. It is back.') }) })
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts)
  const host = useTopModal() // everything outside an open dialog is out of reach, so the toasts move into it
  // moved to another place in the page, a toast hears no "pointer left" or "blur": let go of it
  useEffect(() => { for (const id of holds.keys()) { hold(id, 'pointer', false); hold(id, 'focus', false) } }, [host])
  return createPortal(
    <div className="au-toast-spot" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="au-toast" role="status" data-open={t.open || undefined} inert={!t.open}
          onPointerEnter={() => hold(t.id, 'pointer', true)} onPointerLeave={() => hold(t.id, 'pointer', false)}
          onFocus={() => hold(t.id, 'focus', true)} onBlur={() => hold(t.id, 'focus', false)}>
          {t.undo && <span className="au-ring" aria-hidden="true" style={{ '--left': (t.left - 1) / t.seconds } as CSSProperties}><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="10" pathLength={1} /></svg>{t.left}</span>}
          <span className="au-toast-text">{t.text}</span>
          {t.undo && <button type="button" onClick={() => { if (leave(t.id)) t.undo!() }}>Undo</button>}
          <button type="button" className="au-toast-x" aria-label="Dismiss" onClick={() => finish(t.id)}><X size={14} aria-hidden="true" /></button>
        </div>
      ))}
    </div>,
    host ?? document.body,
  )
}
