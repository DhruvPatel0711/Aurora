import { fireEvent, render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { useState } from 'react'
import { Composer } from '../chat/Composer'
import { MessageActions } from '../chat/MessageActions'
import { STARTERS } from '../chat/Starters'
import { Gallery } from '../lab/Gallery'
import { groupChats, useChats } from './chats'
import { Nav } from './Nav'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })))
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
})
afterEach(() => vi.unstubAllGlobals())

const convos = [{ id: '11111111-1111-4111-8111-111111111111', title: 'Binary search', updated_at: '' }, { id: '22222222-2222-4222-8222-222222222222', title: 'DNS', updated_at: '' }]

test('the navbar lists chats, marks the open one, and folds to an icon rail that is remembered', () => {
  useChats.setState({ list: convos, refresh: () => {} })
  location.hash = `#/c/${convos[0].id}`
  render(<Nav />)
  expect(screen.getByRole('link', { name: 'Binary search' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('link', { name: 'DNS' })).toHaveAttribute('href', `#/c/${convos[1].id}`)
  expect(screen.getByRole('link', { name: /New chat/ })).toHaveAttribute('href', '#/')
  fireEvent.click(screen.getByRole('button', { name: 'Collapse the menu' }))
  expect(screen.queryByRole('link', { name: 'DNS' })).toBeNull() // the rail shows places only
  expect(screen.getByRole('link', { name: 'Boards' })).toBeTruthy() // named by its title
  expect(localStorage.getItem('nav-collapsed')).toBe('1')
  expect(document.documentElement.dataset.nav).toBe('rail')
})

test('chats are grouped by day, searchable, and the one being answered says so', () => {
  const now = new Date(2026, 11, 8, 15)
  const at = (d: number) => new Date(2026, 11, d, 10).toISOString()
  const list = [
    { id: '11111111-1111-4111-8111-111111111111', title: 'Binary search', updated_at: at(8) },
    { id: '22222222-2222-4222-8222-222222222222', title: 'DNS lookup', updated_at: at(7) },
    { id: '33333333-3333-4333-8333-333333333333', title: 'DNS caching', updated_at: at(3) },
    { id: '44444444-4444-4444-8444-444444444444', title: 'Old notes', updated_at: new Date(2026, 10, 20).toISOString() },
  ]
  expect(groupChats(list, '', now).map((g) => [g.label, g.chats.length])).toEqual([['Today', 1], ['Yesterday', 1], ['Previous 7 days', 1], ['Earlier', 1]])
  expect(groupChats(list, 'dns', now).flatMap((g) => g.chats.map((c) => c.title))).toEqual(['DNS lookup', 'DNS caching'])
  useChats.setState({ list, answering: list[1].id, refresh: () => {} })
  render(<Nav />)
  expect(screen.getByRole('link', { name: /DNS lookup/ })).toContainElement(screen.getByRole('status', { name: 'Answering' }))
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search chats' }), { target: { value: 'zzz' } })
  expect(screen.getByText(/No chat matches/)).toBeInTheDocument()
})

test('pinned chats come first, and only a chat with an unread answer has the mark', () => {
  const pin = vi.fn()
  const list = [{ ...convos[0], unread: true }, { ...convos[1], pinned: true }]
  expect(groupChats(list, '').map((g) => [g.label, g.chats[0].title])).toEqual([['Pinned', 'DNS'], ['Today', 'Binary search']])
  useChats.setState({ list, answering: null, refresh: () => {}, pin })
  location.hash = '#/boards'
  const view = render(<Nav />)
  expect(screen.getByRole('link', { name: /Binary search/ })).toContainElement(screen.getByRole('img', { name: 'New answer' }))
  expect(screen.getByRole('button', { name: 'Pin DNS' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Pin Binary search' }))
  expect(pin).toHaveBeenCalledWith(convos[0].id, true)
  view.unmount()
  location.hash = `#/c/${convos[0].id}` // the open chat is being read
  render(<Nav />)
  expect(screen.queryByRole('img', { name: 'New answer' })).toBeNull()
})

test('a bad rating asks why, is saved, and shapes the next try', async () => {
  const ask = vi.fn()
  render(<MessageActions id="m1" text="Long." canShow={false} onShow={() => {}} onAsk={ask} busy={false} />)
  const down = screen.getByRole('button', { name: 'Bad answer' })
  fireEvent.click(down)
  expect(down).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Too long' }))
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(fetch).toHaveBeenLastCalledWith('/api/messages/m1/feedback', expect.objectContaining({ body: JSON.stringify({ vote: 'down', reasons: ['too_long'] }) }))
  expect(screen.queryByRole('group', { name: 'What went wrong?' })).toBeNull()
  expect(down).toHaveFocus()
  fireEvent.click(screen.getByRole('button', { name: 'Answer again differently' }))
  expect(ask.mock.calls[0][0]).toContain('too long')
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })))
  fireEvent.click(screen.getByRole('button', { name: 'Good answer' }))
  expect(await screen.findByText(/could not be saved/)).toBeInTheDocument()
  expect(down).toHaveAttribute('aria-pressed', 'true') // back to what the server has
})

test('on a phone the menu opens as a drawer and Escape closes it', () => {
  useChats.setState({ list: convos, refresh: () => {} })
  render(<Nav />)
  const button = screen.getByRole('button', { name: 'Open the menu' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('navigation', { name: 'Main' })).toHaveClass('open')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.getByRole('navigation', { name: 'Main' })).not.toHaveClass('open')
})

test('the colour choice is applied to the page and remembered', () => {
  render(<Nav />)
  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  expect(localStorage.getItem('tutor-theme')).toBe('dark')
  expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
  fireEvent.click(screen.getByRole('radio', { name: 'Match my computer' }))
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
})

test('a starter writes its question in the box, keeps your own words, and does not send', () => {
  const send = vi.fn()
  function Box() {
    const [v, setV] = useState('')
    return <Composer value={v} onChange={setV} onSend={send} starters={STARTERS} busy={false} pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} />
  }
  render(<Box />)
  const box = screen.getByLabelText('Message')
  fireEvent.click(screen.getByRole('button', { name: 'Quadratic functions' }))
  fireEvent.click(screen.getByRole('button', { name: 'Merge sort' })) // another starter takes its place
  expect(box).toHaveValue('Show me how merge sort works step by step.')
  expect(box).toHaveFocus()
  fireEvent.change(box, { target: { value: 'I am new to this.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Merge sort' }))
  expect(box).toHaveValue('I am new to this. Show me how merge sort works step by step.')
  expect(send).not.toHaveBeenCalled()
})

