import { Search, type LucideIcon } from 'lucide-react'
import { Fragment, useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Dialog } from './Dialog'
import { useList } from './popup'

export type Command = { id: string; label: string; hint?: string; group: string; icon: LucideIcon; hotkey?: string }
type Props = {
  open: boolean; onClose: () => void; label: string; placeholder: string
  query: string; onQuery: (q: string) => void
  commands: Command[] // what fits the query, best first: Enter runs the first one until another is chosen
  onRun: (c: Command) => void
  instant?: boolean; compact?: boolean
  empty?: string // said when nothing fits
  children?: ReactNode // above the list, for example a quote
}
/** One field with a list under it, over the page. The page decides which commands fit and what running one does;
 *  the page also closes it. */
export function CommandBar({ open, onClose, label, placeholder, query, onQuery, commands, onRun, instant, compact, empty, children }: Props) {
  const id = useId()
  const list = useList(open, commands.length, (i) => onRun(commands[i]))
  const { go } = list
  const [was, setWas] = useState(open)
  if (open !== was) { setWas(open); if (open) go(0) } // it stays in the page, so start at the top each time
  const active = commands.length ? `${id}-${commands[list.active].id}` : undefined
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.key === 'Home' || e.key === 'End') return
    const hot = e.altKey && commands.find((c) => c.hotkey && e.code === `Key${c.hotkey}`)
    if (hot) { e.preventDefault(); return onRun(hot) }
    if (e.key === 'Enter' && e.shiftKey) return
    if (e.key.startsWith('Arrow') && query.includes('\n')) return // several lines: the arrows move the caret
    if (!list.onKey(e) && e.key === 'Enter') e.preventDefault()
  }
  return (
    <Dialog open={open} onClose={onClose} label={label} className="au-command" instant={instant}>
      <div className="au-command-top"><Search size={17} aria-hidden="true" />
        <textarea data-autofocus rows={1} aria-label={label} aria-autocomplete="list" aria-controls={`${id}-list`} aria-activedescendant={active} placeholder={placeholder} value={query} onChange={(e) => { onQuery(e.target.value); go(0) }} onKeyDown={onKeyDown} />
        <kbd>Esc</kbd>
      </div>
      {children}
      <div ref={list.ref} className="au-list au-command-list" id={`${id}-list`} role="listbox" aria-label="Commands" tabIndex={0} aria-activedescendant={active} onKeyDown={(e) => list.onKey(e)}>
        {commands.map((c, i) => (
          <Fragment key={c.id}>
            {c.group !== commands[i - 1]?.group && <div className="au-list-head" role="presentation">{c.group}</div>}
            <div id={`${id}-${c.id}`} role="option" aria-selected={i === list.active} className="au-row" data-row="" onPointerMove={() => list.hover(i)} onClick={() => onRun(c)}>
              <c.icon size={17} aria-hidden="true" /><span className="au-row-text">{c.label}{!compact && c.hint && <small>{c.hint}</small>}</span>{c.hotkey && <kbd>Alt {c.hotkey}</kbd>}
            </div>
          </Fragment>
        ))}
      </div>
      {!commands.length && empty && <p className="au-none" role="status">{empty}</p>}
      <div className="au-command-foot" aria-hidden="true"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> run</span></div>
    </Dialog>
  )
}
