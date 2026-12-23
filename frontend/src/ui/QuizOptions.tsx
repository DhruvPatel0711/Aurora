import type { KeyboardEvent } from 'react'

/** The answers of one question. A press or its letter answers it, and the answer is marked at once. Letters work
 *  only while focus is on one of them. */
export function QuizOptions({ label, options, picked, right, onPick }: { label: string; options: string[]; picked?: number; right?: number; onPick: (i: number) => void }) {
  const done = picked !== undefined
  const onKeyDown = (e: KeyboardEvent) => {
    const i = e.key.length === 1 ? e.key.toLowerCase().charCodeAt(0) - 97 : -1
    if (done || e.repeat || e.ctrlKey || e.metaKey || e.altKey || i < 0 || i >= options.length) return
    e.preventDefault()
    onPick(i)
  }
  return (
    <div className="au-options" role="group" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const mark = done ? (i === right ? 'right' : i === picked ? 'wrong' : undefined) : undefined
        return ( // aria-disabled, not disabled: a disabled button would drop the focus it has
          <button key={i} type="button" className="au-option" data-mark={mark} aria-disabled={done || undefined} aria-pressed={picked === i} onClick={() => { if (!done) onPick(i) }}>
            <kbd>{String.fromCharCode(65 + i)}</kbd><span>{o}</span>{mark && <em>{mark === 'right' ? '✓ Right answer' : '✕ Your answer'}</em>}
          </button>
        )
      })}
    </div>
  )
}
