import { useCallback, useEffect, useState } from 'react'
import { Drawer } from '../ui/Dialog'
import { ErrorNote } from '../ui/ErrorNote'
import { SkeletonSwap } from '../ui/Skeleton'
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

  // keyed by the passage, so an answer never belongs to another one
  const load = useCallback(() => fetchPassage(source.chunk_id).then((p) => { setPassage(p); setError(null) }).catch((e) => setError(String(e))), [source.chunk_id])
  useEffect(() => { void load() }, [load])

  return (
    <div className="passage">
      <p className="where">
        {[source.heading_path, source.page !== null ? `page ${source.page}` : null]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {error ? <ErrorNote message={error} onRetry={load} /> : <SkeletonSwap loading={!passage} lines={6}>{passage && <div className="passage-text">{passage.text}</div>}</SkeletonSwap>}
    </div>
  )
}
