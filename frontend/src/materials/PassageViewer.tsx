import { useEffect, useState } from 'react'
import { Drawer } from '../ui/Dialog'
import { fetchPassage, type Passage, type Source } from '../chat/socket'

/** The place in a file that an answer points to. */
export function PassageViewer({ source, onClose }: { source: Source | null; onClose: () => void }) {
  const [last, setLast] = useState(source) // keeps its words while it leaves
  if (source && source !== last) setLast(source)
  return (
    <Drawer open={!!source} onClose={onClose} title={last ? `[${last.n}] ${last.title}` : 'Source'} closeLabel="Close source">
      {last && <PassageText key={last.chunk_id} source={last} />}
    </Drawer>
  )
}

function PassageText({ source }: { source: Source }) {
  const [passage, setPassage] = useState<Passage | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchPassage(source.chunk_id)
      .then((p) => !cancelled && setPassage(p))
      .catch((e) => !cancelled && setError(String(e)))
    return () => {
      cancelled = true
    }
  }, [source.chunk_id])

  return (
    <div className="passage">
      <p className="where">
        {[source.heading_path, source.page !== null ? `page ${source.page}` : null]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {error && <p className="error small">{error}</p>}
      {!passage && !error && <p className="muted">Loading…</p>}
      {passage && <div className="passage-text">{passage.text}</div>}
    </div>
  )
}
