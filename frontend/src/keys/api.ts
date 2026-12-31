import { useEffect, useState } from 'react'

export type Need = 'answers' | 'visuals' | 'helpers' | 'pictures' | 'speech'
/** A saved key, without the key itself: the server never sends that. */
export type SavedKey = { id: string; name: string; company: string | null; host: string; day_limit: number | null; used: number; readable: boolean }
export type KeysState = {
  page: number
  agreed: boolean
  companies: { name: string; rules: string; speech: boolean }[]
  keys: SavedKey[]
  /** What the person chose. A need that is not here uses the shared models. */
  choices: Partial<Record<Need, { key_id: string; model: string }>>
  /** The model Aurora uses itself, for each need and company. */
  tested: Record<Need, Record<string, string>>
}
export type Checked = { good: boolean; text: string }
export type Actions = {
  /** Changes something. Resolves to what went wrong, or null. */
  send: (method: string, path: string, body?: unknown) => Promise<string | null>
  check: (need: Need) => Promise<Checked>
}

async function call(method: string, path: string, body?: unknown) {
  const r = await fetch(`/api/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const answer = await r.json().catch(() => null)
  if (!r.ok) throw new Error(typeof answer?.detail === 'string' ? answer.detail : 'That could not be saved. Check that the app is running, then try again.')
  return answer
}
const why = (e: unknown) => (e instanceof TypeError ? "The app's server is not answering. Check that it is running, then try again." : e instanceof Error ? e.message : String(e))

export function useKeys(): { state: KeysState | null; error: string | null; load: () => Promise<void> } & Actions {
  const [state, setState] = useState<KeysState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => call('GET', 'keys').then((s) => { setState(s); setError(null) }, (e) => setError(why(e)))
  useEffect(() => { void load() }, [])
  return {
    state, error, load,
    send: (method, path, body) => call(method, path, body).then((s) => { setState(s); return null }, why),
    check: (need) => call('POST', `needs/${need}/check`).then((r) => { setState(r.state); return { good: r.good, text: r.text } }, (e) => ({ good: false, text: why(e) })),
  }
}
