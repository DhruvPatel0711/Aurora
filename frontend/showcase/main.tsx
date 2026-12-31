import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/newsreader'
import '../src/design/tokens.css'
import '../src/ui/components.css'
import './showcase.css'
import { Archive, Atom, BookOpen, ChevronDown, Dna, Folder, Copy, Download, FileText, FolderInput, Gauge, LayoutGrid, Library, Link2, Monitor, Moon, Network, PencilLine, Plus, Search, Sigma, Sun, Tag, Trash2, UserPlus, FlaskConical } from 'lucide-react'
import { StrictMode, useCallback, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { PALETTES, usePalette, useTheme } from '../src/ui/theme'
import { Activity, Answer, ApprovalCard, Bubble, Chain, ChatSidebar, Composer, ConversationList, MentionField, Quiz, type Chat, type Conversation } from './chat'
import { Alert, AnswerPlayer, BoardRow, DataTable, DualMetric, Flashcards, MarqueeEmpty, PlayerBar, TiltCard } from './content'
import { Button, Checkbox, ColourPicker, IconButton, NumberField, QuantityStepper, Rolling, Segmented, Select, Slider, Swatches, Switch, Tabs, VerticalSlider } from './controls'
import { HeldUndoToast, NoteEditor } from './overlays'
import { CommandBar, type Command } from '../src/ui/CommandBar'
import { Drawer, Focus, Modal } from '../src/ui/Dialog'
import { BoardCard } from '../src/ui/BoardCard'
import { Chips } from '../src/ui/Chips'
import { EmptyState } from '../src/ui/EmptyState'
import { ErrorNote } from '../src/ui/ErrorNote'
import { Account } from '../src/auth/Account'
import { Usage } from '../src/profile/Usage'
import type { Actions, KeysState, Need } from '../src/keys/api'
import { OwnKeys } from '../src/keys/OwnKeys'
import { KEYS } from '../src/keys/sample'
import { LoginForm } from '../src/auth/LoginForm'
import { ExpandableTable } from '../src/ui/ExpandableTable'
import { FileDrop, UploadRows, type Upload } from '../src/ui/FileDrop'
import { FollowUps } from '../src/ui/FollowUps'
import { Menu } from '../src/ui/Menu'
import { MetricCard } from '../src/ui/MetricCard'
import { PickField } from '../src/ui/PickField'
import { SelectionAsk } from '../src/ui/SelectionAsk'
import { SkeletonCards, SkeletonSwap } from '../src/ui/Skeleton'
import { deleteWithUndo, Toaster } from '../src/ui/Toast'

// Every number, name and file on this page is a made-up sample.
const SWATCH: Record<string, string[]> = { ember: ['#c2410c', '#1d4ed8'], meadow: ['#047857', '#c0392b'], dusk: ['#4338ca', '#b45309'], citrus: ['#4d7c0f', '#6d28d9'] }

/** The owner's picks for the app, 2026-12-23: all but these. */
const LEFT_OUT = ['2', '4', '5', '7b', '8b', '9b', '11b', '13b', '14b', '15', '20b', '21b', '25b', '26', '27b', '28b', '29b', '31b']

function Demo({ n, name, use, from, wide, children }: { n: number | string; name: string; use: string; from?: [string, string]; wide?: boolean; children: ReactNode }) {
  return (
    <article className={wide ? 'demo wide' : 'demo'} id={`c${n}`}>
      <header><h3>{n}. {name}</h3><p>{use}</p>{from && <a href={`https://21st.dev/${from[1]}`} target="_blank" rel="noreferrer">After {from[0]}</a>}{!LEFT_OUT.includes(String(n)) && <span className="au-chip good">✓ Chosen</span>}</header>
      <div className="stage">{children}</div>
    </article>
  )
}

const sampleOk = () => new Promise<null>((done) => { setTimeout(() => done(null), 500) })
const sampleLogin = (_mode: string, _name: string, password: string) => new Promise<string | null>((done) => { setTimeout(() => done(password === 'letmein12' ? null : 'Wrong username or password.'), 500) })

/* ---------- own keys: a pretend server, so everything on the card can be tried ---------- */
const COMPANIES = [...KEYS.companies, { name: 'Mistral', rules: 'https://legal.mistral.ai/terms/privacy-policy', speech: true }, { name: 'OpenRouter', rules: 'https://openrouter.ai/docs/guides/privacy/data-collection', speech: true }, { name: 'Claude', rules: 'https://www.anthropic.com/legal/commercial-terms', speech: false }]
function KeysDemo({ start }: { start: KeysState }) {
  const [state, setState] = useState<KeysState>({ ...start, companies: COMPANIES })
  const send: Actions['send'] = async (method, path, body) => {
    await sampleOk()
    const [what, id, part] = path.split('/')
    const b = (body ?? {}) as { page: number | null; key_id: string; model: string; name?: string; company: string; address?: string; day_limit: number | null }
    if (id === 'agreement') setState({ ...state, agreed: b.page !== null })
    else if (what === 'needs') { const choices = { ...state.choices }; if (method === 'DELETE') delete choices[id as Need]; else choices[id as Need] = { key_id: b.key_id, model: b.model }; setState({ ...state, choices }) }
    else if (method === 'POST') {
      const name = b.name || b.company
      if (state.keys.some((k) => k.name === name)) return `You already have a key named ${name}. Replace it, or choose another name.`
      setState({ ...state, keys: [...state.keys, { id: name, name, company: b.company === 'Other' ? null : b.company, host: b.address ? b.address.replace(/^https:\/\/|\/.*$/g, '') : `api.${b.company.toLowerCase().replace(/ /g, '-')}.example`, day_limit: 100, used: 0, readable: true }] })
    } else if (method === 'DELETE') setState({ ...state, keys: state.keys.filter((k) => k.id !== id), choices: Object.fromEntries(Object.entries(state.choices).filter(([, c]) => c.key_id !== id)) })
    else setState({ ...state, keys: state.keys.map((k) => (k.id !== id ? k : part === 'limit' ? { ...k, day_limit: b.day_limit } : { ...k, readable: true })) })
    return null
  }
  return <OwnKeys state={state} actions={{ send, check: async (need) => { await sampleOk(); return need === 'speech' ? { good: false, text: 'Voice did not accept the key (401).' } : { good: true, text: "It answers, and it can use Aurora's tools." } } }} />
}

/* ---------- chat ---------- */
const CHATS: Chat[] = [
  { id: '1', title: 'Fourier transforms, from scratch', day: 'Pinned' },
  { id: '2', title: 'Why does TCP need three steps?', day: 'Today', state: 'answering' },
  { id: '3', title: 'Merge sort against quick sort on lists that are almost sorted already', day: 'Today', state: 'new' },
  { id: '4', title: 'Photosynthesis', day: 'Today' },
  { id: '5', title: 'Compound interest', day: 'Yesterday' },
  { id: '6', title: 'x', day: 'Yesterday' },
]
function SidebarDemo() {
  const [chats, setChats] = useState(CHATS)
  const [active, setActive] = useState('2')
  const open = (id: string) => { setActive(id); setChats(chats.map((c) => (c.id === id && c.state === 'new' ? { ...c, state: undefined } : c))) }
  return (
    <div className="app-frame">
      <ChatSidebar chats={chats} active={active} onOpen={open} onNew={() => { const id = String(chats.length + 1); setChats([{ id, title: `New chat ${id}`, day: 'Today' }, ...chats]); setActive(id) }} />
      <div className="app-page"><h3>{chats.find((c) => c.id === active)?.title}</h3><p>Open another chat, search, or fold the menu.</p></div>
    </div>
  )
}
function ConversationsDemo() {
  const [chats, setChats] = useState<Conversation[]>([{ id: '1', title: 'Fourier transforms, from scratch', day: 'Today', pinned: true }, { id: '2', title: 'Why does TCP need three steps?', day: 'Today' }, { id: '3', title: 'Merge sort against quick sort on lists that are almost sorted already', day: 'Today' }, { id: '4', title: 'Compound interest', day: 'Yesterday' }, { id: '5', title: 'x', day: 'Yesterday' }, { id: '6', title: 'How the heart pumps', day: 'Last 7 days' }])
  const [active, setActive] = useState('1')
  return <ConversationList chats={chats} active={active} onOpen={setActive} onPin={(id) => setChats(chats.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)))} />
}
const STARTERS = [{ label: 'Explain', text: 'Explain how ' }, { label: 'Quiz me', text: 'Quiz me on ' }, { label: 'Draw it', text: 'Draw how ' }, { label: 'Plan a week', text: 'Plan a week of lessons on ' }]
function StartersDemo() {
  const [sent, setSent] = useState('')
  return <div className="stack"><p className="type-display centre">What shall we learn today?</p><Composer onSend={setSent} starters={STARTERS} /><p role="status" className="au-soft centre">{sent && `Sent: ${sent}`}</p></div>
}
const TOPICS = ['Algebra', 'Atoms and bonds', 'Binary search', 'Black holes', 'Calculus: limits', 'Cell division', 'Compound interest', 'Databases and indexes', 'Electric circuits', 'Evolution', 'Fourier transforms', 'Genetics', 'Graph search', 'Hash tables', 'How the heart pumps', 'Ionic compounds', 'Linear equations', 'Merge sort', 'Neural networks', 'Newton and motion', 'Operating systems', 'Photosynthesis', 'Probability', 'Quantum states', 'Recursion', 'Statistics', 'TCP and UDP', 'Thermodynamics', 'Vectors', 'Waves'].map((name) => ({ id: name, name }))
function LongListDemo() {
  const [topic, setTopic] = useState('')
  return <PickField label="Topic" placeholder="Choose or type a topic" noun="topic" items={TOPICS} text={topic} onText={setTopic} />
}
function ComposerDemo() {
  const [sent, setSent] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => { // pretends to answer, so Stop can be tried
    if (!busy) return
    const t = setTimeout(() => setBusy(false), 6000)
    return () => clearTimeout(t)
  }, [busy])
  return <div className="stack end">{sent.slice(-2).map((s, i) => <Bubble key={`${sent.length}-${i}`}>{s}</Bubble>)}<Composer onSend={(s) => { setSent([...sent, s]); setBusy(true) }} onStop={busy ? () => setBusy(false) : undefined} /><p role="status" className="au-soft">{busy ? 'Answering…' : ''}</p></div>
}
const FIRST = 'Both sides must prove they can send and hear. Two messages prove it for one side only, so a third is needed.'
const SECOND = 'Think of a phone call: “Can you hear me?” “Yes, can you hear me?” “Yes.” Only after the third line do both people know the call works.'
function MessagesDemo() {
  const [text, setText] = useState(FIRST)
  return <div className="stack"><Bubble>Why does TCP need three steps?</Bubble><Answer key={text} text={text} onRetry={() => setText(text === FIRST ? SECOND : FIRST)} /></div>
}
const REASONS = ['Not accurate', 'Too long', 'Too hard', 'Did not follow my question', 'Other']
const FeedbackDemo = () => <div className="stack"><Bubble>Why do leaves look green?</Bubble><Answer text="Chlorophyll takes in red and blue light and sends green light back, so green is what reaches your eyes." reasons={REASONS} /></div>
const STEPS = [{ title: 'Read your question', detail: 'A “why” question about networks' }, { title: 'Searched your files', detail: '3 passages in lecture-04.pdf' }, { title: 'Drew the handshake', detail: 'Two machines, three messages' }]
function ActivityDemo() {
  const [working, setWorking] = useState(false)
  useEffect(() => { if (!working) return; const t = setTimeout(() => setWorking(false), 2500); return () => clearTimeout(t) }, [working])
  return <div className="stack"><Activity steps={STEPS} working={working} seconds={4} /><p>The third message tells the server that its reply arrived.</p><div><Button size="sm" disabled={working} onClick={() => setWorking(true)}>Show it working</Button></div></div>
}
function ChainDemo() {
  const [at, setAt] = useState(STEPS.length)
  const busy = at < STEPS.length
  useEffect(() => { if (at >= STEPS.length) return; const t = setTimeout(() => setAt(at + 1), 1600); return () => clearTimeout(t) }, [at])
  return <div className="stack"><Chain steps={STEPS} at={at} title={busy ? 'Thinking it through' : `Thought it through in ${STEPS.length} steps`} /><div><Button size="sm" disabled={busy} onClick={() => setAt(0)}>Show it working</Button></div></div>
}
function FollowDemo() {
  const [last, setLast] = useState('')
  return last ? <div className="stack"><p role="status">{last}</p><div><Button size="sm" onClick={() => setLast('')}>Ask again</Button></div></div> : <div className="au-card"><FollowUps ask="Where next?" options={['What if the third message is lost?', 'Compare it with UDP', 'Show the real packet fields']} onAsk={(t) => setLast(`Asked: ${t}`)} onSkip={() => setLast('Skipped')} /></div>
}
const PLAN = [{ ask: 'What do you want to practise?', options: ['Reading drawings', 'Solving by hand', 'Explaining it back'], many: true }, { ask: 'How long do you have?', options: ['10 minutes', '30 minutes', 'An hour'] }, { ask: 'How hard should it be?', options: ['Easy start', 'As in the exam', 'Harder than the exam'] }]
const ASKS = ['What if the third message is lost?', 'Draw it', 'Quiz me on this', 'Compare it with UDP']
function SuggestionsDemo() {
  const [asked, setAsked] = useState<string[]>([])
  const left = ASKS.filter((a) => !asked.includes(a))
  return <div className="stack"><div className="au-answer"><p>That is the whole handshake. Where next?</p></div>{asked.map((a) => <Bubble key={a}>{a}</Bubble>)}{left.length ? <Chips label="Suggestions" chips={left.map((s) => ({ label: s, onPick: () => setAsked([...asked, s]) }))} /> : <div><Button size="sm" onClick={() => setAsked([])}>Bring them back</Button></div>}</div>
}
const QUIZ = [
  { ask: 'Which message does the server send second?', options: ['SYN', 'SYN-ACK', 'ACK', 'FIN'], right: 1, why: 'It answers the SYN and sends its own at the same time.' },
  { ask: 'How many steps does merge sort take for n items?', options: ['n', 'n log n', 'n squared'], right: 1, why: 'There are log n levels, and each one touches all n items.' },
  { ask: 'Where does photosynthesis make sugar?', options: ['In the stroma', 'In the nucleus', 'In the roots'], right: 0, why: 'The Calvin cycle runs in the stroma of the chloroplast.' },
]

