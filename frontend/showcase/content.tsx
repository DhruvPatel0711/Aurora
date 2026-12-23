import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, ArrowUpRight, Captions, ChevronRight, CircleAlert, CircleCheck, FileAudio, FileImage, FileText, Pause, Play, Plus, RotateCcw, Search, TriangleAlert, Upload, X, type LucideIcon } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Progress } from './chat'
import { Button, cx, IconButton, Rolling, Select, Spinner, type Option } from './controls'

const vars = (v: Record<string, string | number>) => v as CSSProperties
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/* ---------- lesson player ---------- */
const SPEEDS = [1, 1.25, 1.5, 2]
function usePlay(length: number) {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setT((x) => Math.min(length, x + 0.1 * speed)), 100)
    return () => clearInterval(timer)
  }, [playing, speed, length])
  if (playing && t >= length) setPlaying(false)
  return {
    t,
    play: (
      <button type="button" className="au-btn primary au-round" aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (t >= length) setT(0); setPlaying(!playing) }}>
        <span className="au-swap" data-on={playing || undefined}><Play size={17} fill="currentColor" aria-hidden="true" /><Pause size={17} fill="currentColor" aria-hidden="true" /></span>
      </button>
    ),
    line: (label: string) => <div className="au-slider au-grow" style={vars({ '--at': t / length })}><div className="au-track"><input type="range" aria-label={label} min={0} max={length} step={0.1} value={t} aria-valuetext={`${clock(t)} of ${clock(length)}`} onChange={(e) => setT(Number(e.target.value))} /></div></div>,
    speed: <button type="button" className="au-btn ghost sm" aria-label={`Speed: ${speed} times`} onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>{speed}×</button>,
  }
}
export function PlayerBar({ steps, length }: { steps: string[]; length: number }) {
  const { t, play, line, speed } = usePlay(length)
  const [words, setWords] = useState(true)
  const step = Math.min(steps.length - 1, Math.floor((t / length) * steps.length))
  return (
    <div className="au-player-wrap">
      {words && <p><small>Step {step + 1} of {steps.length}</small>{steps[step]}</p>}
      <div className="au-player" role="group" aria-label="Lesson controls">
        {play}<time>{clock(t)}</time>{line('Position in the lesson')}<time>-{clock(length - t)}</time>{speed}
        <IconButton label="Captions" icon={Captions} size={18} aria-pressed={words} onClick={() => setWords(!words)} />
      </div>
    </div>
  )
}

/** Reads an answer out and marks the sentence being read. A sentence takes time by its length. */
export function AnswerPlayer({ title, sentences, length }: { title: string; sentences: string[]; length: number }) {
  const { t, play, line, speed } = usePlay(length)
  const total = sentences.join('').length
  const ends = sentences.map((_, i) => (sentences.slice(0, i + 1).join('').length / total) * length)
  const now = t > 0 && t < length ? ends.findIndex((end) => t < end) : -1
  return (
    <div className="au-card au-player-wrap">
      <h3>{title}</h3>
      <div className="au-player bare" role="group" aria-label={title}>{play}{line('Position in the answer')}<time>{clock(t)} / {clock(length)}</time>{speed}</div>
      <p>{sentences.map((s, i) => <Fragment key={s}><span className="au-said" aria-current={i === now || undefined}>{s}</span> </Fragment>)}</p>
    </div>
  )
}

