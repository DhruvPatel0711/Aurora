import { Check, KeyRound, Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../ui/Button'
import { Segmented } from '../ui/Segmented'
import { Select } from '../ui/Select'
import type { Actions, Checked, KeysState, Need, SavedKey } from './api'
import { Privacy } from './Privacy'

const OTHER = 'Other'
const DAYS = [20, 60, 100, 200, 500, 1000]
const limits = (day: number | null) => [...[...new Set([...DAYS, ...(day ? [day] : [])])].sort((a, b) => a - b).map((n) => ({ id: String(n), label: `${n} calls a day` })), { id: '', label: 'No limit', note: 'Aurora does not hold back costs' }]

const NEEDS: Record<Need, { title: string; about: string; shared: string }> = {
  answers: { title: 'Answers', about: 'The tutor talks to you, searches your files and uses its tools.', shared: 'Groq, then Google Gemini, then Ollama on this computer' },
  visuals: { title: 'Visuals and lessons', about: 'Drawings, calculators and animated lessons.', shared: 'Groq, then Google Gemini, then Ollama on this computer' },
  helpers: { title: 'Small helper jobs', about: 'Quizzes and grading, checking sources, and notes about how you learn.', shared: 'Groq, then Google Gemini, then Ollama on this computer' },
  pictures: { title: 'Pictures', about: 'Questions about pictures, and reading the ones you upload.', shared: 'Google Gemini, then Groq' },
  speech: { title: 'Speech to text', about: 'What you say into the microphone becomes words.', shared: 'Groq' },
}
const used = (k: SavedKey) => k.day_limit !== null && k.used >= k.day_limit
const WHO = [{ id: 'shared', label: 'Shared' }, { id: 'own', label: 'Your key' }] as const

const Note = ({ good, children }: { good?: boolean; children: ReactNode }) => <span className={good ? 'keys-note good' : 'keys-note'}>{good ? <Check size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}<span>{children}</span></span>

/** One need: the shared models or a key of your own, with its company and its model. A choice is saved once it is complete. */
function NeedRow({ need, state: s, actions, onAdd }: { need: Need; state: KeysState; actions: Actions; onAdd: () => void }) {
  const id = useId()
  const text = NEEDS[need], choice = s.choices[need]
  const [own, setOwn] = useState(!!choice)
  const [key, setKey] = useState(choice?.key_id ?? '')
  const [model, setModel] = useState(choice?.model ?? '')
  const [wrong, setWrong] = useState<string | null>(null)
  const [checked, setChecked] = useState<Checked | 'busy' | null>(null)
  const saved = choice ? `${choice.key_id} ${choice.model}` : ''
  useEffect(() => { // also when the key behind it was removed
    if (choice) { setOwn(true); setKey(choice.key_id); setModel(choice.model) } else setOwn(false)
    setChecked(null)
  }, [saved]) // eslint-disable-line react-hooks/exhaustive-deps
  const speaks = (k: SavedKey) => need !== 'speech' || (s.companies.find((c) => c.name === k.company)?.speech ?? true)
  const keys = s.keys.filter(speaks)
  const chosen = keys.find((k) => k.id === key)
  const tested = (k?: SavedKey) => (k?.company && s.tested[need][k.company]) || ''

  const save = async (k: string, m: string) => {
    if (!k || !m.trim() || `${k} ${m.trim()}` === saved) return
    setWrong(await actions.send('PUT', `needs/${need}`, { key_id: k, model: m.trim() }))
  }
  const pick = (k: string) => {
    const next = keys.find((x) => x.id === k), before = tested(chosen)
    const m = !model || model === before ? tested(next) : model // a model someone typed stays
    setKey(k); setModel(m); setChecked(null); void save(k, m)
  }
  const who = async (to: string) => {
    setWrong(null); setChecked(null)
    if (to === 'own') { setOwn(true); if (chosen) void save(key, model); else if (keys.length === 1) pick(keys[0].id); return }
    setOwn(false)
    if (!choice) return
    const failed = await actions.send('DELETE', `needs/${need}`)
    if (failed) { setOwn(true); setWrong(failed) }
  }
  const check = async () => { setChecked('busy'); setChecked(await actions.check(need)) }
  const stuck = !s.agreed ? 'Paused until you agree to the privacy page below.' : !keys.length ? null : !chosen ? 'Choose a key.' : !chosen.readable ? 'This key can no longer be read. Replace it below.' : !choice ? 'Type the name of the model.' : used(chosen) ? 'The limit of this key is reached. The shared models answer for now.' : null
  return (
    <div className="setting" role="group" aria-labelledby={`${id}-t`}>
      <div className="setting-label"><span id={`${id}-t`}>{text.title}</span><p className="hint">{text.about}</p>{need === 'speech' && <p className="hint">We recommend a key of its own for voice.</p>}</div>
      <div className="setting-control">
        <Segmented label={`Who answers: ${text.title}`} options={[...WHO]} value={own ? 'own' : 'shared'} onChange={(to) => void who(to)} />
        {!own && <p className="hint">{text.shared}.</p>}
        {own && !keys.length && <div className="keys-none"><p className="hint">{s.keys.length ? 'The companies of your keys do not offer this. Add another key.' : 'Add a key first.'}</p><Button size="sm" icon={Plus} onClick={onAdd}>Add a key</Button></div>}
        {own && keys.length > 0 && (
          <div className="keys-own">
            <Select label="Company" value={key} options={keys.map((k) => ({ id: k.id, label: k.company && k.company !== k.name ? `${k.company}, “${k.name}”` : k.name, note: k.host }))} onChange={pick} />
            <div className="au-field">
              <label htmlFor={`${id}-m`}>Model</label>
              <input id={`${id}-m`} type="text" className="au-input" value={model} maxLength={100} placeholder="As the company writes it" spellCheck={false} autoComplete="off" autoCapitalize="none" disabled={!chosen} onChange={(e) => { setModel(e.target.value); setChecked(null) }} onBlur={() => void save(key, model)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(key, model) } if (e.key === 'Escape' && choice) setModel(choice.model) }} />
            </div>
            <div className="keys-said" role="status">
              {stuck && <Note>{stuck}</Note>}
              {!stuck && <p className="hint">{model === tested(chosen) ? 'Aurora uses this model itself. ' : 'Not tested with Aurora. '}Without an answer, the shared models take over: {text.shared}.</p>}
              {checked && checked !== 'busy' && <Note good={checked.good}>{checked.text}</Note>}
            </div>
            <div className="keys-check"><Button size="sm" loading={checked === 'busy'} disabled={!choice || !s.agreed || !chosen?.readable} onClick={() => void check()}>{checked === 'busy' ? 'Checking' : 'Check it, 1 call'}</Button><small>Sends something made up. It may cost a little.</small></div>
          </div>
        )}
        {wrong && <p className="keys-wrong" role="alert">{wrong}</p>}
      </div>
    </div>
  )
}