/* ---------- controls ---------- */
function ButtonsDemo() {
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!busy) return; const t = setTimeout(() => setBusy(false), 1600); return () => clearTimeout(t) }, [busy])
  return (
    <div className="stack">
      <div className="row"><Button variant="primary">Start lesson</Button><Button>Outline</Button><Button variant="soft">Soft</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Delete</Button><Button variant="danger-outline">Remove</Button><Button variant="link">Link</Button></div>
      <div className="row"><Button size="sm">Small</Button><Button>Medium</Button><Button size="lg">Large</Button></div>
      <div className="row"><Button variant="primary" icon={Download}>Export</Button><Button icon={Plus}>Add block</Button><IconButton label="Search" icon={Search} /><IconButton label="Copy" icon={Copy} /><IconButton label="Delete" icon={Trash2} /></div>
      <div className="row"><Button disabled>Disabled</Button><Button variant="primary" loading={busy} onClick={() => setBusy(true)}>{busy ? 'Saving' : 'Save'}</Button></div>
    </div>
  )
}
const PillsDemo = () => <div className="stack"><div className="row"><Button className="pill" variant="primary">Start lesson</Button><Button className="pill" variant="soft">Practise</Button><Button className="pill">Share</Button><Button className="pill" variant="ghost">Skip</Button></div><div className="row"><Button className="pill" size="sm" variant="primary">Small</Button><Button className="pill" size="lg" variant="primary" icon={Plus}>Large</Button><Button className="pill" disabled>Disabled</Button></div></div>
function StrongDemo() {
  const [v, setV] = useState<'day' | 'week' | 'month' | 'all'>('week')
  return <div className="stack"><Segmented strong wide label="Progress over" options={[{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'all', label: 'All' }]} value={v} onChange={setV} /><p className="au-soft">{{ day: '2 lessons today', week: '9 lessons this week', month: '31 lessons this month', all: '148 lessons so far' }[v]}</p></div>
}
function SegmentedDemo({ theme, setTheme }: ThemeProps) {
  const [view, setView] = useState<'list' | 'grid'>('grid')
  const [size, setSize] = useState<'s' | 'm' | 'l'>('m')
  return (
    <div className="stack settings">
      <div><span>Colours<small>Changes this whole page</small></span><Segmented label="Colours, in the example" options={THEMES} value={theme} onChange={setTheme} /></div>
      <div><span>Boards<small>How they are listed</small></span><Segmented label="Boards" iconOnly options={[{ id: 'list', label: 'List', icon: BookOpen }, { id: 'grid', label: 'Grid', icon: LayoutGrid }]} value={view} onChange={setView} /></div>
      <Segmented label="Text size" wide options={[{ id: 's', label: 'Small' }, { id: 'm', label: 'Medium' }, { id: 'l', label: 'Large' }]} value={size} onChange={setSize} />
    </div>
  )
}
const VIEWS = { scene: 'A client and a server, with the three messages between them.', notes: 'SYN, then SYN-ACK, then ACK. Sequence numbers start at a random value.', code: 'The connection opens inside connect(), before your first byte is sent.' }
function TabsDemo() {
  const [tab, setTab] = useState<keyof typeof VIEWS>('scene')
  return <Tabs label="Lesson views" value={tab} onChange={setTab} options={[{ id: 'scene', label: 'Scene' }, { id: 'notes', label: 'Notes' }, { id: 'code', label: 'Code' }]}><p>{VIEWS[tab]}</p></Tabs>
}
const PAGES = { look: 'Theme, palette and text size.', voice: 'Which voice reads the answers, and how fast.', memory: 'What Aurora remembers about you. You can delete any of it.' }
function VerticalTabsDemo() {
  const [tab, setTab] = useState<keyof typeof PAGES>('look')
  return <Tabs vertical label="Settings" value={tab} onChange={setTab} options={[{ id: 'look', label: 'Look' }, { id: 'voice', label: 'Voice' }, { id: 'memory', label: 'Memory' }]}><p>{PAGES[tab]}</p></Tabs>
}
function VerticalSliderDemo() {
  const [v, setV] = useState([40, 70, 25])
  return <div className="row even">{['Voice', 'Music', 'Effects'].map((l, i) => <VerticalSlider key={l} label={l} min={0} max={100} step={5} value={v[i]} onChange={(n) => setV(v.map((x, k) => (k === i ? n : x)))} format={(n) => `${n}%`} />)}</div>
}
function StepperDemo() {
  const [n, setN] = useState(5)
  return <div className="stack"><div className="line-item"><span>Practice questions<small><Rolling text={String(n * 2)} /> minutes</small></span><QuantityStepper label="Practice questions" min={1} max={20} value={n} onChange={setN} /></div><p className="au-soft small">From 1 to 20. Hold a button to go faster.</p></div>
}
function SliderDemo() {
  const [a, setA] = useState(3)
  const [b, setB] = useState(62)
  return <div className="stack"><Slider label="Servers" min={0} max={5} value={a} onChange={setA} /><Slider label="Load" min={0} max={100} value={b} onChange={setB} format={(n) => `${n}%`} /></div>
}
function NumberDemo() {
  const [n, setN] = useState(5000)
  const [r, setR] = useState(7.5)
  return <div className="stack"><NumberField label="Monthly amount" min={500} max={100000} step={500} value={n} onChange={setN} hint="From 500 to 100,000" /><NumberField label="Interest, % a year" min={0} max={30} step={0.5} value={r} onChange={setR} /></div>
}
function SelectDemo() {
  const [v, setV] = useState('merge')
  return <Select label="Algorithm" value={v} onChange={setV} options={[{ id: 'bubble', label: 'Bubble sort', group: 'Sorting' }, { id: 'merge', label: 'Merge sort', group: 'Sorting' }, { id: 'quick', label: 'Quick sort', group: 'Sorting' }, { id: 'bfs', label: 'Breadth first', group: 'Graphs' }, { id: 'dfs', label: 'Depth first', group: 'Graphs' }, { id: 'astar', label: 'A* (needs a grid)', group: 'Graphs', disabled: true }]} />
}
function PlainSelectDemo() {
  const [v, setV] = useState('groq')
  return <Select tickFirst label="Model" value={v} onChange={setV} options={[{ id: 'auto', label: 'Choose for me' }, { id: 'groq', label: 'Groq' }, { id: 'gemini', label: 'Gemini (limit reached)', disabled: true }, { id: 'ollama', label: 'Ollama, on this computer' }, { id: 'none', label: 'Other (not set up)', disabled: true }]} />
}
function AccentSwitchDemo() {
  const [on, setOn] = useState(true)
  return <div className="stack"><Switch accent label="Remind me to review" checked={on} onChange={setOn} /><Switch accent label="Sync" hint="Aurora keeps everything here" checked={false} disabled /></div>
}
function StrikeDemo() {
  const [on, setOn] = useState([true, false, false])
  return <div className="stack tight">{['Watch the handshake', 'Explain why two messages are not enough, in your own words, to somebody who has never heard of it', 'Review 5 cards'].map((l, i) => <Checkbox strike key={l} label={l} checked={on[i]} onChange={(v) => setOn(on.map((x, k) => (k === i ? v : x)))} />)}</div>
}
function ColourDemo() {
  const [c, setC] = useState('#1d4ed8')
  return <ColourPicker label="Pen colour" value={c} onChange={setC} presets={PENS} />
}
function SwitchDemo() {
  const [a, setA] = useState(true)
  const [b, setB] = useState(false)
  return <div className="stack"><Switch label="Pause after each step" checked={a} onChange={setA} /><Switch label="Read answers aloud" hint="Uses your computer's voice" checked={b} onChange={setB} /><Switch label="Open on your phone" hint="Turned off while offline" checked disabled /></div>
}
const NOTICES = [['Predict first', 'Ask before each step'], ['Show the code', 'Next to the drawing'], ['Show the numbers', 'Under the drawing']]
function CheckboxDemo() {
  const [on, setOn] = useState([true, true, false])
  const count = on.filter(Boolean).length
  return <div className="stack tight"><Checkbox label="Lesson extras" checked={count === 3} mixed={count > 0 && count < 3} onChange={(v) => setOn([v, v, v])} /><div className="indent">{NOTICES.map(([l, h], i) => <Checkbox key={l} label={l} hint={h} checked={on[i]} onChange={(v) => setOn(on.map((x, k) => (k === i ? v : x)))} />)}</div></div>
}
const PENS = [['ink', 'Ink', '#4a4a4a'], ['red', 'Red', '#b42318'], ['orange', 'Orange', '#b45309'], ['green', 'Green', '#047857'], ['blue', 'Blue', '#1d4ed8'], ['violet', 'Violet', '#6d28d9']].map(([id, label, c]) => ({ id, label, colours: [c] }))
function SwatchDemo({ palette, setPalette }: PaletteProps) {
  const [pen, setPen] = useState('blue')
  return <div className="stack"><div><p className="au-label">Palette: {PALETTES.find((p) => p.id === palette)?.colours}</p><PalettePicker label="Palette, in the example" {...{ palette, setPalette }} /></div><div><p className="au-label">Pen: {PENS.find((p) => p.id === pen)?.label.toLowerCase()}</p><Swatches label="Pen" options={PENS} value={pen} onChange={setPen} /></div></div>
}

