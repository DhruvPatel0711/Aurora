import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { matching, PickList } from '../ui/PickField'
import { useList } from '../ui/popup'
import { fetchDocuments, type DocumentInfo } from './socket'

/** "@word" at the end of the text: the query for the material picker, or null. */
export const mentionAt = (text: string): string | null => /(?:^|\s)@([^\s@]*)$/.exec(text)?.[1] ?? null

/** The list that opens on "@": your ready files, filtered by what follows the @. The text box keeps the focus and
 *  hands its keys to `onKey` first (true when used); arrow keys, Enter and Tab pick. */
export function useMaterialPicker(query: string | null, exclude: string[], onPick: (d: DocumentInfo) => void) {
  const id = useId()
  const open = query !== null
  const [docs, setDocs] = useState<DocumentInfo[] | null>(null)
  useEffect(() => { if (open) fetchDocuments().then(setDocs).catch(() => setDocs([])) }, [open])
  const ready = (docs ?? []).filter((d) => d.status === 'ready' && !exclude.includes(d.id))
  const items = open ? matching(ready.map((d) => ({ id: d.id, name: d.title, kind: d.kind })), query) : []
  const pick = (i: number) => { const d = ready.find((x) => x.id === items[i]?.id); if (d) onPick(d) }
  const list = useList(open, items.length, pick)
  const [was, setWas] = useState(query)
  if (query !== was) { setWas(query); list.go(0) } // other words, another list: start at its top
  return {
    active: items.length ? `${id}-${list.active}` : undefined,
    listId: open ? id : undefined,
    onKey: (e: KeyboardEvent) => {
      if (!open || !items.length || e.nativeEvent.isComposing || e.key === 'Home' || e.key === 'End') return false
      if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); pick(list.active); return true }
      return list.onKey(e)
    },
    popup: open && (
      <div className="au-pop full up" data-open="">
        <PickList id={id} label="Your files" items={items} list={list} onPick={pick} />
        {!items.length && <p className="au-none" role="status">{docs === null ? 'Loading your files…' : docs.length ? 'No file matches.' : 'No files yet. Add some from the + menu.'}</p>}
      </div>
    ),
  }
}
