import { createEmptyCard, FSRS, Rating, type Card as FsrsCard, type Grade } from 'ts-fsrs'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Markdown } from '../chat/Markdown'
import { ErrorNote } from '../ui/ErrorNote'
import { Button } from '../ui/Button'
import { FlipCard, Grades } from '../ui/Flashcard'
import { Progress } from '../ui/Progress'
import { SkeletonSwap } from '../ui/Skeleton'

type Due = { id: string; board_id: string; board_title: string; front: string; back: string; topic: string; state: Record<string, unknown> | null; due: string }

// shortcut: the deprecated FSRS class is the synchronous scheduler in ts-fsrs 6; switch to
// DefaultScheduler (async) if the class is removed
const scheduler = new FSRS({})
const GRADES: { grade: Grade; label: string; key: string }[] = [
  { grade: Rating.Again, label: 'Again', key: '1' },
  { grade: Rating.Hard, label: 'Hard', key: '2' },
  { grade: Rating.Good, label: 'Good', key: '3' },
  { grade: Rating.Easy, label: 'Easy', key: '4' },
]

function asCard(state: Record<string, unknown> | null): FsrsCard {
  if (!state) return createEmptyCard(new Date())
  return { ...(state as unknown as FsrsCard), due: new Date(String(state.due)), last_review: state.last_review ? new Date(String(state.last_review)) : undefined }
}

const inWords = (from: Date, to: Date) => {
  const mins = Math.round((to.getTime() - from.getTime()) / 60000)
  if (mins < 60) return `${Math.max(1, mins)} min`
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h`
  return `${Math.round(mins / 1440)} d`
}

/** Today's due cards across every board, scheduled with FSRS: recall first, then reveal and rate.
 *  Shown inside a chat when the learner says yes to the tutor's offer. */
export function ReviewDeck() {
  const [cards, setCards] = useState<Due[] | null>(null)
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unsaved, setUnsaved] = useState<{ id: string; next: FsrsCard }[]>([]) // ratings the server did not get
  const [done, setDone] = useState(0)
  const box = useRef<HTMLElement>(null)

  const load = useCallback(() => fetch('/api/review/due').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`review: ${r.status}`)))).then((all) => { setCards(all); setError(null) }).catch((e) => setError(String(e.message ?? e))), [])
  useEffect(() => { void load() }, [load])

  const card = cards?.[index]
  const now = useMemo(() => new Date(), [card?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const options = useMemo(() => (card ? GRADES.map((g) => ({ ...g, next: scheduler.next(asCard(card.state), now, g.grade) })) : []), [card, now])

  const save = async (r: (typeof unsaved)[number]) => {
    const ok = await fetch(`/api/review/${r.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: r.next, due: r.next.due.toISOString() }) }).then((x) => x.ok, () => false)
    setUnsaved((all) => [...all.filter((x) => x.id !== r.id), ...(ok ? [] : [r])])
  }
  const rate = (g: (typeof options)[number]) => {
    if (!card) return
    void save({ id: card.id, next: g.next.card })
    setDone((d) => d + 1)
    setShown(false)
    setIndex((i) => i + 1)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName) || t?.isContentEditable) return // typing in chat
      if (t?.closest?.('button, a, [role="button"]') && !box.current?.contains(t)) return // that control's own key
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShown(true) }
      else if (shown) { const o = options.find((x) => x.key === e.key); if (o) rate(o) }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  return (
    <section ref={box} className="review in-chat" aria-label="Review">
      {error && <ErrorNote message={error} onRetry={load} />}
      {unsaved.length > 0 && <ErrorNote message="review" plain={`${unsaved.length === 1 ? 'One rating was' : `${unsaved.length} ratings were`} not saved. Check that the app is running, then try again.`} onRetry={() => Promise.all(unsaved.map(save))} />}
      {cards === null && !error && <SkeletonSwap loading lines={5} />}
      {cards && !card && (
        <p className="hint" role="status">{done ? `Done: ${done} card${done === 1 ? '' : 's'} reviewed. Each comes back just before you would forget it.` : 'Nothing is due right now.'}</p>
      )}
      {card && (
        <section className="review-card" aria-label="Review card">
          <p className="muted review-meta">{card.board_title}{card.topic ? ` · ${card.topic}` : ''}</p>
          <div className="au-progress-row"><Progress label="Cards reviewed" value={index} max={cards!.length} /><small>{index + 1} of {cards!.length}</small></div>
          <FlipCard key={card.id} takeFocus={done > 0} flipped={shown} onFlip={() => setShown(!shown)} hint={<kbd>Space</kbd>} front={<Markdown text={card.front} />} back={<Markdown text={card.back} />} />
          <Grades label="How well did you remember it?" shown={shown} onGrade={(i) => rate(options[i])}
            grades={options.map((o) => ({ label: o.label, note: inWords(now, o.next.card.due), hotkey: o.key }))} />
        </section>
      )}
    </section>
  )
}

const ASKED = 'tutor-review-asked'

/** The tutor asks, at most once a day on a new chat, whether to go over what is due. Yes opens the deck here. */
export function ReviewOffer() {
  const [due, setDue] = useState(0)
  const [state, setState] = useState<'ask' | 'open' | 'closed'>('ask')
  useEffect(() => {
    if (localStorage.getItem(ASKED) === new Date().toDateString()) return
    fetch('/api/review/count').then((r) => (r.ok ? r.json() : { due: 0 })).then((d: { due: number }) => setDue(d.due)).catch(() => {})
  }, [])
  if (!due || state === 'closed') return null
  const answer = (yes: boolean) => { localStorage.setItem(ASKED, new Date().toDateString()); setState(yes ? 'open' : 'closed') }
  return (
    <div className="msg assistant review-offer">
      {state === 'ask' ? (
        <>
          <p>You have <strong>{due}</strong> question{due === 1 ? '' : 's'} due from earlier quizzes. A quick review first? It takes about {Math.max(1, Math.round(due / 3))} minute{due < 6 ? '' : 's'}.</p>
          <div className="card-actions">
            <Button variant="primary" onClick={() => answer(true)}>Yes, review</Button>
            <Button onClick={() => answer(false)}>Not now</Button>
          </div>
        </>
      ) : <ReviewDeck />}
    </div>
  )
}
