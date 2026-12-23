// Files dropped into a chat or a board: each is uploaded to the chat's materials and read in the
// background; the learner sees each file's state and, if it cannot be read, why.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Upload } from '../ui/FileDrop'
import { deleteDocument, fetchChatDocuments, type DocumentInfo } from './socket'

export type Import = {
  key: string; name: string; size?: number; progress?: number
  state: 'waiting' | 'uploading' | 'reading' | 'ready' | 'failed'
  detail?: string; doc?: DocumentInfo
  chat?: string // the conversation it goes to
  retry?: boolean // it failed, and sending the same file again could work
}

/** What the app can read: the server's list (backend/app/rag/parse.py). */
export const ACCEPT = '.pdf .docx .pptx .txt .md .html .htm .xlsx .xls .csv .json .xml .epub .rtf .mp3 .wav .m4a .ogg .flac .aac .opus .mp4 .mov .mkv .avi .webm .png .jpg .jpeg .webp .gif'.split(' ')
const MAX_MB = 50
const TOO_LARGE = `It is larger than ${MAX_MB} MB.`

const SHOWN = { waiting: 'waiting', uploading: 'sending', reading: 'reading', ready: 'done', failed: 'failed' } as const
/** The same file as a row of the upload list. */
export const asUpload = (i: Import): Upload => ({ id: i.key, name: i.name, size: i.size, state: SHOWN[i.state], part: (i.progress ?? 0) / 100, why: i.detail, retry: i.retry })

/** The server will say the same about this file every time. */
class Refused extends Error {}

/** Pictures the vision model can look at straight away (the rest are read into materials). */
export const isPicture = (f: File) => /^image\/(jpeg|png|webp)$/.test(f.type)

/** XHR rather than fetch: only XHR reports how much of the file has gone up. */
function upload(conversationId: string, file: File, onProgress: (percent: number) => void, onStart: (xhr: XMLHttpRequest) => void): Promise<DocumentInfo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    onStart(xhr)
    xhr.open('POST', `/api/conversations/${conversationId}/documents`)
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)) }
    xhr.onerror = () => reject(new Error('The upload did not reach the app. Check that it is running.'))
    xhr.onabort = () => reject(new Error('Stopped.'))
    xhr.onload = () => {
      let body: { detail?: unknown } | null = null
      try { body = JSON.parse(xhr.responseText) } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as DocumentInfo)
      const detail = body?.detail
      const why = xhr.status === 413 ? TOO_LARGE : typeof detail === 'string' ? detail : `Upload failed (${xhr.status}).`
      reject([413, 415, 422].includes(xhr.status) ? new Refused(why) : new Error(why))
    }
    const form = new FormData()
    form.set('file', file)
    xhr.send(form)
  })
}

const plain = (error: string | null | undefined) =>
  !error ? 'It could not be read.' : /^[A-Z][a-zA-Z]+Error:/.test(error) ? 'It could not be read (the file may be damaged or protected).' : `${error[0].toUpperCase()}${error.slice(1)}.`

export function useImports(ensureConversation: () => Promise<string>, onReady?: (doc: DocumentInfo) => void) {
  const [items, setItems] = useState<Import[]>([])
  const now = useRef(items)
  useEffect(() => { now.current = items }, [items])
  const jobs = useRef(new Map<string, { chat: string; file: File; xhr?: XMLHttpRequest }>()) // kept until dismissed, for Retry
  const set = (key: string, patch: Partial<Import>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch } : i)))

  const send = useCallback(async (key: string) => {
    const job = jobs.current.get(key)
    if (!job) return // dismissed while it waited
    set(key, { state: 'uploading', progress: undefined, detail: undefined, doc: undefined, retry: undefined })
    try {
      const doc = await upload(job.chat, job.file, (progress) => set(key, { progress }), (xhr) => { job.xhr = xhr })
      set(key, { state: 'reading', doc })
    } catch (e) {
      set(key, { state: 'failed', detail: e instanceof Error ? e.message : String(e), retry: !(e instanceof Refused) })
    }
  }, [])

  const add = useCallback(async (files: File[]) => {
    const chat = await ensureConversation()
    const added = files.map((file): Import => {
      const key = crypto.randomUUID()
      const big = file.size > MAX_MB * 1024 * 1024
      if (!big) jobs.current.set(key, { chat, file })
      return { key, chat, name: file.name, size: file.size, state: big ? 'failed' : 'waiting', detail: big ? TOO_LARGE : undefined }
    })
    setItems((all) => [...all, ...added])
    for (const i of added) await send(i.key)
  }, [ensureConversation, send])

  /** Sends the same file to the same chat again. What the failed try left on the server goes first. */
  const retry = async (key: string) => {
    const old = items.find((i) => i.key === key)
    if (old?.state !== 'failed' || !old.retry) return
    set(key, { state: 'waiting', detail: undefined, retry: undefined })
    if (old.doc) await deleteDocument(old.doc.id).catch(() => {})
    await send(key)
  }

  const dismiss = (key: string) => {
    const job = jobs.current.get(key)
    jobs.current.delete(key)
    job?.xhr?.abort() // does nothing once the file has arrived
    setItems((all) => all.filter((i) => i.key !== key))
  }

  // follow the files being read until each is ready or has failed
  const reading = items.some((i) => i.state === 'reading')
  useEffect(() => {
    if (!reading) return
    const look = async () => {
      const open = now.current.filter((i) => i.state === 'reading')
      for (const chat of new Set(open.map((i) => i.chat!))) {
        const docs = await fetchChatDocuments(chat).catch(() => null)
        if (!docs) continue
        for (const i of open.filter((x) => x.chat === chat)) {
          const d = docs.find((x) => x.id === i.doc?.id)
          if (d?.status === 'processing' || now.current.find((x) => x.key === i.key)?.state !== 'reading') continue
          if (!d) dismiss(i.key) // taken out of the chat while it was read
          else if (d.status === 'ready') { set(i.key, { state: 'ready', doc: d, detail: `${d.n_chunks} part${d.n_chunks === 1 ? '' : 's'}` }); onReady?.(d) }
          else set(i.key, { state: 'failed', doc: d, detail: plain(d.error), retry: true })
        }
      }
    }
    const timer = window.setInterval(() => void look(), 1500)
    return () => window.clearInterval(timer)
  }, [reading, onReady])

  return { items, add, retry, dismiss }
}