/* ---------- overlays ---------- */
function MenuDemo() {
  const [last, setLast] = useState('Nothing chosen yet')
  const say = (s: string) => () => setLast(s)
  return (
    <div className="row"><Menu label="Board actions" trigger="Board actions" items={[
      { label: 'Share', icon: UserPlus, items: [{ label: 'Copy link', icon: Link2, onPick: say('Link copied') }, { label: 'Export as a file', icon: Download, onPick: say('Exported') }] },
      { label: 'Move to', icon: FolderInput, items: [{ label: 'Physics', onPick: say('Moved to Physics') }, { label: 'Networks', onPick: say('Moved to Networks') }] },
      { label: 'Rename', icon: PencilLine, hotkey: 'R', onPick: say('Renamed') },
      { label: 'Set label', icon: Tag, hotkey: 'L', onPick: say('Label set') },
      { label: 'Archive', icon: Archive, hotkey: 'A', onPick: say('Archived') },
    ]} /><span role="status" className="au-soft">{last}</span></div>
  )
}
function PlainMenuDemo() {
  const [last, setLast] = useState('Text')
  return <div className="row"><Menu compact label="Turn into" trigger={<>Turn into<ChevronDown size={15} aria-hidden="true" /></>} items={['Text', 'Heading', 'List', 'Quote', 'Code'].map((label) => ({ label, onPick: () => setLast(label) }))} /><span role="status" className="au-soft">Now: {last.toLowerCase()}</span></div>
}
function HeldDemo() {
  const all = ['Sorting notes', 'Biology, week 3']
  const [rows, setRows] = useState(all)
  const [gone, setGone] = useState<string | null>(null)
  const done = useCallback(() => setGone(null), [])
  return (
    <div className="stack">
      <ul className="plain">{rows.map((r) => <li key={r}>{r}<Button size="sm" aria-label={`Remove ${r}`} onClick={() => { setRows(rows.filter((x) => x !== r)); setGone(r) }}>Remove</Button></li>)}</ul>
      {!rows.length && !gone && <div><Button size="sm" onClick={() => setRows(all)}>Bring them back</Button></div>}
      <HeldUndoToast message={gone && `“${gone}” removed`} onUndo={() => { setRows(all.filter((x) => rows.includes(x) || x === gone)); setGone(null) }} onDone={done} />
    </div>
  )
}
function FormDialogDemo() {
  const [name, setName] = useState('TCP handshake')
  const [draft, setDraft] = useState<string | null>(null)
  const close = () => setDraft(null)
  return (
    <div className="line-item"><span>{name}<small>Board, 6 blocks</small></span><Button size="sm" onClick={() => setDraft(name)}>Rename</Button>
      <Modal open={draft !== null} onClose={close} title="Rename the board" actions={<><Button variant="ghost" onClick={close}>Cancel</Button><Button type="submit" form="rename" variant="primary" disabled={draft !== null && !draft.trim()}>Save</Button></>}>
        <form id="rename" className="au-field" onSubmit={(e) => { e.preventDefault(); if (draft?.trim()) { setName(draft.trim()); close() } }}><label htmlFor="rename-name">Name</label><input id="rename-name" className="au-input" data-autofocus autoComplete="off" value={draft ?? name} onChange={(e) => setDraft(e.target.value)} /><small>Shown in your list of boards</small></form>
      </Modal>
    </div>
  )
}
function BottomDemo() {
  const [open, setOpen] = useState(false)
  return (
    <><Button onClick={() => setOpen(true)}>Lesson summary</Button>
      <Drawer bottom open={open} onClose={() => setOpen(false)} title="Lesson summary" actions={<Button variant="primary" onClick={() => setOpen(false)}>Next lesson</Button>}>
        <ul className="plain">{[['Steps seen', '8 of 8'], ['Questions right', '4 of 5'], ['Time', '12 minutes']].map(([a, b]) => <li key={a}><span className="au-soft">{a}</span>{b}</li>)}</ul>
      </Drawer></>
  )
}
const fits = (all: Command[], q: string) => all.filter((c) => `${c.label} ${c.hint}`.toLowerCase().includes(q.trim().toLowerCase()))
function CompactCommandDemo() {
  const [open, setOpen] = useState(false)
  const [last, setLast] = useState('')
  const [query, setQuery] = useState('')
  return <div className="row"><Button icon={Search} onClick={() => { setQuery(''); setOpen(true) }}>Go to</Button><span role="status" className="au-soft">{last && `Ran: ${last}`}</span><CommandBar compact open={open} onClose={() => setOpen(false)} label="Go to" placeholder="Type a place" query={query} onQuery={setQuery} commands={fits(COMMANDS.slice(0, 4), query)} empty={`Nothing matches “${query}”.`} onRun={(c) => { setOpen(false); setLast(c.label) }} /></div>
}
function ToastDemo() {
  const all = ['TCP handshake', 'Heart, four chambers', 'Loan calculator']
  const [rows, setRows] = useState(all)
  const remove = (r: string) => deleteWithUndo(`${r} deleted`, () => setRows((now) => now.filter((x) => x !== r)), () => setRows((now) => all.filter((x) => x === r || now.includes(x))), () => Promise.resolve())
  return (
    <div className="stack">
      <ul className="plain">{rows.map((r) => <li key={r}>{r}<IconButton label={`Delete ${r}`} icon={Trash2} onClick={() => remove(r)} /></li>)}</ul>
      {!rows.length && <div><Button size="sm" onClick={() => setRows(all)}>Bring them back</Button></div>}
    </div>
  )
}
const Handshake = ({ big }: { big?: boolean }) => (
  <svg viewBox="0 0 240 120" className={big ? 'pic big' : 'pic'} role={big ? 'img' : undefined} aria-label={big ? 'Three messages between a client and a server' : undefined}>
    <rect x="16" y="24" width="44" height="72" rx="6" className="shape" /><rect x="180" y="24" width="44" height="72" rx="6" className="shape" />
    <path d="M66 42h104M174 60H70M66 78h104" className="wire" /><path d="m164 37 7 5-7 5M76 55l-7 5 7 5M164 73l7 5-7 5" className="wire hot" />
  </svg>
)
const Curve = () => <svg viewBox="0 0 240 120" className="pic"><path d="M24 12v92h196" className="wire" /><path d="M24 98C96 96 150 78 212 18" className="wire hot" /><circle cx="150" cy="70" r="5" className="point" /></svg>
const Tree = () => <svg viewBox="0 0 240 120" className="pic"><path d="M120 26 72 62M120 26l48 36M72 62 48 98M72 62l24 36M168 62l24 36" className="wire" />{[[120, 26], [72, 62], [168, 62], [48, 98], [96, 98], [192, 98]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="10" className="shape" />)}</svg>
function DialogDemo() {
  const [open, setOpen] = useState<'ask' | 'focus' | null>(null)
  const close = () => setOpen(null)
  return (
    <div className="row"><Button variant="danger-outline" onClick={() => setOpen('ask')}>Delete board</Button><Button onClick={() => setOpen('focus')}>Open the drawing</Button>
      <Modal open={open === 'ask'} onClose={close} title="Delete this board?" actions={<><Button variant="ghost" onClick={close}>Keep it</Button><Button variant="danger" onClick={close}>Delete board</Button></>}><p className="au-soft">“TCP handshake” has 6 blocks and 2 drawings.</p><p>You can undo this for five seconds. After that it is gone.</p></Modal>
      <Focus open={open === 'focus'} onClose={close} label="TCP handshake" title="TCP handshake"><Handshake big /></Focus>
    </div>
  )
}
function DrawerDemo() {
  const [open, setOpen] = useState(false)
  return (
    <><Button icon={FileText} onClick={() => setOpen(true)}>Open the source</Button>
      <Drawer open={open} onClose={() => setOpen(false)} title="lecture-04.pdf" actions={<Button variant="primary" onClick={() => setOpen(false)}>Ask about this</Button>}>
        <p className="au-soft">Page 12, Opening a connection</p><p>The client picks a starting number and sends it.</p><p><mark>The server replies with its own number and confirms the first one.</mark></p><p>The client confirms the reply. From here both sides can send data.</p>
      </Drawer></>
  )
}
const COMMANDS: Command[] = [
  { id: 'chat', label: 'New chat', hint: 'Ask a question', group: 'Create', icon: Plus, hotkey: 'N' },
  { id: 'board', label: 'New board', hint: 'Start from a blank page', group: 'Create', icon: LayoutGrid, hotkey: 'B' },
  { id: 'visuals', label: 'Visuals', hint: 'Browse the drawings', group: 'Go to', icon: FlaskConical, hotkey: 'V' },
  { id: 'library', label: 'Library', hint: 'Your files', group: 'Go to', icon: Library, hotkey: 'L' },
  { id: 'dark', label: 'Dark colours', hint: 'Changes this page', group: 'Look', icon: Moon },
  { id: 'light', label: 'Light colours', hint: 'Changes this page', group: 'Look', icon: Sun },
]
function CommandDemo({ setTheme }: ThemeProps) {
  const [open, setOpen] = useState<'press' | 'keys' | null>(null)
  const [last, setLast] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { e.preventDefault(); setQuery(''); setOpen('keys') } }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])
  return (
    <div className="row"><Button icon={Search} onClick={() => { setQuery(''); setOpen('press') }}>Commands <kbd>Ctrl K</kbd></Button><span role="status" className="au-soft">{last && `Ran: ${last}`}</span>
      <CommandBar open={!!open} instant={open === 'keys'} onClose={() => setOpen(null)} label="Commands" placeholder="Type a command or search" query={query} onQuery={setQuery} commands={fits(COMMANDS, query)} empty={`Nothing matches “${query}”.`} onRun={(c) => { setOpen(null); setLast(c.label); if (c.id === 'dark' || c.id === 'light') setTheme(c.id) }} />
    </div>
  )
}
function SelectionDemo() {
  const [asked, setAsked] = useState('')
  return <div className="stack"><SelectionAsk onAsk={(t, _host, question) => setAsked(`${question ?? 'Ask'} “${t.length > 60 ? `${t.slice(0, 60)}…` : t}”`)} /><p data-askable>Select any words here. A small bar appears above them, so you can ask about exactly that part. The handshake uses sequence numbers, which let each side notice when a message is missing.</p><p role="status" className="au-soft">{asked || 'Nothing asked yet'}</p></div>
}

