import { FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, Plus, Presentation, RotateCcw, Upload as UploadIcon, X, type LucideIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { Spinner } from './Button'
import { cx } from './cx'
import { IconButton } from './IconButton'
import { Progress } from './Progress'

/** One file on its way in. `part` is how much has been sent, from 0 to 1. `retry`: sending it again could work. */
export type Upload = { id: string; name: string; size?: number; state: 'waiting' | 'sending' | 'reading' | 'done' | 'failed'; part: number; why?: string; retry?: boolean }

const KINDS: [RegExp, LucideIcon][] = [
  [/\.(png|jpe?g|webp|gif)$/i, FileImage],
  [/\.(xlsx?|csv)$/i, FileSpreadsheet],
  [/\.(pptx?|key)$/i, Presentation],
  [/\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i, FileAudio],
  [/\.(mp4|mov|mkv|avi|webm)$/i, FileVideo],
]
export const iconFor = (name: string) => KINDS.find(([re]) => re.test(name))?.[1] ?? FileText
export const fileSize = (n?: number) => (n === undefined ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

const said = (u: Upload) => ({ waiting: 'Waiting', sending: `${Math.round(u.part * 100)}%`, reading: 'Reading…', done: '✓ Added', failed: `✕ ${u.why ?? 'The connection dropped.'}` })[u.state]

/** The files on their way, each with its state, and Retry where that can help. */
export function UploadRows({ uploads, label = 'Uploads', onRemove, onRetry }: { uploads: Upload[]; label?: string; onRemove: (id: string) => void; onRetry: (id: string) => void }) {
  const done = uploads.filter((u) => u.state === 'done').length
  const failed = uploads.filter((u) => u.state === 'failed').length
  if (!uploads.length) return null
  return (
    <div className="au-uploads">
      {uploads.length > 1 && <div className="au-progress-row"><Progress label="Files added" value={done} max={uploads.length} /><small>{done} of {uploads.length} added{failed > 0 && `, ${failed} failed`}</small></div>}
      <ul aria-label={label}>{uploads.map((u) => {
        const Icon = iconFor(u.name)
        return (
          <li key={u.id} data-state={u.state}>
            <Icon size={18} aria-hidden="true" />
            <div><span title={u.name}>{u.name}</span><small role={u.state === 'failed' ? 'alert' : undefined}>{u.size !== undefined && `${fileSize(u.size)} · `}{said(u)}</small>{u.state === 'sending' && <Progress label={`Adding ${u.name}`} value={Math.round(u.part * 100)} max={100} />}</div>
            {(u.state === 'sending' || u.state === 'reading') && <Spinner />}
            {u.state === 'failed' && u.retry && <IconButton label={`Try ${u.name} again`} icon={RotateCcw} onClick={() => onRetry(u.id)} />}
            {u.state !== 'reading' && <IconButton label={`Remove ${u.name} from this list`} icon={X} onClick={() => onRemove(u.id)} />}
          </li>
        )
      })}</ul>
    </div>
  )
}

/** A place to drop files or choose them. The page that uses it does the sending. */
export function FileDrop({ accept, about, quiet, onFiles }: { accept: string[]; about: string; quiet?: boolean; onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const take = (files: FileList | null) => { if (files?.length) onFiles([...files]) }
  return (
    <>
      <button type="button" className={cx('au-drop', quiet && 'quiet')} data-over={over || undefined} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}>
        <span className="au-drop-icon">{quiet ? <Plus size={18} aria-hidden="true" /> : <UploadIcon size={18} aria-hidden="true" />}</span><strong>{over ? 'Let go to add' : quiet ? 'Add files' : 'Drop files here, or choose them'}</strong><small>{about}</small>
      </button>
      <input ref={input} type="file" multiple hidden accept={accept.join(',')} onChange={(e) => { take(e.target.files); e.target.value = '' }} />
    </>
  )
}