/** A key is typed here once. The page forgets it as soon as it is sent. */
function KeyForm({ state: s, replace, actions, onDone }: { state: KeysState; replace?: SavedKey; actions: Actions; onDone: () => void }) {
  const id = useId()
  const [company, setCompany] = useState(s.companies[0]?.name ?? OTHER)
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => { if (replace) box.current?.focus() }, [replace])
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!key.trim()) { setWrong('Paste the key first.'); return box.current?.focus() }
    setBusy(true)
    const failed = replace ? await actions.send('PUT', `keys/${replace.id}`, { key }) : await actions.send('POST', 'keys', { company, address: company === OTHER ? address : '', name, key })
    setBusy(false)
    if (failed) setWrong(failed)
    else { setKey(''); onDone() }
  }
  return (
    <form className="keys-form" aria-label={replace ? `Replace ${replace.name}` : 'Add a key'} onSubmit={(e) => void save(e)} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) onDone() }}>
      {!replace && <Select label="Company" value={company} options={[...s.companies.map((c) => ({ id: c.name, label: c.name })), { id: OTHER, label: OTHER, note: 'Any company that speaks the OpenAI format' }]} onChange={(c) => { setCompany(c); setWrong(null) }} />}
      {!replace && company === OTHER && <div className="au-field"><label htmlFor={`${id}-a`}>Address</label><input id={`${id}-a`} type="text" className="au-input" value={address} maxLength={500} placeholder="https://api.example.com/v1" spellCheck={false} autoComplete="off" autoCapitalize="none" onChange={(e) => { setAddress(e.target.value); setWrong(null) }} /></div>}
      <div className="au-field">
        <label htmlFor={`${id}-k`}>{replace ? `New key for ${replace.host}` : 'Key'}</label>
        <input id={`${id}-k`} ref={box} type="password" className="au-input" value={key} maxLength={2000} autoComplete="off" spellCheck={false} aria-invalid={!!wrong} aria-describedby={`${id}-h ${id}-w`} onChange={(e) => { setKey(e.target.value); setWrong(null) }} />
        <small id={`${id}-h`}>Saved encrypted. Aurora never shows it again and sends it only to this company.</small>
        {window.isSecureContext === false && <Note>This connection is not encrypted, so others on this Wi-Fi could read the key. Add it on the computer that runs Aurora.</Note>}
      </div>
      {!replace && <div className="au-field"><label htmlFor={`${id}-n`}>Name, if you like</label><input id={`${id}-n`} type="text" className="au-input" value={name} maxLength={40} placeholder={company === OTHER ? 'My company' : company} spellCheck={false} autoComplete="off" onChange={(e) => { setName(e.target.value); setWrong(null) }} /><small>For voice we recommend a key of its own. You see its cost apart, and can remove it alone.</small></div>}
      <p id={`${id}-w`} className="keys-wrong" role="alert">{wrong}</p>
      <div className="keys-buttons"><Button onClick={onDone}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>Save the key</Button></div>
    </form>
  )
}