test('the message box sends on Enter, not on Shift+Enter, and "/" jumps to it', () => {
  const send = vi.fn()
  render(<Composer value="hello" onChange={() => {}} onSend={send} busy={false} pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} />)
  const box = screen.getByLabelText('Message')
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
  expect(send).not.toHaveBeenCalled()
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(send).toHaveBeenCalledTimes(1)
  ;(document.activeElement as HTMLElement | null)?.blur()
  fireEvent.keyDown(document.body, { key: '/' })
  expect(box).toHaveFocus()
})

test('the send button waits while the tutor answers or the box is empty', () => {
  const { rerender } = render(<Composer value="" onChange={() => {}} onSend={() => {}} busy={false} pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} />)
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  rerender(<Composer value="hi" onChange={() => {}} onSend={() => {}} busy pictures={[]} onFiles={() => {}} onRemovePicture={() => {}} />)
  expect(screen.getByRole('button', { name: 'Waiting for the answer' })).toBeDisabled()
})

test('answer actions: copy shows a confirmation, and a visual can be asked for once', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const show = vi.fn()
  render(<MessageActions id="m" text="Latency is delay." canShow onShow={show} onAsk={() => {}} busy={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Copy the answer' }))
  expect(writeText).toHaveBeenCalledWith('Latency is delay.')
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Show as a visual/ }))
  expect(show).toHaveBeenCalled()
})

test('the gallery lists every scene with what to try, and the shell has no accessibility violations', async () => {
  const { container } = render(<><Nav /><Gallery /></>)
  expect(screen.getByRole('link', { name: /Quadratic explorer/ })).toHaveAttribute('href', '#/lab/quadratic')
  expect(screen.getByRole('link', { name: /Why sorting gets expensive/ })).toBeInTheDocument()
  const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})
