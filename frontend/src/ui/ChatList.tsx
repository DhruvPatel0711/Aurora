import { MessageSquare, Pin } from 'lucide-react'
import { Spinner } from './Button'
import { IconButton } from './IconButton'

export type ChatRow = { id: string; title: string; href: string; pinned?: boolean; state?: 'answering' | 'new' }
export type ChatGroup = { label: string; chats: ChatRow[] }
/** Chats by day, each a link, with its live state and a pin. */
export function ChatList({ groups, active, onPin, icons }: { groups: ChatGroup[]; active: string | null; onPin?: (id: string, pinned: boolean) => void; icons?: boolean }) {
  return groups.map((g) => (
    <section key={g.label} className="au-talks" role="group" aria-label={g.label}>
      <h2>{g.label === 'Pinned' && <Pin size={12} aria-hidden="true" />}{g.label}</h2>
      <ul>
        {g.chats.map((c) => (
          <li key={c.id} data-on={c.id === active || undefined}>
            <a className="au-side-row" href={c.href} title={c.title} aria-current={c.id === active ? 'page' : undefined}>
              {icons && <MessageSquare size={15} aria-hidden="true" />}
              <span>{c.title}</span>
              {c.state === 'answering' && <span className="au-state" role="status" aria-label="Answering"><Spinner /></span>}
              {c.state === 'new' && <span className="au-state dot" role="img" aria-label="New answer" />}
            </a>
            {onPin && <IconButton icon={Pin} size={14} id={`pin-${c.id}`} label={`Pin ${c.title}`} title={c.pinned ? 'Unpin' : 'Pin to the top'} aria-pressed={!!c.pinned}
              onClick={() => { onPin(c.id, !c.pinned); setTimeout(() => document.getElementById(`pin-${c.id}`)?.focus({ preventScroll: true })) /* the row moves to another group, and moving drops focus */ }} />}
          </li>
        ))}
      </ul>
    </section>
  ))
}
