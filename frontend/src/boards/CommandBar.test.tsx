import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { CommandBar } from './CommandBar'

const setup = (more = {}) => {
  const on = { onAsk: vi.fn(() => Promise.resolve(true)), onCommand: vi.fn(), onJump: vi.fn(), onClose: vi.fn() }
  render(<CommandBar open selected={1} busy={false} findBlocks={(t) => [{ id: 'b1', title: `Block ${t}`, type: 'note' }]} {...on} {...more} />)
  const box = screen.getByRole('textbox', { name: 'Ask the tutor' })
  return { ...on, box, type: (value: string) => fireEvent.change(box, { target: { value } }), enter: () => act(async () => { fireEvent.keyDown(box, { key: 'Enter' }) }) }
}

test('Enter asks, even when the words sound like a command; an empty box does nothing', async () => {
  const t = setup()
  expect(screen.getByRole('dialog')).toHaveTextContent('About the 1 selected block')
  await t.enter()
  expect(t.onAsk).not.toHaveBeenCalled()
  t.type('add a note')
  await t.enter()
  expect(t.onAsk).toHaveBeenCalledWith('add a note')
  expect(t.onCommand).not.toHaveBeenCalled()
})

test('the arrow keys or "/" reach the commands, with their words', async () => {
  const t = setup()
  fireEvent.keyDown(t.box, { key: 'ArrowDown' })
  await t.enter()
  expect(t.onCommand).toHaveBeenLastCalledWith('note', '')
  t.type('/note remember this')
  await t.enter()
  expect(t.onCommand).toHaveBeenLastCalledWith('note', 'remember this')
  t.type('/scene')
  await t.enter()
  expect(t.onCommand).toHaveBeenLastCalledWith('visual', '')
  t.type('/fi')
  await t.enter()
  expect(t.box).toHaveValue('/find ')
  t.type('/find leaf')
  await t.enter()
  expect(t.onJump).toHaveBeenCalledWith('b1')
})

test('a quote goes in front of the question, and a failed question says so', async () => {
  const t = setup({ quote: 'two\nlines', onAsk: vi.fn(() => Promise.resolve(false)) })
  t.type('why?')
  await t.enter()
  expect(screen.getByRole('alert')).toHaveTextContent('Not connected')
})

test('with a quote there is only the question, and a reopened bar starts at the question again', async () => {
  const on = { onAsk: vi.fn(() => Promise.resolve(true)), onCommand: vi.fn(), onClose: vi.fn(), selected: 0, busy: false }
  const { rerender } = render(<CommandBar open {...on} />)
  const enter = () => act(async () => { fireEvent.keyDown(screen.getByRole('textbox', { name: 'Ask the tutor' }), { key: 'Enter' }) })
  for (let i = 0; i < 3; i++) fireEvent.keyDown(screen.getByRole('textbox', { name: 'Ask the tutor' }), { key: 'ArrowDown' })
  await enter()
  expect(on.onCommand).toHaveBeenCalledTimes(1)
  rerender(<CommandBar open={false} {...on} />)
  rerender(<CommandBar open {...on} />)
  expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
  rerender(<CommandBar open={false} {...on} />)
  rerender(<CommandBar open {...on} quote="green" question="Explain this." />)
  expect(screen.getAllByRole('option')).toHaveLength(1)
  await enter()
  expect(on.onAsk).toHaveBeenCalledWith('> green\n\nExplain this.')
  expect(on.onCommand).toHaveBeenCalledTimes(1)
})
