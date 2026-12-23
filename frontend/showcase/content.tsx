import { ArrowUpRight, Captions, CircleAlert, CircleCheck, Pause, Play, RotateCcw, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type PointerEvent, type ReactNode } from 'react'
import { AnswerPlayer as Reading } from '../src/ui/AnswerPlayer'
import { DualMetric as Dual, Level, MetricHalf } from '../src/ui/DualMetric'
import { FlipCard, Grades } from '../src/ui/Flashcard'
import { PlayButton } from '../src/ui/PlayButton'
import { Progress } from '../src/ui/Progress'
import { Slider } from '../src/ui/Slider'
import { useSorted, type Column, type Row } from '../src/ui/useSorted'
import { Button, IconButton, Select, useFocusNext, type Option } from './controls'

// Chosen parts live in src/ui; this file feeds them samples and keeps the ones that were not picked.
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
    play: <PlayButton playing={playing} onClick={() => { if (t >= length) setT(0); setPlaying(!playing) }} />,
    line: (label: string) => <Slider aria-label={label} min={0} max={length} step={0.1} value={t} aria-valuetext={`${clock(t)} of ${clock(length)}`} onChange={(e) => setT(Number(e.target.value))} />,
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

/** The app's player, with a sample timer in place of a voice. A sentence takes time by its length. */
export function AnswerPlayer({ title, sentences, length }: { title: string; sentences: string[]; length: number }) {
  const { t, play, line, speed } = usePlay(length)
  const total = sentences.join('').length
  const ends = sentences.map((_, i) => (sentences.slice(0, i + 1).join('').length / total) * length)
  const now = t > 0 && t < length ? ends.findIndex((end) => t < end) : -1
  return (
    <div className="au-card au-player-wrap">
      <h3>{title}</h3>
      <Reading title={title} sentences={sentences} now={now} controls={<>{play}{line('Position in the answer')}<time>{clock(t)} / {clock(length)}</time>{speed}</>} />
    </div>
  )
}

/** Two numbers side by side: one with a bar, one with counted marks. */
export type Half = { label: string; value: number; of: number; change?: number; foot: [string, string] }
export function DualMetric({ title, periods }: { title: string; periods: (Option & { left: Half; right: Half })[] }) {
  const [id, setId] = useState(periods[0].id)
  const { left, right } = periods.find((p) => p.id === id)!
  const half = (h: Half, marks?: boolean) => (
    <MetricHalf value={h.value.toLocaleString('en')} label={h.label} chip={h.change !== undefined && <span className={`au-chip ${h.change < 0 ? 'bad' : 'good'}`}>{h.change < 0 ? '↓' : '↑'} {Math.abs(h.change)}% {h.change < 0 ? 'down' : 'up'}</span>}
      bar={<Level share={h.value / h.of} marks={marks} role="progressbar" aria-label={h.label} aria-valuemin={0} aria-valuemax={h.of} aria-valuenow={h.value} />}><small>{h.foot[0]}</small><p>{h.foot[1]}</p></MetricHalf>
  )
  return <Dual head={<><h3>{title}</h3><Select label="Period" options={periods} value={id} onChange={setId} /></>}>{half(left)}{half(right, true)}</Dual>
}

/* ---------- table ---------- */
type TableProps<R> = { caption: string; note: string; columns: Column<R>[]; rows: R[] }
export function DataTable<R extends Row>({ caption, note, columns, rows }: TableProps<R>) {
  const { sorted, heads, cells } = useSorted(columns, rows, { key: columns[1].key, down: true })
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

/* ---------- board card ---------- */
export const BoardRow = ({ title, when, icon: Icon, href }: { title: string; when: string; icon: LucideIcon; href: string }) => (
  <a className="au-boardrow" href={href}><span className="au-tile" aria-hidden="true"><Icon size={18} /></span><span className="au-row-text">{title}<small>{when}</small></span><ArrowUpRight size={16} aria-hidden="true" /></a>
)

/* ---------- flashcards ---------- */
const GRADES = ['Again', 'Hard', 'Good', 'Easy']
export function Flashcards({ cards }: { cards: { front: string; back: string }[] }) {
  const [at, setAt] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const card = cards[at]
  const box = useFocusNext(at)
  if (!card) return <div ref={box} className="au-flash"><div className="au-card au-flash-done"><h3>All {cards.length} cards reviewed</h3><Button icon={RotateCcw} onClick={() => setAt(0)}>Review again</Button></div></div>
  return (
    <div ref={box} className="au-flash">
      <div className="au-progress-row"><Progress label="Cards reviewed" value={at} max={cards.length} /><small>{at + 1} of {cards.length}</small></div>
      <FlipCard key={at} front={card.front} back={card.back} flipped={flipped} onFlip={() => setFlipped(!flipped)} />
      <Grades label="How well did you know it?" grades={GRADES.map((label) => ({ label }))} shown={flipped} onGrade={() => { setAt(at + 1); setFlipped(false) }} />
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
