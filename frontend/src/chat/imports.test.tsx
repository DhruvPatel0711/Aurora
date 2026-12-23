import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useImports } from './imports'
import { deleteDocument, fetchChatDocuments } from './socket'

vi.mock('./socket', () => ({ deleteDocument: vi.fn(async () => {}), fetchChatDocuments: vi.fn(async () => []) }))

let sent: { url: string; body: FormData }[] = []
let answers: { status: number; json: object }[] = []
class FakeXhr {
  upload = {}; status = 0; responseText = ''; response: unknown = null; url = ''
  onload = () => {}; onerror = () => {}; onabort = () => {}
  open(_: string, url: string) { this.url = url }
  setRequestHeader() {}
  abort() { this.onabort() }
  send(body: FormData) {
    sent.push({ url: this.url, body })
    const a = answers.shift()
    if (!a) return // still on its way
    this.status = a.status; this.responseText = JSON.stringify(a.json); this.response = a.json
    queueMicrotask(() => this.onload())
  }
}
const doc = (status: string) => ({ id: 'd1', title: 'a.txt', kind: 'txt', source: 'a.txt', status, error: status === 'failed' ? 'No text.' : null, n_chunks: 2 })
const file = (name = 'a.txt') => new File(['x'], name)
beforeEach(() => { sent = []; answers = []; vi.stubGlobal('XMLHttpRequest', FakeXhr); vi.mocked(deleteDocument).mockClear() })
afterEach(() => vi.unstubAllGlobals())

test('a file that could not be read is sent again to the chat it was for, and the failed copy goes first', async () => {
  answers = [{ status: 200, json: doc('processing') }, { status: 200, json: doc('processing') }]
  vi.mocked(fetchChatDocuments).mockResolvedValue([doc('failed')] as never)
  let chat = 'c1'
  const { result } = renderHook(() => useImports(async () => chat))
  await act(() => result.current.add([file()]))
  await waitFor(() => expect(result.current.items[0].state).toBe('failed'), { timeout: 3000 })
  chat = 'c2' // the reader went to another chat
  vi.mocked(fetchChatDocuments).mockResolvedValue([doc('ready')] as never)
  await act(() => result.current.retry(result.current.items[0].key))
  expect(deleteDocument).toHaveBeenCalledWith('d1')
  expect(sent.map((s) => s.url)).toEqual([expect.stringContaining('c1'), expect.stringContaining('c1')])
  await waitFor(() => expect(result.current.items[0].state).toBe('ready'), { timeout: 3000 })
})

test('a kind the server refuses, and a file over the limit, offer no retry', async () => {
  answers = [{ status: 415, json: { detail: '.exe files cannot be read' } }]
  const { result } = renderHook(() => useImports(async () => 'c1'))
  const big = file('big.pdf')
  Object.defineProperty(big, 'size', { value: 51 * 1024 * 1024 })
  await act(() => result.current.add([file('a.exe'), big]))
  expect(result.current.items.map((i) => [i.state, !!i.retry, i.detail])).toEqual([['failed', false, '.exe files cannot be read'], ['failed', false, 'It is larger than 50 MB.']])
  expect(sent).toHaveLength(1)
})

test('a file taken off the list while it waits is never sent', async () => {
  const { result } = renderHook(() => useImports(async () => 'c1'))
  let all: Promise<void>
  await act(async () => { all = result.current.add([file('a.txt'), file('b.txt')]); await Promise.resolve() })
  await waitFor(() => expect(result.current.items.map((i) => i.state)).toEqual(['uploading', 'waiting']))
  act(() => result.current.dismiss(result.current.items[1].key))
  await act(async () => { result.current.dismiss(result.current.items[0].key); await all })
  expect(sent).toHaveLength(1)
  expect(result.current.items).toEqual([])
})
