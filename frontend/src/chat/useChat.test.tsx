import { act, renderHook, waitFor } from '@testing-library/react'
import { useChats } from '../shell/chats'
import { useChat } from './useChat'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

class FakeSocket {
  static OPEN = 1
  static last: FakeSocket
  readyState = 1
  onopen?: () => void
  onmessage?: (m: { data: string }) => void
  onclose?: () => void
  send = vi.fn()
  close = vi.fn()
  constructor() { FakeSocket.last = this; setTimeout(() => this.onopen?.(), 0) }
  say(e: object) { this.onmessage?.({ data: JSON.stringify(e) }) }
}

let server: { list: object[]; messages: Record<string, { id: string; role: string; content: string }[]> }
beforeEach(() => {
  server = {
    list: [{ id: A, title: 'A', updated_at: '' }, { id: B, title: 'B', updated_at: '' }],
    messages: { [A]: [], [B]: [{ id: 'b1', role: 'assistant', content: 'Answer in B' }] },
  }
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const id = /conversations\/([^/]+)\/messages/.exec(url)?.[1]
    return { ok: true, json: async () => (id ? server.messages[id] : url === '/api/conversations' ? server.list : {}) }
  }))
  useChats.setState({ list: [], answering: null })
  location.hash = `#/c/${A}`
})
afterEach(() => vi.unstubAllGlobals())

const asked = async () => {
  const view = renderHook(() => useChat())
  await act(async () => { await view.result.current.open(A) })
  act(() => { view.result.current.send('why?'); FakeSocket.last.say({ type: 'conversation', id: A }); FakeSocket.last.say({ type: 'token', text: 'Be' }) })
  expect(view.result.current.messages.at(-1)?.content).toBe('Be')
  return view
}

test('words for one chat never land in another, and the answer is there on return', async () => {
  const { result } = await asked()
  await act(async () => { await result.current.open(B) })
  act(() => FakeSocket.last.say({ type: 'token', text: 'cause' }))
  expect(result.current.messages.map((m) => m.content)).toEqual(['Answer in B'])
  expect(result.current.here).toBe(false)
  expect(result.current.streaming).toBe(true)

  server.messages[A] = [{ id: 'a1', role: 'user', content: 'why?' }]
  await act(async () => { await result.current.open(A) })
  expect(result.current.here).toBe(true) // reopened halfway: it waits
  server.messages[A].push({ id: 'a2', role: 'assistant', content: 'Because.' })
  await act(async () => { FakeSocket.last.say({ type: 'message_done', message_id: 'a2', provider: null, model: null, fallback_used: false }) })
  await waitFor(() => expect(result.current.messages.at(-1)?.content).toBe('Because.'))
  expect(result.current.streaming).toBe(false)
})

test('when the connection drops, it waits for the server to finish and then shows the answer', async () => {
  const { result } = await asked()
  server.list = [{ id: A, title: 'A', updated_at: '', answering: true }]
  act(() => FakeSocket.last.onclose?.())
  expect(result.current.streaming).toBe(true)
  expect(result.current.messages.some((m) => m.id === 'streaming')).toBe(false)
  server.messages[A] = [{ id: 'a1', role: 'user', content: 'why?' }, { id: 'a2', role: 'assistant', content: 'Because.' }]
  server.list = [{ id: A, title: 'A', updated_at: '', answering: false }]
  await act(async () => { useChats.getState().refresh() })
  await waitFor(() => expect(result.current.messages.at(-1)?.content).toBe('Because.'))
  expect(result.current.streaming).toBe(false)
})

test('leaving the chat page mid-answer leaves the spinner to the server', async () => {
  const { unmount } = await asked()
  unmount()
  expect(useChats.getState().answering).toBeNull()
  expect(useChats.getState().list.find((c) => c.id === A)?.answering).toBe(true)
})

test('an answer can be stopped only from the chat it belongs to, and its words stay', async () => {
  const { result } = await asked()
  await act(async () => { await result.current.open(B) })
  expect(result.current.stop).toBeUndefined()
  await act(async () => { await result.current.open(A) })
  expect(result.current.stop).toBeDefined()

  const again = await asked()
  act(() => again.result.current.stop?.())
  expect(JSON.parse(FakeSocket.last.send.mock.lastCall![0])).toEqual({ type: 'stop' })
  act(() => FakeSocket.last.say({ type: 'message_done', message_id: 'a9', provider: null, model: null, fallback_used: false }))
  expect(again.result.current.messages.at(-1)).toMatchObject({ id: 'a9', content: 'Be' })
  expect(again.result.current.stop).toBeUndefined()
  expect(again.result.current.error).toBeNull()
})
