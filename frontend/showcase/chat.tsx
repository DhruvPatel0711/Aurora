import { ArrowLeft, ArrowRight, ArrowUp, ChevronDown, CornerDownLeft, Check, ChevronRight, Copy, FileText, Image, MessageSquare, Mic, PanelLeft, Paperclip, PencilRuler, Pin, Plus, RotateCcw, Search, Square, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { Button, cx, IconButton, Segmented, Spinner, useDismiss, useFocusNext, useList } from './controls'
import { Menu } from '../src/ui/Menu'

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
          <label className="au-side-row search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search chats" placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <div className="au-side-list">
            {[...new Set(found.map((c) => c.day))].map((day) => (
              <section key={day} role="group" aria-label={day}>
                <h4>{day === 'Pinned' && <Pin size={12} aria-hidden="true" />}{day}</h4>
                {found.filter((c) => c.day === day).map((c) => (
                  <button key={c.id} type="button" className="au-side-row" title={c.title} aria-current={c.id === active ? 'page' : undefined} onClick={() => onOpen(c.id)}>
                    <span>{c.title}</span>
                    {c.state === 'answering' && <span className="au-state" role="img" aria-label="Answering"><Spinner /></span>}
                    {c.state === 'new' && <span className="au-state dot" role="img" aria-label="New answer" />}
                  </button>
                ))}
              </section>
            ))}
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
    <nav className="au-card au-talks" aria-label="Conversations">
      {[...new Set(chats.map((c) => c.day))].map((day) => (
        <section key={day} role="group" aria-label={day}><h4>{day}</h4>
          <ul>{chats.filter((c) => c.day === day).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)).map((c) => (
            <li key={c.id} data-on={c.id === active || undefined}>
              <button type="button" className="au-side-row" title={c.title} aria-current={c.id === active ? 'page' : undefined} onClick={() => onOpen(c.id)}><MessageSquare size={15} aria-hidden="true" /><span>{c.title}</span></button>
              <IconButton label={`Pin ${c.title}`} icon={Pin} size={14} aria-pressed={!!c.pinned} onClick={(e) => { const b = e.currentTarget; onPin(c.id); setTimeout(() => b.focus({ preventScroll: true })) /* the row may move, and moving drops focus */ }} />
            </li>
          ))}</ul>
        </section>
      ))}
      {!chats.length && <p className="au-none">Your chats will appear here.</p>}
    </nav>
  )
}

/* ---------- message box, with starters under it when they are given ---------- */
export function Composer({ onSend, starters }: { onSend: (text: string) => void; starters?: { label: string; text: string }[] }) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const [depth, setDepth] = useState<'short' | 'deep'>('short')
  const [listening, setListening] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const send = () => { if (!text.trim()) return; onSend(text.trim()); setText(''); setFiles([]); area.current?.focus() }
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
        <IconButton label={listening ? 'Stop listening' : 'Speak'} icon={listening ? Square : Mic} className={cx('au-round', listening && 'live')} aria-pressed={listening} onClick={() => setListening(!listening)} />
        <button type="submit" className="au-btn primary au-round" aria-label="Send" disabled={!text.trim()}><ArrowUp size={17} aria-hidden="true" /></button>
      </div>
    </form>
    {starters && <div className="au-chips centre" role="group" aria-label="Ways to start">{starters.map((s) => <button key={s.label} type="button" onClick={() => start(s.text)}>{s.label}</button>)}</div>}
  </>)
}

