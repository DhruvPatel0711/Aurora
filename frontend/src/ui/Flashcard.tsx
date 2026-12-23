import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { Button } from './Button'

/** A card that turns over. The text may hold links and code, so the card is not a button: it has one, and a press anywhere
 *  else on it turns it too. Give each card its own `key`, or the next answer shows while it turns back.
 *  `takeFocus`: it follows a card that had the focus. */
export function FlipCard({ front, back, flipped, onFlip, hint, takeFocus }: { front: ReactNode; back: ReactNode; flipped: boolean; onFlip: () => void; hint?: ReactNode; takeFocus?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const follow = useRef(!!takeFocus)
  useEffect(() => {
    // the side that was read is inert now, so focus goes to the side that shows
    if (follow.current) box.current?.querySelector<HTMLElement>(flipped ? '.back' : '.face')?.focus({ preventScroll: true })
    follow.current = true
  }, [flipped])
  const press = (e: MouseEvent) => {
    if ((e.target as Element).closest('a, button, summary') || getSelection()?.toString()) return
    onFlip()
  }
  return (
    <div ref={box} className="au-flip" data-flipped={flipped || undefined} onClick={press}>
      <div className="face" inert={flipped} tabIndex={-1} role="group" aria-label="Question"><small>Question</small><div className="au-face-text">{front}</div><button type="button" onClick={onFlip}>Show answer {hint}</button></div>
      <div className="face back" inert={!flipped} tabIndex={-1} role="group" aria-label="Answer"><small>Answer</small><div className="au-face-text">{back}</div><button type="button" onClick={onFlip}>Show question</button></div>
    </div>
  )
}

/** How well it was known. The row keeps its place while it is hidden. */
export function Grades({ label, grades, shown, onGrade }: { label: string; grades: { label: string; note?: string; hotkey?: string }[]; shown: boolean; onGrade: (i: number) => void }) {
  return (
    <div className="au-grades" role="group" aria-label={label} data-on={shown || undefined} inert={!shown}>
      {grades.map((g, i) => <Button key={g.label} onClick={() => onGrade(i)}><span>{g.label}</span>{g.note && <small>{g.note}</small>}{g.hotkey && <kbd>{g.hotkey}</kbd>}</Button>)}
    </div>
  )
}