function KeyRow({ k, state, actions }: { k: SavedKey; state: KeysState; actions: Actions }) {
  const [doing, setDoing] = useState<'replace' | 'remove' | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const row = useRef<HTMLLIElement>(null)
  const back = () => { setDoing(null); requestAnimationFrame(() => row.current?.querySelector<HTMLElement>('[data-first]')?.focus()) }
  const remove = async () => { setBusy(true); const failed = await actions.send('DELETE', `keys/${k.id}`); setBusy(false); if (failed) { setWrong(failed); back() } }
  const uses = (Object.keys(NEEDS) as Need[]).filter((n) => state.choices[n]?.key_id === k.id).map((n) => NEEDS[n].title.toLowerCase())
  return (
    <li ref={row}>
      <div className="keys-row">
        <KeyRound size={16} aria-hidden="true" />
        <span className="keys-name"><strong>{k.name}</strong><small>{k.host}</small><small>{k.day_limit === null ? `${k.used} calls in the last 24 hours` : `${k.used} of ${k.day_limit} calls used in the last 24 hours`}</small></span>
        <Select hideLabel label={`Limit for ${k.name}`} value={k.day_limit === null ? '' : String(k.day_limit)} options={limits(k.day_limit)} onChange={(d) => void actions.send('PUT', `keys/${k.id}/limit`, { day_limit: d ? Number(d) : null }).then(setWrong)} />
        <span className="keys-acts"><Button size="sm" data-first="" aria-label={`Replace ${k.name}`} onClick={() => setDoing('replace')}>Replace</Button><Button size="sm" variant="danger-outline" aria-label={`Remove ${k.name}`} onClick={() => setDoing('remove')}>Remove</Button></span>
      </div>
      {!k.readable && <Note>This key can no longer be read. Replace it with a new copy.</Note>}
      {k.readable && used(k) && <Note>The limit is reached. The shared models answer until calls from a day ago drop out.</Note>}
      {wrong && <p className="keys-wrong" role="alert">{wrong}</p>}
      {doing === 'replace' && <KeyForm state={state} replace={k} actions={actions} onDone={back} />}
      {doing === 'remove' && (
        <div className="keys-form" role="group" aria-label={`Remove ${k.name}`} onKeyDown={(e) => { if (e.key === 'Escape') back() }}>
          <p>Remove the key “{k.name}”? {uses.length > 0 && `The shared models then answer for: ${uses.join(', ')}. `}Aurora cannot show it to you. To use it again you need a copy of your own.</p>
          <div className="keys-buttons"><Button autoFocus onClick={back}>Keep</Button><Button variant="danger" loading={busy} onClick={() => void remove()}>Remove</Button></div>
        </div>
      )}
    </li>
  )
}

