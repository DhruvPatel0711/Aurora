import { FileText, FileVideo, Presentation, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { deleteDocument, type DocumentInfo } from '../chat/socket'
import { EmptyState } from '../ui/EmptyState'
import { ErrorNote } from '../ui/ErrorNote'
import { ExpandableTable } from '../ui/ExpandableTable'
import { SkeletonSwap } from '../ui/Skeleton'
import { deleteWithUndo } from '../ui/Toast'
import type { Column } from '../ui/useSorted'

type Item = DocumentInfo & { chats: { id: string; title: string }[] }
type Line = { id: string; title: string; kind: string; parts: number; chats: number }

const STATE = { ready: '', processing: 'Reading…', failed: '✕ Failed' }

/** Everything the tutor can read, across all chats, and which chats use each file. */
export function Library() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => fetch('/api/library').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`library: ${r.status}`)))).then((all) => { setItems(all); setError(null) }).catch((e) => setError(String(e))), [])
  useEffect(() => { void load() }, [load])

  const byId = new Map(items?.map((d) => [d.id, d]))
  const columns: Column<Line>[] = [
    { key: 'title', label: 'Name', format: (v) => <span className="library-name" title={String(v)}>{v}</span> },
    { key: 'kind', label: 'Kind', wide: true },
    { key: 'parts', label: 'Parts', format: (v, r) => STATE[byId.get(r.id)!.status] || v },
    { key: 'chats', label: 'Chats', wide: true },
  ]
  const remove = (r: Line) => deleteWithUndo(`"${r.title}" deleted from every chat`, () => setItems((all) => all?.filter((x) => x.id !== r.id) ?? null), () => void load(), () => deleteDocument(r.id))

  return (
    <main className="library profile">
      <h1>Materials library</h1>
      <p className="hint">Everything you have uploaded. A chat only reads the files added to it; open a row to see which chats use it. Deleting here removes the file from every chat for good.</p>
      {error && <ErrorNote message={error} onRetry={load} onDismiss={items ? () => setError(null) : undefined} />}
      {!(error && !items) && (
        <SkeletonSwap loading={items === null} lines={6}>
          {items?.length === 0 && <EmptyState icons={[Presentation, FileText, FileVideo]} title="Nothing here yet" action={<a className="au-btn outline" href="#/">Go to a chat</a>}>Drop a document, slides, a spreadsheet, a recording or a picture into any chat. The tutor reads it and can cite it; everything you add is listed here.</EmptyState>}
          {!!items?.length && (
            <ExpandableTable caption="Materials" size={10} columns={columns} rowId={(r) => r.id}
              rows={items.map((d) => ({ id: d.id, title: d.title, kind: d.kind, parts: d.n_chunks, chats: d.chats.length }))}
              words={(r) => `${r.title} ${r.kind}`}
              action={(r) => <button type="button" className="remove" aria-label={`Delete ${r.title} for good`} title="Delete for good" onClick={() => remove(r)}><Trash2 size={15} aria-hidden="true" /></button>}
              detail={(r) => {
                const d = byId.get(r.id)!
                return (
                  <>
                    <p className="muted">{d.kind} · {STATE[d.status] || `${d.n_chunks} part${d.n_chunks === 1 ? '' : 's'}`}{d.source !== d.title && ` · ${d.source}`}</p>
                    {d.error && <p className="library-error">{d.error}</p>}
                    {d.chats.length ? <><p>Used by:</p><ul className="library-chats">{d.chats.map((c) => <li key={c.id}><a href={`#/c/${c.id}`}>{c.title}</a></li>)}</ul></> : <p>Not used by any chat.</p>}
                  </>
                )
              }} />
          )}
        </SkeletonSwap>
      )}
    </main>
  )
}
