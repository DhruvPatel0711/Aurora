import { ArrowLeft, ArrowRight, ArrowUp, Check, ChevronRight, Copy, FileText, Image, MessageSquare, Mic, PanelLeft, Paperclip, PencilRuler, Plus, RotateCcw, Search, Square, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import { Progress } from '../src/ui/Progress'
import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Button, cx, IconButton, Segmented, Spinner, useDismiss, useFocusNext, useList } from './controls'
import { ChatList, type ChatGroup } from '../src/ui/ChatList'
import { Chips } from '../src/ui/Chips'
import { NumberedLines, ready } from '../src/ui/FollowUps'
import { Menu } from '../src/ui/Menu'
import { matching, PickList } from '../src/ui/PickField'
import { QuizOptions } from '../src/ui/QuizOptions'

// Chosen components live in src/ui; this file shows them with sample data and keeps the ones that were not picked.
export { Chain } from '../src/ui/Chain'

/** The app's rows are links; here a press only tells the demo which chat it was. */
const inDemo = (onOpen: (id: string) => void) => (e: MouseEvent) => {
  const a = (e.target as HTMLElement).closest('a')
  if (a) { e.preventDefault(); onOpen(a.hash.slice(6)) }
}
const byDay = <C extends { id: string; title: string; day: string }>(chats: C[]): ChatGroup[] => [...new Set(chats.map((c) => c.day))].map((day) => ({ label: day, chats: chats.filter((c) => c.day === day).map((c) => ({ ...c, href: `#chat-${c.id}` })) }))

/* ---------- sidebar: chats by day, search, live status, folds to a rail ---------- */
export type Chat = { id: string; title: string; day: string; state?: 'answering' | 'new' }
export function ChatSidebar({ chats, active, onOpen, onNew }: { chats: Chat[]; active: string; onOpen: (id: string) => void; onNew: () => void }) {
  const [rail, setRail] = useState(false)
  const [query, setQuery] = useState('')
  const found = chats.filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <nav className="au-side" aria-label="Chats" data-rail={rail || undefined}>
      <div className="au-side-top">
        {!rail && <strong>Aurora</strong>}
        <IconButton label={rail ? 'Expand the menu' : 'Collapse the menu'} icon={PanelLeft} aria-expanded={!rail} onClick={() => setRail(!rail)} />
      </div>
      <button type="button" className="au-side-row" title="New chat" aria-label="New chat" onClick={onNew}><Plus size={16} aria-hidden="true" />{!rail && <span>New chat</span>}</button>
      {rail ? (
        <button type="button" className="au-side-row" title="Show chats" aria-label="Show chats" onClick={() => setRail(false)}><MessageSquare size={16} aria-hidden="true" /></button>
      ) : (
        <>
          <label className="au-side-row au-search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search chats" placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <div className="au-side-list" onClick={inDemo(onOpen)}>
            <ChatList groups={byDay(found)} active={active} />
            {!found.length && <p className="au-none">{query ? `No chat matches “${query}”.` : 'Your chats will appear here.'}</p>}
          </div>
        </>
      )}
    </nav>
  )
}

/* ---------- conversation list: a plain card, pinned chats first in their group ---------- */
export type Conversation = { id: string; title: string; day: string; pinned?: boolean }
export function ConversationList({ chats, active, onOpen, onPin }: { chats: Conversation[]; active: string; onOpen: (id: string) => void; onPin: (id: string) => void }) {
  return (
    <nav className="au-card" aria-label="Conversations" onClick={inDemo(onOpen)}>
      <ChatList icons groups={byDay(chats).map((g) => ({ ...g, chats: g.chats.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)) }))} active={active} onPin={onPin} />
      {!chats.length && <p className="au-none">Your chats will appear here.</p>}
    </nav>
  )
}

