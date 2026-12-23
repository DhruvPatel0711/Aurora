import { Clapperboard, Frame, Image, MessageCircleQuestion, Library, Search, SquareDashed, StickyNote, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { CommandBar as Bar, type Command } from '../ui/CommandBar'
import { IconButton } from '../ui/IconButton'
import { withQuote } from '../ui/SelectionAsk'

export const COMMANDS: { name: string; label: string; hint: string; icon: LucideIcon }[] = [
  { name: 'note', label: 'Add a note', hint: '/note, then the words of the note', icon: StickyNote },
  { name: 'frame', label: 'Add a frame', hint: '/frame, around the selected blocks', icon: Frame },
  { name: 'visual', label: 'Add a visual', hint: '/visual', icon: Clapperboard },
  { name: 'picture', label: 'Add a picture', hint: '/picture', icon: Image },
  { name: 'material', label: 'Add a file from the library', hint: '/material', icon: Library },
  { name: 'find', label: 'Find a block', hint: '/find, then a word from it', icon: Search },
]

type Props = {
  open: boolean; instant?: boolean
  onAsk: (q: string) => Promise<boolean>; onClose: () => void; selected: number; busy: boolean; quote?: string | null; question?: string; onDropQuote?: () => void
  onCommand?: (name: string, arg: string) => void
  findBlocks?: (text: string) => { id: string; title: string; type: string }[]
  onJump?: (id: string) => void
}
/** The one place to ask, over the board: selected blocks are what the question is about. The question is always the
 *  first row, so Enter asks; "/" or an arrow key reaches the commands. */
export function CommandBar({ open, instant, onAsk, onClose, selected, busy, quote, question, onDropQuote, onCommand, findBlocks, onJump }: Props) {
  const [text, setText] = useState(question ?? '')
  const [failed, setFailed] = useState(false)
  const [was, setWas] = useState(open)
  if (open !== was) { setWas(open); if (open) { setText(question ?? ''); setFailed(false) } }

  const slash = !quote && text.startsWith('/') ? /^\/(\w*)(\s?)(.*)$/s.exec(text) : null
  const typed = slash?.[1] === 'scene' ? 'visual' : slash?.[1] // /scene still works
  const arg = slash?.[3].trim() ?? ''
  const row = (c: (typeof COMMANDS)[number]): Command => ({ id: c.name, label: arg && typed === c.name ? `${c.label}: ${arg}` : c.label, hint: c.hint, group: 'On the board', icon: c.icon })
  const about = selected > 0 ? `About the ${selected} selected block${selected === 1 ? '' : 's'}` : 'About what is in view'

  let rows: Command[]
  if (slash && typed === 'find' && slash[2]) {
    rows = (findBlocks?.(slash[3]) ?? []).map((b) => ({ id: `block-${b.id}`, label: b.title, hint: b.type, group: 'Blocks', icon: SquareDashed }))
  } else if (slash) {
    rows = COMMANDS.filter((c) => (slash[2] ? c.name === typed : c.name.startsWith(typed!))).map(row)
  } else {
    const q = text.trim().toLowerCase()
    rows = [
      { id: 'ask', label: busy ? 'Waiting for the answer' : q ? `Ask: ${text.trim()}` : quote ? 'Ask about the quote' : 'Ask the tutor', hint: about, group: 'Ask', icon: MessageCircleQuestion },
      ...(quote ? [] : COMMANDS).filter((c) => c.label.toLowerCase().includes(q)).map(row),
    ]
  }

  const run = async (c: Command) => {
    if (c.id.startsWith('block-')) return onJump?.(c.id.slice(6))
    if (c.id === 'find') return setText('/find ')
    if (c.id !== 'ask') return onCommand?.(c.id, arg)
    const q = quote ? withQuote(quote, text) : text.trim()
    if (!q || busy) return
    setFailed(false)
    if (!(await onAsk(q))) setFailed(true)
  }
  return (
    <Bar open={open} instant={instant} onClose={onClose} label="Ask the tutor" query={text} onQuery={setText} commands={rows} onRun={(c) => void run(c)}
      placeholder={quote ? 'What do you want to know about it?' : 'Ask anything, or / for commands'}
      empty={slash && typed === 'find' ? (arg ? 'No block has those words.' : 'Type a word from the block.') : 'No such command.'}>
      {quote && <div className="quote-chip"><span>{quote}</span><IconButton icon={X} size={14} label="Remove the quote" onClick={onDropQuote} /></div>}
      {failed && <p className="hint warn au-none" role="alert">Not connected to the tutor yet. Try again in a moment.</p>}
    </Bar>
  )
}