/* ---------- pick from a list by typing: after an @, or (`whole`) with the whole field ---------- */
export function PickField({ label, placeholder, noun, items, whole }: { label: string; placeholder: string; noun: string; items: { name: string; kind?: string }[]; whole?: boolean }) {
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const picked = whole && items.some((f) => f.name === text) // open again on the full list
  const query = whole ? (picked ? '' : text.trim().toLowerCase()) : /@([^@]*)$/.exec(text)?.[1].toLowerCase()
  const found = query === undefined ? [] : items.filter((f) => f.name.toLowerCase().includes(query))
  const shown = open && query !== undefined && query.length < 40
  const pick = (i: number) => { setText(whole ? found[i].name : `${text.slice(0, text.lastIndexOf('@'))}${found[i].name} `); setOpen(false) }
  const list = useList(shown, found.length, pick)
  const box = useDismiss(shown, () => setOpen(false))
  const show = () => { if (!whole || shown) return; list.go(Math.max(0, found.findIndex((f) => f.name === text))); setOpen(true) }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!shown) { if (whole && e.key === 'ArrowDown') { e.preventDefault(); show() } return }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false) } else list.onKey(e)
  }
  return (
    <div className="au-field au-anchor" {...box}>
      <label htmlFor={id}>{label}</label>
      <input id={id} className="au-input" role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={shown} aria-controls={`${id}-list`} aria-activedescendant={shown && found.length ? `${id}-${list.active}` : undefined} placeholder={placeholder} value={text} onClick={show} onChange={(e) => { setText(e.target.value); setOpen(true); list.go(0) }} onKeyDown={onKeyDown} />
      <div className="au-pop full" data-open={shown || undefined}>
        <div ref={list.ref} className="au-list" id={`${id}-list`} role="listbox" aria-label={label}>
          {found.map((f, i) => <div key={f.name} id={`${id}-${i}`} role="option" aria-selected={i === list.active} className="au-row" data-row="" onPointerMove={() => list.hover(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(i)}>{f.kind && <FileText size={16} aria-hidden="true" />}<span className="au-row-text">{f.name}</span>{f.kind && <small>{f.kind}</small>}</div>)}
        </div>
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
            <div className="au-chips">{reasons.map((r) => <button key={r} type="button" aria-pressed={why.includes(r)} onClick={() => setWhy(why.includes(r) ? why.filter((x) => x !== r) : [...why, r])}>{r}</button>)}</div>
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

/* ---------- chain: the steps in the open, with a wave over the one being worked on ---------- */
const Wave = ({ text }: { text: string }) => <span className="au-wave"><span className="au-sr">{text}</span><span aria-hidden="true">{[...text].map((c, i) => <i key={i} style={{ '--k': i } as CSSProperties}>{c}</i>)}</span></span>
/** `at` is the step being worked on; `steps.length` when all are done. */
export function Chain({ steps, at }: { steps: { title: string; detail: string }[]; at: number }) {
  const [open, setOpen] = useState(true)
  const id = useId()
  const done = at >= steps.length
  return (
    <div className="au-activity" data-open={open || undefined}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{done ? `Thought it through in ${steps.length} steps` : <Wave text="Thinking it through" />}<ChevronDown className="turn" size={15} aria-hidden="true" /></button>
      <div className="au-fold" id={id} inert={!open}><div><ol className="au-chain">{steps.map((s, i) => (
        <li key={s.title} data-state={i < at ? 'done' : i === at ? 'now' : 'next'}>
          <span className="au-chain-mark">{i < at ? <Check size={13} role="img" aria-label="Done" /> : <span aria-hidden="true">{i + 1}</span>}</span>
          <div>{i === at ? <Wave text={s.title} /> : s.title}{i <= at && <small>{s.detail}</small>}</div>
        </li>
      ))}</ol></div></div>
      <p className="au-chain-end" role="status">{done && 'Answer ready'}</p>
    </div>
  )
}

/* ---------- suggestions ---------- */
export function Suggestions({ options, onPick }: { options: string[]; onPick: (s: string) => void }) {
  return <div className="au-chips" role="group" aria-label="Suggestions">{options.map((s) => <button key={s} type="button" onClick={() => onPick(s)}>{s}</button>)}</div>
}

/* ---------- numbered rows: press the number, or the arrow keys; the last row takes your own words ---------- */
type Lines = { name: string; options: string[]; many?: boolean; picked: number[]; own: string; ownLabel: string; onChange: (picked: number[], own: string) => void }
function NumberedLines({ name, options, many, picked, own, ownLabel, onChange }: Lines) {
  const last = options.length
  const field = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const toggle = (i: number) => {
    onChange(many ? (picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i]) : [i], own)
    if (i === last && !picked.includes(i)) setTimeout(() => field.current?.focus())
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const i = Number(e.key) - 1
    if (e.target === field.current || e.ctrlKey || e.metaKey || e.altKey || !(i >= 0 && i <= last)) return
    e.preventDefault()
    toggle(i)
    if (i < last) box.current?.querySelectorAll<HTMLInputElement>('.au-line > input')[i].focus()
  }
  return (
    <div ref={box} className="au-lines" onKeyDown={onKeyDown}>
      {[...options, ownLabel].map((o, i) => <label key={o} className="au-line"><input type={many ? 'checkbox' : 'radio'} name={name} checked={picked.includes(i)} onChange={() => toggle(i)} /><kbd>{i + 1}</kbd><span>{o}</span></label>)}
      {picked.includes(last) && <input ref={field} className="au-input" aria-label={ownLabel} placeholder="Write it here" value={own} onChange={(e) => onChange(picked, e.target.value)} />}
    </div>
  )
}
const ready = (picked: number[], own: string, last: number) => picked.length > 0 && (!picked.includes(last) || !!own.trim())
const answers = (options: string[], picked: number[], own: string) => [...picked].sort().map((i) => options[i] ?? own.trim())

export function FollowUps({ ask, options, onAsk, onSkip }: { ask: string; options: string[]; onAsk: (text: string) => void; onSkip: () => void }) {
  const name = useId()
  const [picked, setPicked] = useState<number[]>([0])
  const [own, setOwn] = useState('')
  return (
    <form className="au-card au-follow" onSubmit={(e) => { e.preventDefault(); if (ready(picked, own, options.length)) onAsk(answers(options, picked, own)[0]) }}>
      <fieldset><legend>{ask}</legend><NumberedLines {...{ name, options, picked, own }} ownLabel="Ask something else" onChange={(p, o) => { setPicked(p); setOwn(o) }} /></fieldset>
      <div className="au-end"><Button variant="ghost" size="sm" onClick={onSkip}>Skip</Button><Button type="submit" variant="primary" size="sm" disabled={!ready(picked, own, options.length)}>Ask<CornerDownLeft size={14} aria-hidden="true" /></Button></div>
    </form>
  )
}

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

/* ---------- quiz: answer with A, B, C, D or the pointer ---------- */
export type Question = { ask: string; options: string[]; right: number; why: string }
export function Quiz({ questions }: { questions: Question[] }) {
  const name = useId()
  const [at, setAt] = useState(0)
  const [choice, setChoice] = useState<number | null>(null)
  const [checked, setChecked] = useState(false)
  const [score, setScore] = useState(0)
  const q = questions[at]
  const box = useFocusNext(at)
  const restart = () => { setAt(0); setScore(0); setChoice(null); setChecked(false) }
  if (!q) return <div ref={box} className="au-card au-quiz"><h3>{score} of {questions.length} right</h3><p className="au-soft">{score === questions.length ? 'You have this. Try a harder set next.' : 'Look at the ones you missed, then try again.'}</p><div className="au-end"><Button icon={RotateCcw} onClick={restart}>Start again</Button></div></div>
  const onKeyDown = (e: KeyboardEvent) => {
    const i = e.key.length === 1 ? e.key.toLowerCase().charCodeAt(0) - 97 : -1
    if (!checked && !e.ctrlKey && !e.metaKey && i >= 0 && i < q.options.length) setChoice(i)
  }
  const next = () => {
    if (!checked) { setChecked(true); if (choice === q.right) setScore(score + 1) } else { setAt(at + 1); setChoice(null); setChecked(false) }
  }
  return (
    <div ref={box} className="au-card au-quiz" onKeyDown={onKeyDown}>
      <div className="au-progress-row"><Progress label="Questions" value={at + (checked ? 1 : 0)} max={questions.length} /><small>{at + 1} of {questions.length}</small></div>
      <fieldset disabled={checked}>
        <legend>{q.ask}</legend>
        {q.options.map((o, i) => {
          const mark = checked && (i === q.right ? 'right' : i === choice ? 'wrong' : undefined)
          return <label key={o} className="au-option" data-mark={mark || undefined}><input type="radio" name={name} checked={choice === i} onChange={() => setChoice(i)} /><span>{o}</span>{mark ? <em>{mark === 'right' ? '✓ Right answer' : '✕ Your answer'}</em> : <kbd>{String.fromCharCode(65 + i)}</kbd>}</label>
        })}
      </fieldset>
      <p className="au-why" role="status">{checked && `${choice === q.right ? 'Correct.' : 'Not quite.'} ${q.why}`}</p>
      <div className="au-end"><Button variant="primary" disabled={choice === null} onClick={next}>{checked ? <>Next<ArrowRight size={16} aria-hidden="true" /></> : 'Check'}</Button></div>
    </div>
  )
}

export function Progress({ label, value, max }: { label: string; value: number; max: number }) {
  return <div className="au-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><span style={{ transform: `scaleX(${max ? value / max : 0})` }} /></div>
}