/* ---------- message box, with starters under it when they are given ---------- */
export function Composer({ onSend, onStop, starters }: { onSend: (text: string) => void; onStop?: () => void; starters?: { label: string; text: string }[] }) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const [depth, setDepth] = useState<'short' | 'deep'>('short')
  const [listening, setListening] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const send = () => { if (onStop || !text.trim()) return; onSend(text.trim()); setText(''); setFiles([]); area.current?.focus() }
  const add = (name: string) => () => setFiles((f) => (f.includes(name) ? f : [...f, name]))
  const start = (s: string) => { setText(s); area.current?.focus() }
  return (<>
    <form className="au-composer" onSubmit={(e) => { e.preventDefault(); send() }}>
      {files.length > 0 && <ul className="au-files">{files.map((f) => <li key={f}><Paperclip size={13} aria-hidden="true" />{f}<button type="button" aria-label={`Remove ${f}`} onClick={() => setFiles(files.filter((x) => x !== f))}>×</button></li>)}</ul>}
      <textarea ref={area} rows={1} aria-label="Message" placeholder={listening ? 'Listening…' : 'What would you like to understand?'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      <div className="au-composer-row">
        <Menu label="Add" side="top" className="au-btn au-round" trigger={<Plus size={17} aria-hidden="true" />} items={[
          { label: 'Add a file', icon: FileText, hotkey: 'F', onPick: add('lecture-04.pdf') },
          { label: 'Add an image', icon: Image, hotkey: 'I', onPick: add('whiteboard.png') },
          { label: 'Draw a sketch', icon: PencilRuler, hotkey: 'S', onPick: add('Sketch 1') },
        ]} />
        <Segmented label="Answer length" value={depth} onChange={setDepth} options={[{ id: 'short', label: 'Short' }, { id: 'deep', label: 'In depth' }]} />
        <span className="au-grow" />
        <IconButton label={listening ? 'Stop listening' : 'Speak'} icon={listening ? Square : Mic} className={cx('au-round', listening && 'au-live')} aria-pressed={listening} onClick={() => setListening(!listening)} />
        {onStop
          ? <button key="stop" type="button" className="au-btn primary au-round" aria-label="Stop the answer" title="Stop the answer" onClick={(e) => { if (e.detail < 2) { onStop(); area.current?.focus() } }}><Square size={14} fill="currentColor" aria-hidden="true" /></button>
          : <button key="send" type="submit" className="au-btn primary au-round" aria-label="Send" disabled={!text.trim()}><ArrowUp size={17} aria-hidden="true" /></button>}
      </div>
    </form>
    {starters && <Chips centre label="Ways to start" chips={starters.map((s) => ({ label: s.label, onPick: () => start(s.text) }))} />}
  </>)
}

/* ---------- name a file after an @: the list opens over the field, which keeps the focus ---------- */
export function MentionField({ label, placeholder, noun, items }: { label: string; placeholder: string; noun: string; items: { name: string; kind?: string }[] }) {
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const query = /@([^@]*)$/.exec(text)?.[1]
  const found = query === undefined ? [] : matching(items.map((f) => ({ ...f, id: f.name })), query)
  const shown = open && query !== undefined && query.length < 40
  const pick = (i: number) => { setText(`${text.slice(0, text.lastIndexOf('@'))}${found[i].name} `); setOpen(false) }
  const list = useList(shown, found.length, pick)
  const box = useDismiss(shown, () => setOpen(false))
  const onKeyDown = (e: KeyboardEvent) => {
    if (!shown || e.key === 'Home' || e.key === 'End') return
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false) } else list.onKey(e)
  }
  return (
    <div className="au-field au-anchor" {...box}>
      <label htmlFor={id}>{label}</label>
      <input id={id} className="au-input" role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={shown} aria-controls={`${id}-list`} aria-activedescendant={shown && found.length ? `${id}-list-${list.active}` : undefined} placeholder={placeholder} value={text} onChange={(e) => { setText(e.target.value); setOpen(true); list.go(0) }} onKeyDown={onKeyDown} />
      <div className="au-pop full" data-open={shown || undefined}>
        <PickList id={`${id}-list`} label={label} items={found} list={list} onPick={pick} />
        {!found.length && <p className="au-none" role="status">No {noun} has that name.</p>}
      </div>
    </div>
  )
}

/* ---------- messages ---------- */
export const Bubble = ({ children }: { children: ReactNode }) => <div className="au-bubble-user">{children}</div>
export function Answer({ text, onRetry, reasons }: { text: string; onRetry?: () => void; /** Asks what went wrong after a thumbs down. */ reasons?: string[] }) {
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState<'up' | 'down' | null>(null)
  const [why, setWhy] = useState<string[]>([])
  const [asking, setAsking] = useState(false)
  const down = useRef<HTMLButtonElement>(null)
  const bad = () => { const on = vote !== 'down'; setVote(on ? 'down' : null); setAsking(on && !!reasons); setWhy([]) }
  const close = () => { setAsking(false); down.current?.focus() }
  const copy = async () => {
    try { await navigator.clipboard.writeText(text) } catch { return }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="au-answer">
      <p>{text}</p>
      <div className="au-actions">
        <button type="button" className="au-icon" aria-label={copied ? 'Copied' : 'Copy'} title="Copy" onClick={copy}><span className="au-swap" data-on={copied || undefined}><Copy size={15} aria-hidden="true" /><Check size={15} aria-hidden="true" /></span></button>
        <IconButton label="Good answer" icon={ThumbsUp} size={15} aria-pressed={vote === 'up'} onClick={() => { setVote(vote === 'up' ? null : 'up'); setAsking(false) }} />
        <button ref={down} type="button" className="au-icon" aria-label="Bad answer" title="Bad answer" aria-pressed={vote === 'down'} onClick={bad}><ThumbsDown size={15} aria-hidden="true" /></button>
        <IconButton label="Try again" icon={RotateCcw} size={15} onClick={onRetry} />
        <span className="au-thanks" role="status" data-on={vote && !asking ? '' : undefined}>{vote && !asking && 'Thanks for the feedback'}</span>
      </div>
      {reasons && (
        <div className="au-ask-why" data-open={asking || undefined}><div className="au-fold" inert={!asking}><div>
          <div className="au-why-box" role="group" aria-label="What went wrong?" onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
            <div className="au-why-head"><strong>What went wrong?</strong><IconButton label="Close" icon={X} onClick={close} /></div>
            <Chips label="Reasons" chips={reasons.map((r) => ({ label: r, pressed: why.includes(r), onPick: () => setWhy(why.includes(r) ? why.filter((x) => x !== r) : [...why, r]) }))} />
            <div className="au-end"><Button variant="primary" size="sm" disabled={!why.length} onClick={close}>Send</Button></div>
          </div>
        </div></div></div>
      )}
    </div>
  )
}

