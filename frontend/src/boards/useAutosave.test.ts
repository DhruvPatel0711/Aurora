import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addBlocks, useBoard } from './store'
import { emptyDoc, type Block } from './types'
import { saveNow } from './useAutosave'

const block = (id: string): Block => ({ id, type: 'note', x: 0, y: 0, w: 200, h: 100, data: { text: id } })
const add = (id: string) => useBoard.getState().commit(addBlocks(useBoard.getState().doc, [block(id)]))
const flush = () => new Promise((r) => setTimeout(r, 0))

/** A server like the real one: it refuses an old version, and answers when the test says so. */
let server: { version: number; bodies: { version: number; title: string; doc: { blocks: Block[] } }[]; answer: (() => void)[] }
beforeEach(() => {
  server = { version: 1, bodies: [], answer: [] }
  useBoard.getState().load({ id: 'b', title: 'T', conversation_id: 'c', version: 1, doc: emptyDoc() })
  vi.stubGlobal('fetch', (_: string, init: RequestInit) => new Promise((resolve) => {
    const body = JSON.parse(String(init.body))
    server.bodies.push(body)
    server.answer.push(() => {
      if (body.version !== server.version) return resolve(new Response('{}', { status: 409 }))
      server.version += 1
      resolve(new Response(JSON.stringify({ version: server.version, title: body.title }), { status: 200 }))
    })
  }))
})
afterEach(() => vi.unstubAllGlobals())

test('an edit made during a slow save is saved after it, with the new version', async () => {
  add('a')
  const first = saveNow()
  await flush()
  add('b')
  const second = saveNow()
  await flush()
  expect(server.bodies).toHaveLength(1) // the second waits for the first
  server.answer[0]()
  await first
  await flush()
  server.answer[1]()
  await second
  expect(server.bodies[1].version).toBe(2)
  expect(server.bodies[1].doc.blocks.map((b) => b.id)).toEqual(['a', 'b'])
  expect(useBoard.getState().dirty).toBe(false)
})

test('a title typed during a save is kept and still to be saved', async () => {
  add('a')
  const first = saveNow()
  await flush()
  useBoard.setState((s) => ({ info: s.info && { ...s.info, title: 'New' }, dirty: true }))
  server.answer[0]()
  await first
  expect(useBoard.getState().info?.title).toBe('New')
  expect(useBoard.getState().dirty).toBe(true)
})

test('a real change in another tab is still reported, and does not block later saves', async () => {
  server.version = 5
  add('a')
  const stale = saveNow()
  await flush()
  server.answer[0]()
  await expect(stale).rejects.toThrow('This board changed in another tab.')
  void saveNow().catch(() => {})
  await flush()
  expect(server.bodies).toHaveLength(2)
  server.answer[1]() // leave no save waiting for the next test
  await flush()
})

test('the answer to a save of one board does not touch the board opened since', async () => {
  add('a')
  const first = saveNow()
  await flush()
  useBoard.getState().load({ id: 'other', title: 'Other', conversation_id: 'd', version: 9, doc: emptyDoc() })
  server.answer[0]()
  await first
  expect(useBoard.getState().info).toMatchObject({ id: 'other', version: 9, title: 'Other' })
})
