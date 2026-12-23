import { Maximize2, Minimize2, PenLine } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { stageStill } from '../lab/shareScene'
import { createPortal } from 'react-dom'
import { IconButton } from '../ui/IconButton'

/** A visual that can come to the centre of the screen: double-click it, the expand button or F; Esc puts it back. */
export function VisualFrame({ children, className = '', onDraw }: { children: ReactNode; className?: string; onDraw?: (still: string) => void }) {
  const [focused, setFocused] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const [drawError, setDrawError] = useState<string | null>(null)
  const draw = () => { setDrawError(null); stageStill(frame.current!, 2).then((still) => { setFocused(false); onDraw?.(still) }).catch(() => setDrawError('This visual has no drawing to mark.')) }
  useEffect(() => {
    if (!focused) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocused(false) }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [focused])
  const toggle = (
    <IconButton icon={focused ? Minimize2 : Maximize2} className="visual-expand" label={focused ? 'Put the visual back' : 'Bring the visual to the centre'} title={focused ? 'Back (Esc)' : 'Centre (double-click)'} onClick={() => setFocused((v) => !v)} />
  )
  const body = (
    <div ref={frame} className={`visual-frame ${className}${focused ? ' focused au-scroll' : ''}`}
      onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button, input, select, textarea, a')) setFocused((v) => !v) }}
      onKeyDown={(e) => { if (e.key === 'f' && !(e.target as HTMLElement).closest('input, textarea')) setFocused(true) }}>
      <div className="visual-tools">
        {drawError && <span className="hint" role="alert">{drawError}</span>}
        {onDraw && <IconButton icon={PenLine} label="Draw on it and ask" title="Draw on it, then ask about what you marked" onClick={draw} />}
        {toggle}
      </div>
      {children}
    </div>
  )
  if (!focused) return body
  return (
    <>
      <div className={`visual-frame-placeholder ${className}`} aria-hidden="true" />
      {createPortal(
        <div className="visual-focus" role="dialog" aria-modal="true" aria-label="Visual" onClick={(e) => { if (e.target === e.currentTarget) setFocused(false) }}>{body}</div>,
        document.body,
      )}
    </>
  )
}