/* ---------- activity: one line that opens to show the steps ---------- */
export function Activity({ steps, working, seconds }: { steps: { title: string; detail: string }[]; working?: boolean; seconds: number }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="au-activity" data-open={open || undefined}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {working ? <Spinner /> : <ChevronRight className="chev" size={15} aria-hidden="true" />}{working ? 'Working on it' : `Worked for ${seconds.toFixed(1)} s`}
      </button>
      <div className="au-fold" id={id} inert={!open}><div><ol>{steps.map((s) => <li key={s.title}>{s.title}<small>{s.detail}</small></li>)}</ol></div></div>
    </div>
  )
}

const answers = (options: string[], picked: number[], own: string) => [...picked].sort().map((i) => options[i] ?? own.trim())

/* ---------- approval card: a few short questions before the work starts ---------- */
export type Approval = { ask: string; options: string[]; many?: boolean }
export function ApprovalCard({ questions, onDone }: { questions: Approval[]; onDone?: (answers: string[][]) => void }) {
  const name = useId()
  const blank = () => questions.map(() => ({ picked: [] as number[], own: '' }))
  const [at, setAt] = useState(0)
  const [all, setAll] = useState(blank)
  const q = questions[at]
  const box = useFocusNext(at)
  if (!q) return <div ref={box} className="au-card au-follow"><p role="status"><strong>✓ Sent</strong></p><ul className="au-sent">{questions.map((x, i) => <li key={x.ask}><small>{x.ask}</small>{answers(x.options, all[i].picked, all[i].own).join(', ')}</li>)}</ul><div className="au-end"><Button size="sm" icon={RotateCcw} onClick={() => { setAll(blank()); setAt(0) }}>Answer again</Button></div></div>
  const ok = ready(all[at].picked, all[at].own, q.options.length)
  const next = () => { if (!ok) return; if (at === questions.length - 1) onDone?.(questions.map((x, i) => answers(x.options, all[i].picked, all[i].own))); setAt(at + 1) }
  return (
    <form ref={box} className="au-card au-follow" onSubmit={(e) => { e.preventDefault(); next() }}>
      <fieldset key={at}><legend>{q.ask}{q.many && <small>Choose any number</small>}</legend><NumberedLines name={`${name}${at}`} options={q.options} many={q.many} {...all[at]} ownLabel="Something else" onChange={(picked, own) => setAll(all.map((a, i) => (i === at ? { picked, own } : a)))} /></fieldset>
      <div className="au-pager"><IconButton label="Previous question" icon={ArrowLeft} disabled={at === 0} onClick={() => setAt(at - 1)} />
        <span className="au-dots" role="img" aria-label={`Question ${at + 1} of ${questions.length}`}>{questions.map((x, i) => <i key={x.ask} data-on={i === at || undefined} />)}</span>
        <span className="au-grow" /><Button type="submit" variant="primary" size="sm" disabled={!ok}>{at === questions.length - 1 ? 'Send' : 'Next'}</Button></div>
    </form>
  )
}

/* ---------- quiz: answer with A, B, C, D or the pointer; the answer is marked at once ---------- */
export type Question = { ask: string; options: string[]; right: number; why: string }
export function Quiz({ questions }: { questions: Question[] }) {
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<number>()
  const [score, setScore] = useState(0)
  const q = questions[at]
  const box = useFocusNext(at)
  const restart = () => { setAt(0); setScore(0); setPicked(undefined) }
  if (!q) return <div ref={box} className="au-card au-quiz"><h3>{score} of {questions.length} right</h3><p className="au-soft">{score === questions.length ? 'You have this. Try a harder set next.' : 'Look at the ones you missed, then try again.'}</p><div className="au-end"><Button icon={RotateCcw} onClick={restart}>Start again</Button></div></div>
  const done = picked !== undefined
  return (
    <div ref={box} className="au-card au-quiz">
      <div className="au-progress-row"><Progress label="Questions" value={at + (done ? 1 : 0)} max={questions.length} /><small>{at + 1} of {questions.length}</small></div>
      <strong>{q.ask}</strong>
      <QuizOptions label={q.ask} options={q.options} picked={picked} right={q.right} onPick={(i) => { setPicked(i); if (i === q.right) setScore(score + 1) }} />
      <p className="au-why" role="status">{done && `${picked === q.right ? 'Correct.' : 'Not quite.'} ${q.why}`}</p>
      <div className="au-end"><Button variant="primary" disabled={!done} onClick={() => { setAt(at + 1); setPicked(undefined) }}>Next<ArrowRight size={16} aria-hidden="true" /></Button></div>
    </div>
  )
}
