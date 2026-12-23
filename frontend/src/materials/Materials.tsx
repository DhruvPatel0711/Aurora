import { FileText, Library, Link as LinkIcon, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ACCEPT, asUpload, type useImports } from '../chat/imports'
import { attachDocument, deleteDocument, detachDocument, fetchChatDocuments, fetchDocuments, uploadToChat, type DocumentInfo } from '../chat/socket'
import { ErrorNote } from '../ui/ErrorNote'
import { FileDrop, UploadRows } from '../ui/FileDrop'
import { deleteWithUndo } from '../ui/Toast'
import { Button } from '../ui/Button'
import { Drawer } from '../ui/Dialog'

type Props = { conversationId: string | null; ensure: () => Promise<string>; onCount?: (n: number) => void; imports: ReturnType<typeof useImports> }
/**
 * The study materials of ONE conversation: what the tutor may read in this chat. Files are added
 * here (or taken from the library of everything uploaded before) and can be removed from the chat
 * without being deleted, or deleted from the library for good.
 */
export const Materials = ({ open, onClose, ...rest }: Props & { open: boolean; onClose: () => void }) => (
  <Drawer open={open} onClose={onClose} title="Materials for this chat" closeLabel="Close materials"><MaterialsList {...rest} /></Drawer>
)

function MaterialsList({ conversationId, ensure, onCount, imports }: Props) {
  const [docs, setDocs] = useState<DocumentInfo[]>([])
  const [library, setLibrary] = useState<DocumentInfo[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const latest = useRef(0) // answers can arrive out of order; only the newest request may update the lists

  const refresh = useCallback(async (forId?: string) => {
    const id = forId ?? conversationId
    const mine_ = ++latest.current
    try {
      const [mine, all] = await Promise.all([id ? fetchChatDocuments(id) : Promise.resolve([]), fetchDocuments()])
      if (mine_ !== latest.current) return
      setDocs(mine)
      setLibrary(all)
      onCount?.(mine.length)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [conversationId, onCount])

  // the page keeps the uploads, so they go on when this drawer closes
  const uploads = imports.items.filter((i) => i.chat === conversationId)
  const moved = uploads.map((i) => `${i.key}${i.state}`).join()
  useEffect(() => { void refresh() }, [refresh, moved])
  useEffect(() => {
    const timer = window.setInterval(() => { if (docs.some((d) => d.status === 'processing')) void refresh() }, 1500)
    return () => window.clearInterval(timer)
  }, [docs, refresh])
  const run = async (label: string, job: (id: string) => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      const id = await ensure()
      await job(id)
      await refresh(id) // the page's own id may not have caught up yet
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  const add = (files: File[]) => { setError(null); void imports.add(files).catch((e) => setError(e instanceof Error ? e.message : String(e))) }
  const mineIds = new Set(docs.map((d) => d.id))
  const others = library.filter((d) => !mineIds.has(d.id))
  const processing = docs.filter((d) => d.status === 'processing').length

  return (
    <div className="materials materials-panel">
      <p className="muted small-note">Only these are searched when you ask. Other chats cannot see them.</p>
      <FileDrop accept={ACCEPT} about="Documents, slides, sheets, pictures, audio or video, up to 50 MB each" onFiles={add} />
      <UploadRows uploads={uploads.map(asUpload)} onRemove={imports.dismiss} onRetry={(id) => void imports.retry(id)} />
      <form onSubmit={(e) => { e.preventDefault(); if (url.trim()) void run('Reading the page…', (id) => uploadToChat(id, url.trim())).then(() => setUrl('')) }} className="linkform">
        <LinkIcon size={14} aria-hidden="true" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="or paste a link…" aria-label="Web page address" />
      </form>
      {(busy || processing > 0) && (
        <p className="stage" role="status"><span className="spinner" aria-hidden="true" /> {busy ?? `Reading ${processing} file${processing > 1 ? 's' : ''}, splitting and indexing…`}</p>
      )}
      {error && <ErrorNote message={error} plain={error} onDismiss={() => setError(null)} />}

      <h3>In this chat · {docs.length}</h3>
      <ul aria-label="Materials in this chat">
        {docs.map((d) => (
          <li key={d.id}>
            <FileText size={14} aria-hidden="true" />
            <span className="doc-title" title={d.source}>{d.title}</span>
            <span className={`doc-status ${d.status}`} title={d.error ?? undefined}>{d.status === 'ready' ? `${d.n_chunks} parts` : d.status}</span>
            <button type="button" className="remove" aria-label={`Remove ${d.title} from this chat`} title="Remove from this chat (stays in the library)"
              onClick={() => conversationId && void run('Removing…', (id) => detachDocument(id, d.id))}>
              <X size={13} aria-hidden="true" />
            </button>
          </li>
        ))}
        {docs.length === 0 && <li className="muted">Nothing here yet. The tutor will answer from what it knows.</li>}
      </ul>

      {others.length > 0 && (
        <>
          <h3><Library size={14} aria-hidden="true" /> Library · {others.length}</h3>
          <ul aria-label="Library">
            {others.map((d) => (
              <li key={d.id}>
                <FileText size={14} aria-hidden="true" />
                <span className="doc-title" title={d.source}>{d.title}</span>
                <Button size="sm" onClick={() => void run('Adding…', (id) => attachDocument(id, d.id))}>Add</Button>
                <button type="button" className="remove" aria-label={`Delete ${d.title} for good`} title="Delete for good"
                  onClick={() => deleteWithUndo(`"${d.title}" deleted from every chat`, () => setLibrary((all) => all.filter((x) => x.id !== d.id)), () => void refresh(), () => deleteDocument(d.id))}>
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
