import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { choose } from '../test-choose'
import type { Actions, KeysState } from './api'
import { useKeys } from './api'
import { OwnKeys } from './OwnKeys'
import { KEYS } from './sample'

const SECRET = 'sk-made-up-0123456789'
const EMPTY: KeysState = { ...KEYS, agreed: false, keys: [], choices: {} }

function show(state: KeysState, failed: string | null = null) {
  const send = vi.fn(async (_method: string, _path: string, _body?: unknown) => failed)
  const actions: Actions = { send, check: vi.fn(async () => ({ good: true, text: 'It answers.' })) }
  const view = render(<OwnKeys state={state} actions={actions} />)
  return { ...view, send, actions, again: (s: KeysState) => view.rerender(<OwnKeys state={s} actions={actions} />) }
}
const row = (name: string) => within(screen.getByRole('group', { name }))

test('the first key leads through the privacy page, and one click agrees', async () => {
  const { send, again } = show(EMPTY)
  fireEvent.click(screen.getByRole('button', { name: 'Add a key' }))
  expect(screen.queryByLabelText('Key')).toBeNull()
  const page = screen.getByRole('dialog', { name: 'Your privacy' })
  expect(within(page).getByRole('link', { name: 'Groq' })).toHaveAttribute('href', 'https://console.groq.com/docs/your-data')
  fireEvent.click(within(page).getByRole('button', { name: 'I agree' }))
  expect(send).toHaveBeenCalledWith('PUT', 'keys/agreement', { page: 1 })
  again({ ...EMPTY, agreed: true })
  expect(await screen.findByLabelText('Key')).toBeInTheDocument()
})

