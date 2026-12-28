import { FileText, LayoutGrid, Network, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { createBoard, deleteBoard, listBoards, type BoardSummary } from './api'
import { EmptyState } from '../ui/EmptyState'
import { ErrorNote } from '../ui/ErrorNote'
import { deleteWithUndo } from '../ui/Toast'
import { BoardCard } from '../ui/BoardCard'
import { Button } from '../ui/Button'
import { SkeletonCards } from '../ui/Skeleton'

const KIND_FILL: Record<string, string> = { note: 'var(--raised)', scene: 'var(--accent-mid)', image: 'var(--line)', material: 'var(--line)', frame: 'transparent' }

/** A tiny map of a board: its blocks as rectangles, scaled to fit. */
function Preview({ blocks }: { blocks: BoardSummary['blocks'] }) {
  if (!blocks.length) return <span className="board-preview empty">Empty board</span>
  const minX = Math.min(...blocks.map((b) => b.x)), minY = Math.min(...blocks.map((b) => b.y))
  const maxX = Math.max(...blocks.map((b) => b.x + b.w)), maxY = Math.max(...blocks.map((b) => b.y + b.h))
  const pad = 40
  return (
    <svg className="board-preview" viewBox={`${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`} preserveAspectRatio="xMidYMid meet">
      {blocks.map((b) => <rect key={b.id} x={b.x} y={b.y} width={b.w} height={b.h} rx={14} fill={KIND_FILL[b.type] ?? 'var(--raised)'} stroke="var(--ink-2)" strokeOpacity={0.25} strokeWidth={4} />)}
    </svg>
  )
}

// this year goes without saying, and leaves the line room for the time
const when = (iso: string) => {
  const d = new Date(iso)
  return d.toLocaleString(undefined, { year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** Every board as a card with a little map of it. */
export function BoardsHome() {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => listBoards().then((b) => { setBoards(b); setError(null) }).catch((e) => setError(String(e.message ?? e))), [])
  useEffect(() => { void load() }, [load])
  const [pending, setPending] = useState(0)
  const [moving, setMoving] = useState(false)
  useEffect(() => {
    fetch('/api/board-migration').then((r) => (r.ok ? r.json() : { chats: 0 })).then((d) => setPending(d.chats)).catch(() => {})
  }, [])
  const bringIn = () => {
    setMoving(true)
    fetch('/api/board-migration', { method: 'POST' }).then((r) => r.json()).then(() => { setPending(0); void load() }).catch((e) => setError(String(e))).finally(() => setMoving(false))
  }
  const make = () => createBoard().then((b) => { location.hash = `#/board/${b.id}` }).catch((e) => setError(String(e.message ?? e)))
  return (
    <main className="boards-home">
      <header>
        <h1>Boards</h1>
        <div className="home-actions">
          <Button variant="primary" onClick={() => void make()}><Plus size={16} aria-hidden="true" /> New board</Button>
        </div>
      </header>
      {error && <ErrorNote message={error} onRetry={load} onDismiss={boards ? () => setError(null) : undefined} />}
      {pending > 0 && (
        <div className="migrate-banner">
          <span>{pending} chat{pending === 1 ? ' is' : 's are'} not on a board yet. Each becomes a board with its questions, answers, quizzes and visuals; the chats stay as they are.</span>
          <Button variant="primary" disabled={moving} aria-busy={moving} onClick={bringIn}>{moving ? 'Bringing them in…' : 'Bring them in'}</Button>
        </div>
      )}
      {boards?.length === 0 && <EmptyState icons={[FileText, LayoutGrid, Network]} title="No boards yet" action={<Button icon={Plus} onClick={() => void make()}>Start a board</Button>}>A board is a canvas for one topic: notes, visuals, quizzes and your files, laid out the way you think. You can also open any chat as a board.</EmptyState>}
      {boards === null && !error && <SkeletonCards count={3} className="boards-grid" />}
      <ul className="boards-grid">
        {boards?.map((b) => (
          <li key={b.id}>
            <BoardCard href={`#/board/${b.id}`} title={b.title} text={`${b.blocks.length} block${b.blocks.length === 1 ? '' : 's'}`} when={`Edited ${when(b.updated_at)}`} picture={<Preview blocks={b.blocks} />} />
            <button type="button" className="remove" aria-label={`Delete ${b.title}`}
              onClick={() => deleteWithUndo(`"${b.title}" deleted`, () => setBoards((all) => all?.filter((x) => x.id !== b.id) ?? null), () => void load(), () => deleteBoard(b.id))}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
