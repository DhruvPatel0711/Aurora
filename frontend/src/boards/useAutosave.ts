import { useEffect } from 'react'
import { saveBoard, StaleBoard } from './api'
import { useBoard } from './store'

const QUIET_MS = 800
const TIMER_MS = 10 * 60 * 1000 // a restore point every ten minutes of work
const lastPoint = new Map<string, number>()

let queue: Promise<unknown> = Promise.resolve()

/** Saves the board on screen. One save at a time: each takes the version the one before it was given. */
export function saveNow(): Promise<void> {
  const run = queue.then(async () => {
    const { info, doc, dirty } = useBoard.getState()
    if (!info || !dirty) return // the save before this one had everything
    const r = await saveBoard(info.id, info.version, doc, info.title)
    const now = useBoard.getState()
    if (now.info?.id === info.id) now.saved(r.version, doc, r.title, info.title)
  })
  queue = run.catch(() => {})
  return run
}

/** Saves the board a moment after it stops changing; a save that another tab overtook is reported. */
export function useAutosave() {
  const dirty = useBoard((s) => s.dirty)
  const doc = useBoard((s) => s.doc)
  const title = useBoard((s) => s.info?.title)
  useEffect(() => {
    if (!dirty) return
    const t = window.setTimeout(() => {
      const { info, doc: sent, setError } = useBoard.getState()
      if (!info) return
      saveNow()
        .then(() => {
          setError(null)
          const last = lastPoint.get(info.id)
          if (last === undefined) lastPoint.set(info.id, Date.now()) // start counting from the first save
          else if (Date.now() - last > TIMER_MS) {
            lastPoint.set(info.id, Date.now())
            void fetch(`/api/boards/${info.id}/snapshots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'timer', doc: sent }) })
          }
        })
        .catch((e) => setError(e instanceof StaleBoard ? e.message : `Not saved: ${e instanceof Error ? e.message : e}`))
    }, QUIET_MS)
    return () => window.clearTimeout(t)
  }, [dirty, doc, title])
}
