import { Bold, Italic, Strikethrough, Underline } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { IconButton } from '../src/ui/IconButton'
import { SelectionTools, useSelected } from '../src/ui/SelectionAsk'

// Menu, dialogs, drawers, the command bar, the undo toast and the selection bar are the app's own: src/ui.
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
const FORMATS = [{ id: 'bold', label: 'Bold', icon: Bold }, { id: 'italic', label: 'Italic', icon: Italic }, { id: 'underline', label: 'Underline', icon: Underline }, { id: 'strikeThrough', label: 'Strike through', icon: Strikethrough }]
/** A note you can write in, with formatting over the selected words. `start` is only the first text: the browser keeps the rest. */
export function NoteEditor({ label, start }: { label: string; start: string }) {
  const note = useRef<HTMLDivElement>(null)
  const [, redraw] = useState(0)
  const [found] = useSelected(useCallback((el: HTMLElement) => (note.current?.contains(el) ? note.current : null), []))
  // shortcut: execCommand is old but every browser has it; the app itself formats through Tiptap
  const format = (id: string) => { note.current?.focus(); document.execCommand(id); redraw((n) => n + 1) }
  return (
    <>
      <div ref={note} className="au-note" role="textbox" aria-multiline="true" aria-label={label} contentEditable suppressContentEditableWarning spellCheck={false}>{start}</div>
      {found && <SelectionTools at={found}>{FORMATS.map((f) => <IconButton key={f.id} label={f.label} icon={f.icon} pressed={document.queryCommandState(f.id)} onClick={() => format(f.id)} />)}</SelectionTools>}
    </>
  )
}