/* ---------- content ---------- */
const VISITS = [1200, 1650, 1580, 1490, 2100, 2380, 2640]
const DAYS = ['Dec 14', 'Dec 15', 'Dec 16', 'Dec 17', 'Dec 18', 'Dec 19', 'Dec 20']
const SORTS = [{ name: 'Merge sort', steps: 664, memory: 100, time: 1.2 }, { name: 'Quick sort', steps: 712, memory: 7, time: 0.9 }, { name: 'Bubble sort', steps: 4950, memory: 1, time: 8.4 }, { name: 'Insertion sort', steps: 2475, memory: 1, time: 4.1 }]
const TOPIC_ROWS = [['TCP handshake', 8, 90, 'Three messages open a connection. You mixed up SYN and ACK once.'], ['Merge sort', 12, 75, 'Halving is clear. The cost of joining needs one more look.'], ['Photosynthesis', 6, 60, 'Light reactions are clear. Go over the Calvin cycle.'], ['Compound interest', 5, 95, 'You can work out the yearly growth without help.'], ['Hash tables', 9, 40, 'What happens when two keys collide is still open.'], ['Graph search', 7, 55, 'Breadth first is clear, depth first is not yet.'], ['Probability', 11, 70, 'Independent events are clear. Try conditional ones next.'], ['Waves', 4, 85, 'Speed, length and frequency are all in place.']].map(([topic, lessons, known, note]) => ({ topic: topic as string, lessons: lessons as number, known: known as number, note: note as string }))
const PERIODS = [
  { id: 'week', label: 'This week', left: { label: 'New topics', value: 9, of: 20, change: 12, foot: ['Most from', 'Networks'] as [string, string] }, right: { label: 'Cards remembered', value: 84, of: 100, foot: ['Best streak', '11 cards'] as [string, string] } },
  { id: 'month', label: 'This month', left: { label: 'New topics', value: 31, of: 60, change: -4, foot: ['Most from', 'Biology'] as [string, string] }, right: { label: 'Cards remembered', value: 312, of: 420, foot: ['Best streak', '26 cards'] as [string, string] } },
]
function CardLoadingDemo() {
  const [loading, setLoading] = useState(true)
  return <div className="stack">{loading ? <SkeletonCards /> : <BoardCard href="#c30b" title="Trees" text="Depth first, breadth first." when="Edited Dec 12" picture={<Tree />} />}<div><Button size="sm" onClick={() => setLoading(!loading)}>{loading ? 'Show the card' : 'Load again'}</Button></div></div>
}
const LESSON = ['Opening a connection takes three messages. Each one answers a question that the other side has.', 'The client sends SYN with its starting number. The server now knows that the client can send.', 'The server sends SYN-ACK: its own number, and proof that the first message arrived. The client now knows that both directions work.', 'The client sends ACK. Only now does the server know that its reply arrived, so both sides can send data.', 'If the last message is lost, the server waits a moment and sends its reply again.']
const PrimaryScroll = () => <div className="scroller au-scroll" tabIndex={0} role="region" aria-label="A long lesson">{LESSON.map((t) => <p key={t}>{t}</p>)}</div>
const SecondaryScroll = () => (
  <div className="stack"><div className="scroller list" style={{ maxHeight: 132 }} tabIndex={0} role="region" aria-label="Topics"><ul className="plain">{TOPICS.map((t) => <li key={t.name}>{t.name}</li>)}</ul></div>
    <div className="scroller code" tabIndex={0} role="region" aria-label="Code">connection = connect(server, port)   # SYN, SYN-ACK and ACK all happen in here, before your first byte is sent</div></div>
)
function ErrorDemo() {
  const [shown, setShown] = useState(true)
  return shown ? <ErrorNote plain="The tutor could not answer. The model is busy. Your question is safe." message="429 Too Many Requests" onRetry={() => new Promise((r) => setTimeout(r, 1500))} onDismiss={() => setShown(false)} /> : <Button size="sm" onClick={() => setShown(true)}>Show the error again</Button>
}
function LoadingDemo() {
  const [loading, setLoading] = useState(false)
  useEffect(() => { if (!loading) return; const t = setTimeout(() => setLoading(false), 1800); return () => clearTimeout(t) }, [loading])
  return <div className="stack"><SkeletonSwap loading={loading} lines={4}><h3>Merge sort</h3><p>Split the list in half until each part has one item. Then join the parts in order, two at a time, until one sorted list is left.</p><small>8 steps</small></SkeletonSwap><div><Button size="sm" disabled={loading} onClick={() => setLoading(true)}>Load again</Button></div></div>
}
const KINDS_OK = ['.pdf', '.png', '.mp3', '.txt']
function FilesDemo({ quiet }: { quiet?: boolean }) {
  const [files, setFiles] = useState<Upload[]>(quiet ? [] : [
    { id: 'a', name: 'lecture-04.pdf', size: 2_516_582, state: 'done', part: 1 },
    { id: 'b', name: 'whiteboard-photo-from-the-second-half-of-the-lecture.png', size: 3_250_586, state: 'sending', part: 0.3 },
    { id: 'c', name: 'recording.mp3', size: 8_808_038, state: 'failed', part: 0, retry: true },
    { id: 'd', name: 'notes.txt', size: 1_400, state: 'waiting', part: 0 },
  ])
  const busy = files.some((f) => f.state === 'sending' || f.state === 'waiting')
  useEffect(() => { // pretends to send: nothing leaves this page
    if (!busy) return
    const t = setInterval(() => setFiles((all) => {
      const i = all.findIndex((f) => f.state === 'sending')
      const k = i >= 0 ? i : all.findIndex((f) => f.state === 'waiting')
      return all.map((f, j) => { if (j !== k) return f; const part = Math.min(1, f.part + 0.06); return { ...f, part, state: part >= 1 ? 'done' : 'sending' } })
    }), 180)
    return () => clearInterval(t)
  }, [busy])
  const add = (list: File[]) => setFiles((f) => [...f, ...list.map((x): Upload => { const why = !KINDS_OK.some((a) => x.name.toLowerCase().endsWith(a)) ? 'This kind of file is not supported.' : x.size > 25 * 1024 * 1024 ? 'Larger than 25 MB.' : undefined; return { id: crypto.randomUUID?.() ?? `${x.name}-${Math.random()}`, name: x.name, size: x.size, state: why ? 'failed' : 'waiting', part: 0, why } })])
  return <div className="stack"><FileDrop quiet={quiet} accept={KINDS_OK} about="PDF, PNG, MP3 or TXT, up to 25 MB each" onFiles={add} /><UploadRows uploads={files} onRemove={(id) => setFiles((f) => f.filter((x) => x.id !== id))} onRetry={(id) => setFiles((f) => f.map((x) => (x.id === id ? { ...x, state: 'waiting', part: 0 } : x)))} /><p className="au-soft small">A demonstration: your files stay on this computer.</p></div>
}