test('a key is sent once and is gone from the page; a refusal is said and keeps the form', async () => {
  const { send, container } = show({ ...EMPTY, agreed: true })
  fireEvent.click(screen.getByRole('button', { name: 'Add a key' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save the key' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Paste the key first.')
  choose('Company', /^Other/)
  fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'https://ai.example.com/v1' } })
  fireEvent.change(screen.getByLabelText('Key'), { target: { value: SECRET } })
  expect(screen.getByLabelText('Key')).toHaveAttribute('type', 'password')
  send.mockResolvedValueOnce('This address was not found on the public internet.')
  fireEvent.click(screen.getByRole('button', { name: 'Save the key' }))
  expect(await screen.findByText(/public internet/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Save the key' }))
  await waitFor(() => expect(screen.queryByLabelText('Key')).toBeNull())
  expect(send).toHaveBeenLastCalledWith('POST', 'keys', { company: 'Other', address: 'https://ai.example.com/v1', name: '', key: SECRET })
  expect(container.innerHTML).not.toContain(SECRET)
})

test('a need moves to an own key with the model Aurora uses there, and back to the shared ones', () => {
  const { send } = show(KEYS)
  const visuals = row('Visuals and lessons')
  fireEvent.click(visuals.getByRole('radio', { name: 'Your key' }))
  expect(send).not.toHaveBeenCalled() // nothing is saved before a key is chosen
  fireEvent.click(visuals.getByRole('combobox', { name: /^Company/ }))
  fireEvent.click(visuals.getByRole('option', { name: /^Groq, “Voice”/ }))
  expect(send).toHaveBeenLastCalledWith('PUT', 'needs/visuals', { key_id: 'v', model: 'openai/gpt-oss-120b' })
  fireEvent.click(row('Answers').getByRole('radio', { name: 'Shared' }))
  expect(send).toHaveBeenLastCalledWith('DELETE', 'needs/answers')
})

test('a model is saved when the field is left, and Escape brings the old one back', () => {
  const { send } = show(KEYS)
  const model = row('Answers').getByLabelText('Model')
  fireEvent.change(model, { target: { value: 'x' } })
  fireEvent.keyDown(model, { key: 'Escape' })
  expect(model).toHaveValue('gemini-3.5-flash')
  fireEvent.blur(model)
  expect(send).not.toHaveBeenCalled()
  fireEvent.change(model, { target: { value: ' gemini-new ' } })
  fireEvent.blur(model)
  expect(send).toHaveBeenLastCalledWith('PUT', 'needs/answers', { key_id: 'g', model: 'gemini-new' })
})

test('speech offers only companies that can do it, says when the limit is reached, and can be checked', async () => {
  const { actions } = show(KEYS)
  const speech = row('Speech to text')
  expect(speech.getByRole('status')).toHaveTextContent('The limit of this key is reached')
  fireEvent.click(speech.getByRole('combobox', { name: /^Company/ }))
  expect(speech.queryByRole('option', { name: /Gemini/ })).toBeNull()
  fireEvent.click(speech.getByRole('button', { name: 'Check it, 1 call' }))
  expect(await speech.findByText('It answers.')).toBeInTheDocument()
  expect(actions.check).toHaveBeenCalledWith('speech')
})

test('removing asks in its place and says what it changes; replacing sends only the new key', async () => {
  const { send } = show(KEYS)
  fireEvent.click(screen.getByRole('button', { name: 'Remove Voice' }))
  const ask = within(screen.getByRole('group', { name: 'Remove Voice' }))
  expect(ask.getByText(/speech to text/)).toBeInTheDocument()
  expect(send).not.toHaveBeenCalled()
  fireEvent.click(ask.getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(send).toHaveBeenCalledWith('DELETE', 'keys/v'))
  fireEvent.click(screen.getByRole('button', { name: 'Replace Google Gemini' }))
  fireEvent.change(screen.getByLabelText('New key for generativelanguage.googleapis.com'), { target: { value: SECRET } })
  fireEvent.click(screen.getByRole('button', { name: 'Save the key' }))
  await waitFor(() => expect(send).toHaveBeenCalledWith('PUT', 'keys/g', { key: SECRET }))
})

test('the limit of a key can be changed or taken away', () => {
  const { send } = show(KEYS)
  choose('Limit for Google Gemini', /^500/)
  expect(send).toHaveBeenLastCalledWith('PUT', 'keys/g/limit', { day_limit: 500 })
  choose('Limit for Google Gemini', /^No limit/)
  expect(send).toHaveBeenLastCalledWith('PUT', 'keys/g/limit', { day_limit: null })
})

test('taking the agreement back pauses the keys', async () => {
  const { send, again } = show(KEYS)
  fireEvent.click(screen.getByRole('button', { name: 'Read it again' }))
  fireEvent.click(screen.getByRole('button', { name: 'Take it back' }))
  await waitFor(() => expect(send).toHaveBeenCalledWith('PUT', 'keys/agreement', { page: null }))
  again({ ...KEYS, agreed: false })
  expect(row('Answers').getByRole('status')).toHaveTextContent('Paused until you agree')
  expect(row('Answers').getByRole('button', { name: 'Check it, 1 call' })).toBeDisabled()
})

test('no automatic accessibility violations, with a form and the page open', async () => {
  const { container } = show(KEYS)
  const check = async () => (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
  fireEvent.click(screen.getByRole('button', { name: 'Add a key' }))
  expect(await check()).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Read it again' }))
  expect(await check()).toEqual([])
})

test('the server is told and its answer is shown; its words are the error', async () => {
  const fetched = vi.fn(async (_url: string, init?: RequestInit) => (init?.method === 'POST' ? { ok: false, json: async () => ({ detail: 'You have 20 keys. Remove one first.' }) } : { ok: true, json: async () => KEYS }))
  vi.stubGlobal('fetch', fetched)
  let keys: ReturnType<typeof useKeys> | undefined
  function Probe() { keys = useKeys(); return <p>{keys.state ? 'ready' : 'waiting'}</p> }
  render(<Probe />)
  await screen.findByText('ready')
  expect(await keys!.send('POST', 'keys', { key: SECRET })).toBe('You have 20 keys. Remove one first.')
  vi.unstubAllGlobals()
})