/** Who answers each need, your keys, and the privacy page. It shows `state` and asks through `actions`; it keeps nothing itself. */
export function OwnKeys({ state: s, actions }: { state: KeysState; actions: Actions }) {
  const [reading, setReading] = useState<'read' | 'add' | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState<string | null>(null)
  const keys = useRef<HTMLElement>(null)
  const add = () => {
    if (!s.agreed) { setWrong(null); return setReading('add') }
    setAdding(true)
    requestAnimationFrame(() => { const first = keys.current?.querySelector<HTMLElement>('.keys-add button'); first?.focus(); first?.scrollIntoView?.({ block: 'center' }) })
  }
  const answer = async (agree: boolean) => {
    setBusy(true)
    const failed = await actions.send('PUT', 'keys/agreement', { page: agree ? s.page : null })
    setBusy(false); setWrong(failed)
    if (failed) return
    if (agree && reading === 'add') setAdding(true)
    if (!agree) setAdding(false)
    setReading(null)
  }
  return (
    <div className="keys">
      <section aria-labelledby="keys-answers">
        <h2 id="keys-answers">What answers</h2>
        <p className="hint">For each need: the shared models everyone here uses, or a company of your own. Changes are saved at once.</p>
        {(Object.keys(NEEDS) as Need[]).map((n) => <NeedRow key={n} need={n} state={s} actions={actions} onAdd={add} />)}
        <p className="hint">Two parts stay on this computer and cannot be changed: the search in your files, which was prepared with one fixed model, and the natural voice.</p>
      </section>
      <section aria-labelledby="keys-yours" ref={keys}>
        <h2 id="keys-yours">Your keys</h2>
        <p className="hint">Only your account uses them. One key can serve several needs, and one message can take several calls. The limit counts all of them.</p>
        {s.keys.length > 0 && <ul className="keys-list">{s.keys.map((k) => <KeyRow key={k.id} k={k} state={s} actions={actions} />)}</ul>}
        <div className="keys-add">{adding ? <KeyForm state={s} actions={actions} onDone={() => setAdding(false)} /> : <Button icon={Plus} onClick={add}>Add a key</Button>}</div>
      </section>
      <section aria-labelledby="keys-privacy">
        <h2 id="keys-privacy">Privacy</h2>
        <div className="keys-agreed"><p>{s.agreed ? 'You agreed to the privacy page. Aurora may use the keys you chose.' : 'Your own keys are used only after you agree to the privacy page.'}</p><Button onClick={() => { setWrong(null); setReading('read') }}>{s.agreed ? 'Read it again' : 'Read and agree'}</Button></div>
      </section>
      <Privacy open={!!reading} agreed={s.agreed} busy={busy} companies={s.companies} error={wrong} onAnswer={(a) => void answer(a)} onClose={() => setReading(null)} />
    </div>
  )
}