/* ---------- page ---------- */
type Theme = ReturnType<typeof useTheme>[0]
type ThemeProps = { theme: Theme; setTheme: (t: Theme) => void }
type PaletteProps = { palette: ReturnType<typeof usePalette>[0]; setPalette: ReturnType<typeof usePalette>[1] }
const THEMES = [{ id: 'system' as const, label: 'System', icon: Monitor }, { id: 'light' as const, label: 'Light', icon: Sun }, { id: 'dark' as const, label: 'Dark', icon: Moon }]
const PalettePicker = ({ label, palette, setPalette }: PaletteProps & { label: string }) => <Swatches label={label} options={PALETTES.map((p) => ({ id: p.id, label: p.label, colours: SWATCH[p.id] }))} value={palette} onChange={(id) => setPalette(id as PaletteProps['palette'])} />
const Tokens = ({ names, kind }: { names: string[]; kind: string }) => <ul className={`tokens ${kind}`}>{names.map((n) => <li key={n}><i style={kind === 'colour' ? { background: `var(--${n})` } : kind === 'radius' ? { borderRadius: `var(--${n})` } : { width: `var(--${n})` }} /><code>{n}</code></li>)}</ul>

function Page() {
  const [theme, setTheme] = useTheme()
  const [palette, setPalette] = usePalette()
  const look = { theme, setTheme }
  return (
    <>
      <header className="bar">
        <strong>Aurora</strong>
        <nav aria-label="Sections">{['Styles', 'Chat', 'Controls', 'Overlays', 'Content'].map((s) => <a key={s} href={`#${s.toLowerCase()}`}>{s}</a>)}</nav>
        <PalettePicker label="Palette" {...{ palette, setPalette }} />
        <Segmented label="Colours" iconOnly options={THEMES} value={theme} onChange={setTheme} />
      </header>
      <main>
        <h1>Component showcase</h1>
        <p className="lead">63 components for Aurora and its two scroll bars, working, in four palettes, light and dark. “Chosen” marks the ones picked for the app. Each kind has two: the first pick, then the second. All names and numbers are samples.</p>

        <section id="styles"><h2>Styles</h2>
          <div className="grid">
            <article className="demo"><header><h3>Surfaces, text and accents</h3></header><Tokens kind="colour" names={['bg', 'panel', 'surface', 'raised', 'ink', 'ink-2', 'muted', 'accent', 'accent-2', 'accent-tint', 'accent-2-tint', 'accent-soft']} /></article>
            <article className="demo"><header><h3>Status, always with a word</h3></header><div className="row"><span className="au-chip good">✓ Healthy</span><span className="au-chip warn">⚠ Busy</span><span className="au-chip bad">✕ Overloaded</span><span className="au-chip">Idle</span></div><header><h3>Corners</h3></header><Tokens kind="radius" names={['radius-sm', 'radius-md', 'radius-lg', 'radius-xl']} /></article>
            <article className="demo"><header><h3>Type</h3></header><p className="type-display">What would you like to understand?</p><p>Instrument Sans for the interface, 15 px, weights 400 and 500.</p><p className="au-soft">Secondary text uses the muted grey. Numbers line up: 1,024 and 8,192.</p></article>
            <article className="demo"><header><h3>Space and motion</h3></header><Tokens kind="space" names={['space-1', 'space-2', 'space-3', 'space-4', 'space-5', 'space-6']} /><p className="au-soft">Press 120 ms, open 180 ms, close 120 ms, sheets 280 ms, on one ease-out curve. With reduced motion only fades remain.</p></article>
          </div>
        </section>

        <section id="chat"><h2>Chat</h2><div className="grid">
          <Demo n={1} name="Sidebar" use="Chats by day, search, live status" from={['Chat Sidebar', '@aadixc0de/components/chat-sidebar']}><SidebarDemo /></Demo>
          <Demo n="1b" name="Conversation list" use="Pin a chat to keep it on top" from={['Conversation List', '@arihantcodes_1f7b8c4d/components/conversation-list']}><ConversationsDemo /></Demo>
          <Demo n={2} name="Message box" use="Enter sends, Shift and Enter adds a line, and Send becomes Stop while it answers" from={['AI Chat Input Field', '@belalamrofficial/components/ai-chat-input-field']}><ComposerDemo /></Demo>
          <Demo n="2b" name="Message box with starters" use="A starter writes the first words" from={['Claude-style Chat Input', '@sensewood8/components/claude-style-chat-input']}><StartersDemo /></Demo>
          <Demo n={3} name="File mentions" use="Type @ to filter your files" from={['Autocomplete', '@coss.com/components/coss-autocomplete']}><MentionField label="Ask about your files" placeholder="Type @ to name a file" noun="file" items={[{ name: 'lecture-04.pdf', kind: 'PDF' }, { name: 'lecture-05.pdf', kind: 'PDF' }, { name: 'whiteboard.png', kind: 'Image' }, { name: 'a-very-long-file-name-from-the-shared-course-folder-final-2.docx', kind: 'Word' }]} /></Demo>
          <Demo n="3b" name="Long list" use="Type to filter, or scroll" from={['Autocomplete', '@amankaushik481/components/autocomplete']}><LongListDemo /></Demo>
          <Demo n={4} name="Messages and actions" use="Copy, rate, try again" from={['Message Actions', '@aadixc0de/components/message-actions']}><MessagesDemo /></Demo>
          <Demo n="4b" name="Messages with feedback" use="Thumbs down asks what went wrong" from={['Message Actions', '@flohoeller_5a53e102/components/message-actions']}><FeedbackDemo /></Demo>
          <Demo n={5} name="Activity" use="What the tutor did, folded into one line" from={['AI Reasoning', '@educalvolpz/components/ai-reasoning']}><ActivityDemo /></Demo>
          <Demo n="5b" name="Chain of steps" use="Each step in the open" from={['Chain of Thought', '@support_596fe4b8/components/chain-of-thought']}><ChainDemo /></Demo>
          <Demo n={6} name="Suggestions" use="Next questions to ask" from={['Prompt Suggestions', '@rama/components/fancy-prompt-suggestions']}><SuggestionsDemo /></Demo>
          <Demo n="6b" name="Numbered follow-ups" use="Press a number, then Enter" from={['Follow Up Suggestions', '@syeddhasnainn/components/follow-up-suggestions']}><FollowDemo /></Demo>
          <Demo n={7} name="Quiz" use="Answer with the pointer or the letter keys" from={['Questionnaire', '@sean0205/components/c-questionnaire-2']}><Quiz questions={QUIZ} /></Demo>
          <Demo n="7b" name="Questions before the work" use="Several choices, or your own words" from={['Approval Card', '@theshanelevine/components/approval-card']}><ApprovalCard questions={PLAN} /></Demo>
        </div></section>

        <section id="controls"><h2>Controls</h2><div className="grid">
          <Demo n={8} name="Buttons" use="Seven kinds, three sizes" from={['Button Variants', '@cnippet-dev/components/v-button-31']}><ButtonsDemo /></Demo>
          <Demo n="8b" name="Pill buttons" use="Four levels" from={['Button', '@micka_design/components/button']}><PillsDemo /></Demo>
          <Demo n={9} name="Segmented control" use="One choice out of a few" from={['Segmented Control', '@vamsiy78/components/segmented-control']}><SegmentedDemo {...look} /></Demo>
          <Demo n="9b" name="Segmented control, dark thumb" use="The strongest contrast" from={['Segmented Control', '@ddoemonn/components/segmented-control']}><StrongDemo /></Demo>
          <Demo n={10} name="Tabs" use="Views of the same lesson" from={['Animated Tabs', '@kuratlielia/components/tabs']}><TabsDemo /></Demo>
          <Demo n="10b" name="Vertical tabs" use="For a settings page" from={['Tabs', '@originui/components/tabs']}><VerticalTabsDemo /></Demo>
          <Demo n={11} name="Slider" use="With steps, or smooth" from={['Slider', '@micka_design/components/slider']}><SliderDemo /></Demo>
          <Demo n="11b" name="Vertical slider" use="A larger handle" from={['Slider', '@originui/components/slider']}><VerticalSliderDemo /></Demo>
          <Demo n={12} name="Number field" use="Type freely, or use minus and plus" from={['Number Field', '@coss.com/components/number-field']}><NumberDemo /></Demo>
          <Demo n="12b" name="Quantity stepper" use="Hold to repeat, shakes at the limit" from={['Quantity Stepper', '@arihantcodes_1f7b8c4d/components/quantity-stepper']}><StepperDemo /></Demo>
          <Demo n={13} name="Select" use="Groups, and type to jump" from={['Select', '@micka_design/components/select']}><SelectDemo /></Demo>
          <Demo n="13b" name="Select with a leading tick" use="Some choices are turned off" from={['Select', '@originui/components/select']}><PlainSelectDemo /></Demo>
          <Demo n={14} name="Colour swatches" use="Palettes and pens" from={['Color Swatch Picker', '@hero_ui/components/heroui-color-swatch-picker']}><SwatchDemo {...{ palette, setPalette }} /></Demo>
          <Demo n="14b" name="Any colour" use="Hue, ready colours, or the code" from={['Cromia Swatches', '@arikchakma/components/cromia-swatches']}><ColourDemo /></Demo>
          <Demo n={15} name="Switch" use="Takes effect at once" from={['Switch', '@serafimcloud/components/switch']}><SwitchDemo /></Demo>
          <Demo n="15b" name="Switch, accent colour" use="Uses the palette when on" from={['Switch', '@kemiljk/components/switch']}><AccentSwitchDemo /></Demo>
          <Demo n={16} name="Checkbox" use="With a partly-checked parent" from={['Checkbox', '@pmalay694/components/checkbox']}><CheckboxDemo /></Demo>
          <Demo n="16b" name="Checklist" use="Strikes out what is done" from={['Animated Checkbox', '@tom_ui/components/animated-checkbox']}><StrikeDemo /></Demo>
        </div></section>

        <section id="overlays"><h2>Overlays</h2><div className="grid">
          <Demo n={17} name="Menu" use="Letters work while it is open" from={['Blur Glide Menu', '@henriquegpb/components/microkit-blur-glide-menu']}><MenuDemo /></Demo>
          <Demo n="17b" name="Plain menu" use="Words only" from={['Menu', '@coss.com/components/menu']}><PlainMenuDemo /></Demo>
          <Demo n={18} name="Dialog and full-screen focus" use="Questions, and one drawing at a time" from={['Modal', '@ddoemonn/components/modal']}><DialogDemo /></Demo>
          <Demo n="18b" name="Form dialog" use="Enter saves, Escape cancels" from={['Dialog', '@goosen-x/components/gooseui-dialog']}><FormDialogDemo /></Demo>
          <Demo n={19} name="Side drawer" use="From the side, or the bottom on phones" from={['Adaptive Sheet', '@adit-firdaus/components/sheet']}><DrawerDemo /></Demo>
          <Demo n="19b" name="Bottom drawer" use="Drag the handle down to close" from={['Drawer', '@wensity/components/drawer']}><BottomDemo /></Demo>
          <Demo n={20} name="Command bar" use="Everything from the keyboard" from={['Command Palette', '@infiniterraetincelle/components/command-palette']}><CommandDemo {...look} /></Demo>
          <Demo n="20b" name="Command bar, compact" use="One line for each command" from={['Command Palette', '@sarmaasis/components/command-palette']}><CompactCommandDemo /></Demo>
          <Demo n={21} name="Undo toast" use="Waits while you point at it" from={['Undo Pill', '@arihantcodes_1f7b8c4d/components/undo-pill']}><ToastDemo /></Demo>
          <Demo n="21b" name="Undo toast with a time bar" use="Wider, for longer messages" from={['Held Undo Toast', '@Barely-Designer/components/held-undo-toast']}><HeldDemo /></Demo>
          <Demo n={22} name="Selection toolbar" use="Ask about the words you select" from={['Selection Toolbar', '@aadixc0de/components/selection-toolbar']}><SelectionDemo /></Demo>
          <Demo n="22b" name="Formatting toolbar" use="Select words in the note" from={['Selection Bubble Menu', '@laziekiki/components/selection-bubble-menu']}><NoteEditor label="Note" start="Select a few words of this note to format them. You can also write here: the note is yours." /></Demo>
        </div></section>

        <section id="content"><h2>Content</h2><div className="grid">
          <Demo n={23} name="Lesson player" use="Play, scrub, change speed" from={['MP3 Player', '@deltacomponents/components/mp3-player']}><PlayerBar length={48} steps={['The client says hello and sends its starting number.', 'The server answers with its own number.', 'The client confirms, and the connection is open.']} /></Demo>
          <Demo n="23b" name="Answer read aloud" use="Marks the sentence being read" from={['Audio Answer Player', '@mmrahmanbappi/components/audio-answer-player']}><AnswerPlayer title="Listen to the answer" length={16} sentences={["Water boils at 100 degrees Celsius at sea level.", "Higher up, the air presses less, so it boils sooner.", "In a town at 3,000 metres it boils near 90 degrees."]} /></Demo>
          <Demo n={24} name="Metric card" use="Point at the line to read each day" from={['Stat Card', '@vora-aryan/components/prestige-stat-card']}><MetricCard title="Requests a second" icon={Gauge} text={(2640).toLocaleString('en')} line={{ points: VISITS, labels: DAYS, format: (n) => n.toLocaleString('en') }} /></Demo>
          <Demo n="24b" name="Two metrics" use="A bar, and counted marks" from={['Dual Metric Card', '@noahgdev/components/dashboardcn-dual-metric-card']}><DualMetric title="Learning" periods={PERIODS} /></Demo>
          <Demo n={25} name="Flashcards" use="Turn the card, then rate yourself" from={['Card Flip', '@vllnt/components/vllnt-card-flip']}><Flashcards cards={[{ front: 'What does ACK mean?', back: 'Acknowledged: “I received your message.”' }, { front: 'How many levels does merge sort have for 8 items?', back: 'Three, because 8 halves three times.' }, { front: 'Which gas do leaves take in?', back: 'Carbon dioxide.' }]} /></Demo>
          <Demo n="25b" name="Tilting cards" use="Lean to the mouse, turn when pressed" from={['Flip Card', '@cesaroeduardo/components/flip-card']}><div className="tilts"><TiltCard icon={Atom} front="Atom" back="The smallest part of an element" /><TiltCard icon={Dna} front="DNA" back="The plan for building a cell" /><TiltCard icon={Sigma} front="Sigma" back="Add up everything in the list" /></div></Demo>
          <Demo n={26} name="Data table" use="Press a heading to sort" from={['Data Table 01', '@lglabgreg/components/dashblocks-data-table-01']} wide><DataTable caption="Sorting 100 items" note="Quick sort is the fastest here, bubble sort the slowest." rows={SORTS} columns={[{ key: 'name', label: 'Algorithm' }, { key: 'steps', label: 'Steps', format: (v) => v.toLocaleString('en') }, { key: 'memory', label: 'Extra items' }, { key: 'time', label: 'Time', format: (v) => `${v} ms` }]} /></Demo>
          <Demo n="26b" name="Table with rows that open" use="Search, sort, pages" from={['Data Table', '@wensity/components/data-table']} wide><ExpandableTable sort={{ key: 'lessons', down: true }} words={(r) => Object.values(r).join(' ')} caption="Your topics" note="Open a row to see what to do next." rows={TOPIC_ROWS} detail={(r) => <><p>{r.note}</p><Button size="sm">Practise {r.topic.toLowerCase()}</Button></>} columns={[{ key: 'topic', label: 'Topic' }, { key: 'lessons', label: 'Lessons' }, { key: 'known', label: 'Known', format: (v) => `${v}%` }]} /></Demo>
          <Demo n={27} name="Board cards" use="A picture of each board" from={['Project Card', '@ravikatiyar162/components/project-card']} wide><div className="boards"><BoardCard href="#c27" title="TCP handshake" text="Three messages, and why two are not enough." when="Edited today" picture={<Handshake />} /><BoardCard href="#c27" title="Compound interest and what waiting ten years really costs you" text="A curve you can change." when="Edited yesterday" picture={<Curve />} /><BoardCard href="#c27" title="Trees" text="Depth first, breadth first." when="Edited Dec 12" picture={<Tree />} /></div></Demo>
          <Demo n="27b" name="Board rows" use="Small, with the last edit" from={['Cards Grid', '@kavikatiyar/components/cards-grid']} wide><div className="boards">{([["TCP handshake", "Today", Network], ["Compound interest and what waiting ten years really costs you", "Yesterday", Sigma], ["Cell division", "Dec 18", Dna], ["Sorting", "Dec 14", Tag], ["Atoms", "Dec 12", Atom], ["Reading list", "Dec 2", BookOpen]] as const).map(([t, w, i]) => <BoardRow key={t} href="#c27b" title={t} when={`Edited ${w}`} icon={i} />)}</div></Demo>
          <Demo n={28} name="Empty state" use="Says what to do next" from={['Empty State', '@serafimcloud/components/empty-state']}><EmptyState icons={[FileText, LayoutGrid, Library]} title="No boards yet" action={<Button icon={Plus}>New board</Button>}>A board keeps notes and drawings on one page.</EmptyState></Demo>
          <Demo n="28b" name="Empty state with moving rows" use="Shows what will be here" from={['Empty State', '@shadcnui-blocks/components/empty-state-04']}><MarqueeEmpty icon={Folder} title="No files yet" text="Add a file and ask questions about it." actions={<><Button variant="primary" icon={Plus}>Add a file</Button><Button icon={Link2}>Add a link</Button></>} /></Demo>
          <Demo n={29} name="Error" use="Plain words and one action" from={['AI Error Handler', '@preetsuthar17/components/ai-error-handler']}><ErrorDemo /></Demo>
          <Demo n="29b" name="Alert" use="One line" from={['Alert', '@serafimcloud/components/alert']}><div className="stack slim"><Alert tone="bad">The file could not be read.</Alert><Alert tone="warn">You are offline. New answers will wait.</Alert><Alert tone="good">Your board is saved.</Alert></div></Demo>
          <Demo n={30} name="Loading" use="Nothing jumps when the content arrives" from={['Skeleton Swap', '@ddoemonn/components/skeleton-swap']}><LoadingDemo /></Demo>
          <Demo n="30b" name="Loading card" use="The shape of what is coming" from={['Skeleton Loader', '@animbits/components/loaders-skeleton']}><CardLoadingDemo /></Demo>
          <Demo n={31} name="File upload" use="Progress, failure and retry for each file" from={['File Drop', '@infiniterraetincelle/components/file-drop']}><FilesDemo /></Demo>
          <Demo n="31b" name="Quiet file drop" use="A small drop area" from={['File Dropzone', '@amankaushik481/components/file-dropzone']}><FilesDemo quiet /></Demo>
          <Demo n={32} name="Scroll bar, primary" use="The page, the chat, a lesson"><PrimaryScroll /></Demo>
          <Demo n="32b" name="Scroll bar, secondary" use="Lists, menus, code and tables inside a page"><SecondaryScroll /></Demo>
          <Demo n={33} name="Log in" use="Any password but “letmein12” is refused here"><LoginForm onSubmit={sampleLogin} /></Demo>
          <Demo n="33b" name="Account" use="Log out, new password, delete" wide><Account username="sam" onLogOut={sampleOk} onChangePassword={sampleOk} onDelete={(p) => sampleLogin('login', 'sam', p)} /></Demo>
          <Demo n="33c" name="Model use" use="Calls, failures, tokens and speed per model" wide><Usage rows={[
            { model: 'openai/gpt-oss-120b', calls: 1284, failed: 31, tokens: 2145300, typical_ms: 2400, slow_ms: 21800 },
            { model: 'gemini-3.5-flash', calls: 96, failed: 4, tokens: 188200, typical_ms: 3900, slow_ms: 12100 },
            { model: 'qwen3:4b', calls: 2, failed: 2, tokens: 0, typical_ms: null, slow_ms: null },
          ]} /></Demo>
          <Demo n={34} name="AI and keys" use="Who answers each need, your own keys, and the privacy page. Nothing typed here is sent" wide><KeysDemo start={KEYS} /></Demo>
          <Demo n="34b" name="AI and keys, before the first key" use="“Add a key” leads through the privacy page once" wide><KeysDemo start={{ ...KEYS, agreed: false, keys: [], choices: {} }} /></Demo>
        </div></section>
      </main>
      <Toaster />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><Page /></StrictMode>)