/* ---------- metric card: the line can be scrubbed by pointer, touch or arrow keys ---------- */
export function MetricCard({ title, icon: Icon, points, labels, format }: { title: string; icon: LucideIcon; points: number[]; labels: string[]; format: (n: number) => string }) {
  const last = points.length - 1
  const [at, setAt] = useState(last)
  const low = Math.min(...points)
  const high = Math.max(...points)
  const y = (n: number) => 92 - ((n - low) / (high - low || 1)) * 80
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${(i / last) * 100} ${y(p)}`).join('')
  const change = Math.round(((points[at] - points[0]) / points[0]) * 100)
  const scrub = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(Math.min(last, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * last))))
  }
  return (
    <div className="au-card au-metric">
      <div className="au-metric-head"><Icon size={16} aria-hidden="true" /><h3>{title}</h3><small>{labels[at]}</small></div>
      <div className="au-metric-value"><Rolling text={format(points[at])} /><span className={cx('au-chip', change < 0 ? 'bad' : change > 0 && 'good')}>{change > 0 ? '↑' : change < 0 ? '↓' : '='} {Math.abs(change)}% {change < 0 ? 'down' : change > 0 ? 'up' : 'same'}</span></div>
      <div className="au-spark" onPointerMove={scrub} onPointerLeave={() => setAt(last)} style={vars({ '--x': at / last, '--y': y(points[at]) / 100 })}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="area" d={`${line}L100 100L0 100Z`} /><path className="line" d={line} /></svg>
        <span className="au-dot" aria-hidden="true" />
        <input type="range" min={0} max={last} value={at} aria-label={`${title}, by day`} aria-valuetext={`${labels[at]}: ${format(points[at])}`} onChange={(e) => setAt(Number(e.target.value))} />
      </div>
      <div className="au-metric-foot"><small>{labels[0]}</small><small>{labels[last]}</small></div>
    </div>
  )
}

/** Two numbers side by side: one with a bar, one with counted marks. */
export type Half = { label: string; value: number; of: number; change?: number; foot: [string, string] }
export function DualMetric({ title, periods }: { title: string; periods: (Option & { left: Half; right: Half })[] }) {
  const [id, setId] = useState(periods[0].id)
  const { left, right } = periods.find((p) => p.id === id)!
  const MARKS = 24
  const half = (h: Half, bar: ReactNode) => (
    <div><div className="au-metric-value"><Rolling text={h.value.toLocaleString('en')} />{h.change !== undefined && <span className={cx('au-chip', h.change < 0 ? 'bad' : 'good')}>{h.change < 0 ? '↓' : '↑'} {Math.abs(h.change)}% {h.change < 0 ? 'down' : 'up'}</span>}</div>
      <p>{h.label}</p>{bar}<small>{h.foot[0]}</small><p>{h.foot[1]}</p></div>
  )
  return (
    <div className="au-card au-dual">
      <div className="au-dual-head"><h3>{title}</h3><Select label="Period" options={periods} value={id} onChange={setId} /></div>
      <div className="au-dual-halves">
        {half(left, <Progress label={left.label} value={left.value} max={left.of} />)}
        {half(right, <div className="au-ticks" role="progressbar" aria-label={right.label} aria-valuemin={0} aria-valuemax={right.of} aria-valuenow={right.value}>{Array.from({ length: MARKS }, (_, i) => <i key={i} data-on={i < Math.round((right.value / right.of) * MARKS) || undefined} />)}</div>)}
      </div>
    </div>
  )
}

/* ---------- table ---------- */
export type Column<R> = { key: keyof R & string; label: string; format?: (v: R[keyof R]) => string }
type Row = Record<string, string | number>
type TableProps<R> = { caption: string; note: string; columns: Column<R>[]; rows: R[] }
function useSorted<R extends Row>(columns: Column<R>[], rows: R[], onSort?: () => void) {
  const [sort, setSort] = useState<{ key: string; down: boolean }>({ key: columns[1].key, down: true })
  const sorted = [...rows].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key]
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * (sort.down ? -1 : 1)
  })
  const heads = columns.map((c) => {
    const on = sort.key === c.key
    const Icon = !on ? ArrowUpDown : sort.down ? ArrowDown : ArrowUp
    return <th key={c.key} scope="col" className={typeof rows[0]?.[c.key] === 'number' ? 'num' : undefined} aria-sort={on ? (sort.down ? 'descending' : 'ascending') : 'none'}><button type="button" onClick={() => { setSort({ key: c.key, down: on ? !sort.down : true }); onSort?.() }}>{c.label}<Icon size={13} aria-hidden="true" /></button></th>
  })
  const cells = (r: R) => columns.map((c) => <td key={c.key} className={typeof r[c.key] === 'number' ? 'num' : undefined}>{c.format ? c.format(r[c.key]) : r[c.key]}</td>)
  return { sorted, heads, cells }
}
export function DataTable<R extends Row>({ caption, note, columns, rows }: TableProps<R>) {
  const { sorted, heads, cells } = useSorted(columns, rows)
  return (
    <div className="au-table" tabIndex={0} role="region" aria-label={caption}>
      <table>
        <caption>{caption}<small>{note}</small></caption>
        <thead><tr>{heads}</tr></thead>
        <tbody>
          {sorted.map((r) => <tr key={String(r[columns[0].key])}>{cells(r)}</tr>)}
          {!rows.length && <tr><td colSpan={columns.length} className="au-none">Nothing to show yet.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

/** Search, pages, and rows that open. The first column names the row, so it must be unique. */
export function ExpandableTable<R extends Row>({ caption, note, columns, rows, detail, size = 5 }: TableProps<R> & { detail: (r: R) => ReactNode; size?: number }) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string[]>([])
  const found = rows.filter((r) => Object.values(r).join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const { sorted, heads, cells } = useSorted(columns, found, () => setPage(0))
  const pages = Math.max(1, Math.ceil(found.length / size))
  const at = Math.min(page, pages - 1)
  return (
    <div className="au-bigtable">
      <label className="au-find search"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Search" aria-label={`Search: ${caption}`} value={query} onChange={(e) => { setQuery(e.target.value); setPage(0) }} /></label>
      <div className="au-table" tabIndex={0} role="region" aria-label={caption}>
        <table>
          <caption>{caption}<small>{note}</small></caption>
          <thead><tr><th scope="col"><span className="au-sr">Open</span></th>{heads}</tr></thead>
          <tbody>
            {sorted.slice(at * size, (at + 1) * size).map((r) => {
              const name = String(r[columns[0].key])
              const on = open.includes(name)
              return (
                <Fragment key={name}>
                  <tr><td className="au-open" data-open={on || undefined}><button type="button" className="au-icon" aria-expanded={on} aria-label={`Details: ${name}`} onClick={() => setOpen(on ? open.filter((x) => x !== name) : [...open, name])}><ChevronRight className="chev" size={16} aria-hidden="true" /></button></td>{cells(r)}</tr>
                  {on && <tr className="au-detail"><td /><td colSpan={columns.length}><div>{detail(r)}</div></td></tr>}
                </Fragment>
              )
            })}
            {!found.length && <tr><td colSpan={columns.length + 1} className="au-none">{query ? `Nothing matches “${query}”.` : 'Nothing to show yet.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <nav className="au-pager" aria-label={`Pages: ${caption}`}><small id={id} role="status">{found.length ? `${at * size + 1} to ${Math.min(found.length, (at + 1) * size)} of ${found.length}` : '0 rows'}</small><span className="au-grow" />
        <IconButton label="Previous page" icon={ArrowLeft} disabled={at === 0} onClick={() => setPage(at - 1)} />
        {Array.from({ length: pages }, (_, i) => <button key={i} type="button" className="au-page" aria-label={`Page ${i + 1}`} aria-current={i === at ? 'page' : undefined} onClick={() => setPage(i)}>{i + 1}</button>)}
        <IconButton label="Next page" icon={ArrowRight} disabled={at === pages - 1} onClick={() => setPage(at + 1)} /></nav>
    </div>
  )
}

/* ---------- board card ---------- */
export const BoardRow = ({ title, when, icon: Icon, href }: { title: string; when: string; icon: LucideIcon; href: string }) => (
  <a className="au-boardrow" href={href}><span className="au-tile" aria-hidden="true"><Icon size={18} /></span><span className="au-row-text">{title}<small>{when}</small></span><ArrowUpRight size={16} aria-hidden="true" /></a>
)
export function BoardCard({ title, text, when, picture, href }: { title: string; text: string; when: string; picture: ReactNode; href: string }) {
  return (
    <a className="au-board" href={href}>
      <div className="au-board-pic" aria-hidden="true">{picture}</div>
      <div className="au-board-text"><h3>{title}</h3><p>{text}</p><small>{when}<span>Open<ArrowRight size={14} aria-hidden="true" /></span></small></div>
    </a>
  )
}

/* ---------- flashcards ---------- */
const GRADES = ['Again', 'Hard', 'Good', 'Easy']
export function Flashcards({ cards }: { cards: { front: string; back: string }[] }) {
  const [at, setAt] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const card = cards[at]
  const flip = useRef<HTMLButtonElement>(null)
  if (!card) return <div className="au-flash"><div className="au-card au-flash-done"><h3>All {cards.length} cards reviewed</h3><Button icon={RotateCcw} onClick={() => setAt(0)}>Review again</Button></div></div>
  return (
    <div className="au-flash">
      <div className="au-progress-row"><Progress label="Cards reviewed" value={at} max={cards.length} /><small>{at + 1} of {cards.length}</small></div>
      <button key={at} ref={flip} type="button" className="au-flip" data-flipped={flipped || undefined} onClick={() => setFlipped(!flipped)}>
        <span className="face" aria-hidden={flipped}><small>Question</small>{card.front}<small>Press to see the answer</small></span>
        <span className="face back" aria-hidden={!flipped}><small>Answer</small>{card.back}<small>Press to see the question</small></span>
      </button>
      <div className="au-grades" role="group" aria-label="How well did you know it?" data-on={flipped || undefined} inert={!flipped}>
        {GRADES.map((g) => <Button key={g} onClick={() => { setAt(at + 1); setFlipped(false); flip.current?.focus() }}>{g}</Button>)}
      </div>
    </div>
  )
}

/** Leans towards the mouse, and turns over when pressed. */
export function TiltCard({ icon: Icon, front, back }: { icon: LucideIcon; front: string; back: string }) {
  const [flipped, setFlipped] = useState(false)
  const lean = (e: PointerEvent<HTMLElement>, on: boolean) => {
    const r = e.currentTarget.getBoundingClientRect()
    const from = (at: number, size: number) => (on && e.pointerType === 'mouse' ? at / size - 0.5 : 0)
    e.currentTarget.style.setProperty('--ry', `${from(e.clientX - r.left, r.width) * 16}deg`)
    e.currentTarget.style.setProperty('--rx', `${from(e.clientY - r.top, r.height) * -16}deg`)
  }
  return (
    <button type="button" className="au-flip tilt" data-flipped={flipped || undefined} onClick={() => setFlipped(!flipped)} onPointerMove={(e) => lean(e, true)} onPointerLeave={(e) => lean(e, false)}>
      <span className="au-lean"><span className="face" aria-hidden={flipped}><Icon size={26} aria-hidden="true" />{front}</span><span className="face back" aria-hidden={!flipped}>{back}</span></span>
    </button>
  )
}

/* ---------- empty, error, loading ---------- */
/** Ghost rows drift past until they are paused. */
export function MarqueeEmpty({ icon: Icon, title, text, actions }: { icon: LucideIcon; title: string; text: string; actions: ReactNode }) {
  const [paused, setPaused] = useState(false)
  return (
    <div className="au-empty drift" data-paused={paused || undefined}>
      <IconButton className="au-hold" label={paused ? 'Play the animation' : 'Pause the animation'} icon={paused ? Play : Pause} size={14} onClick={() => setPaused(!paused)} />
      <div className="au-ghosts" aria-hidden="true"><div>{Array.from({ length: 8 }, (_, i) => <span key={i}><Icon size={16} /><i /></span>)}</div></div>
      <h3>{title}</h3><p>{text}</p><div className="au-empty-actions">{actions}</div>
    </div>
  )
}
const TONES = { bad: CircleAlert, warn: TriangleAlert, good: CircleCheck }
/** One line. The words must say what happened: the colour only repeats it. */
export function Alert({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  const Icon = TONES[tone]
  return <div className={`au-alert ${tone}`} role={tone === 'bad' ? 'alert' : 'status'}><Icon size={18} aria-hidden="true" /><span>{children}</span></div>
}
export const SkeletonCard = () => (
  <div className="au-card au-bonecard" role="status"><span className="au-sr">Loading</span><b className="round" /><div><b /><b /></div><b /><b /><b /><b className="block" /></div>
)
export function EmptyState({ icons, title, text, action }: { icons: [LucideIcon, LucideIcon, LucideIcon]; title: string; text: string; action: ReactNode }) {
  return (
    <div className="au-empty">
      <div className="au-fan" aria-hidden="true">{icons.map((Icon, i) => <span key={i}><Icon size={20} /></span>)}</div>
      <h3>{title}</h3><p>{text}</p>{action}
    </div>
  )
}
export function ErrorCard({ title, text, detail, onRetry, onDismiss }: { title: string; text: string; detail: string; onRetry: () => Promise<void>; onDismiss: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="au-card au-error" role="alert">
      <TriangleAlert size={18} aria-hidden="true" />
      <div><h3>{title}</h3><p>{text}</p><details><summary>Details</summary><code>{detail}</code></details>
        <Button variant="soft" icon={RotateCcw} loading={busy} onClick={() => { setBusy(true); void onRetry().finally(() => setBusy(false)) }}>{busy ? 'Trying again' : 'Try again'}</Button></div>
      <IconButton label="Dismiss" icon={X} onClick={onDismiss} />
    </div>
  )
}
/** The skeleton and the content share one space, so nothing jumps when the content arrives. */
export function SkeletonSwap({ loading, lines, children }: { loading: boolean; lines: number; children: ReactNode }) {
  return (
    <div className="au-swapbox" data-loading={loading || undefined} aria-busy={loading}>
      <div className="real" inert={loading}>{children}</div>
      <div className="bones" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} />)}</div>
      <span className="au-sr" role="status">{loading ? 'Loading' : 'Loaded'}</span>
    </div>
  )
}

/* ---------- file drop ---------- */
export type Upload = { id: string; name: string; size: number; state: 'waiting' | 'sending' | 'done' | 'failed'; part: number; why?: string }
const MB = 1024 * 1024
const sizeText = (n: number) => (n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const kindOf = (name: string) => (/\.(png|jpe?g|webp|gif)$/i.test(name) ? FileImage : /\.(mp3|wav|m4a)$/i.test(name) ? FileAudio : FileText)

/** Shows uploads; the page that uses it does the sending. */
export function FileDrop({ uploads, accept, maxMb, onAdd, onRemove, onRetry, quiet }: { quiet?: boolean; uploads: Upload[]; accept: string[]; maxMb: number; onAdd: (u: Upload[]) => void; onRemove: (id: string) => void; onRetry: (id: string) => void }) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const take = (files: FileList | null) => onAdd([...(files ?? [])].map((f) => {
    const why = !accept.some((a) => f.name.toLowerCase().endsWith(a)) ? 'This kind of file is not supported.' : f.size > maxMb * MB ? `Larger than ${maxMb} MB.` : undefined
    return { id: crypto.randomUUID?.() ?? `${f.name}-${Math.random()}`, name: f.name, size: f.size, state: why ? 'failed' : 'waiting', part: 0, why }
  }))
  const done = uploads.filter((u) => u.state === 'done').length
  const failed = uploads.filter((u) => u.state === 'failed').length
  return (
    <div className="au-drop-wrap">
      <button type="button" className={cx('au-drop', quiet && 'quiet')} data-over={over || undefined} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}>
        <span className="au-drop-icon">{quiet ? <Plus size={18} aria-hidden="true" /> : <Upload size={18} aria-hidden="true" />}</span><strong>{over ? 'Let go to add' : quiet ? 'Add files' : 'Drop files here, or choose them'}</strong><small>{accept.map((a) => a.slice(1).toUpperCase()).join(', ')}, up to {maxMb} MB each</small>
      </button>
      <input ref={input} type="file" multiple hidden accept={accept.join(',')} onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      {uploads.length > 0 && <><div className="au-progress-row"><Progress label="Files added" value={done} max={uploads.length} /><small>{done} of {uploads.length} added{failed > 0 && `, ${failed} failed`}</small></div>
        <ul>{uploads.map((u) => {
          const Icon = kindOf(u.name)
          return (
            <li key={u.id} data-state={u.state}>
              <Icon size={18} aria-hidden="true" />
              <div><span title={u.name}>{u.name}</span><small>{sizeText(u.size)} · {{ waiting: 'Waiting', sending: `${Math.round(u.part * 100)}%`, done: '✓ Added', failed: `✕ ${u.why ?? 'The connection dropped.'}` }[u.state]}</small>{u.state === 'sending' && <Progress label={`Adding ${u.name}`} value={Math.round(u.part * 100)} max={100} />}</div>
              {u.state === 'sending' && <Spinner />}
              {u.state === 'failed' && !u.why && <IconButton label={`Try ${u.name} again`} icon={RotateCcw} onClick={() => onRetry(u.id)} />}
              <IconButton label={`Remove ${u.name}`} icon={X} onClick={() => onRemove(u.id)} />
            </li>
          )
        })}</ul></>}
    </div>
  )
}
