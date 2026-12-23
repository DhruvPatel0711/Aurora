import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { deleteWithUndo, toast, Toaster } from './Toast'

afterEach(() => { cleanup(); vi.advanceTimersByTime(60_000); vi.useRealTimers() }) // toasts outlive a page

test('deleting hides at once; Undo brings it back and the server is never told', () => {
  vi.useFakeTimers()
  const hide = vi.fn(), restore = vi.fn(), commit = vi.fn(() => Promise.resolve())
  render(<Toaster />)
  act(() => deleteWithUndo('"Week 1" deleted', hide, restore, commit))
  expect(hide).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  act(() => { vi.advanceTimersByTime(7000) })
  expect(restore).toHaveBeenCalled()
  expect(commit).not.toHaveBeenCalled()
})

test('without Undo the server is told once the toast is gone', () => {
  vi.useFakeTimers()
  const commit = vi.fn(() => Promise.resolve())
  render(<Toaster />)
  act(() => deleteWithUndo('deleted', () => {}, () => {}, commit))
  expect(commit).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(6100) })
  expect(commit).toHaveBeenCalledTimes(1)
})

test('pointing at the toast, or focusing it, holds the delete until it is left alone', () => {
  vi.useFakeTimers()
  const commit = vi.fn(() => Promise.resolve())
  render(<Toaster />)
  act(() => deleteWithUndo('held', () => {}, () => {}, commit))
  const pill = screen.getByText('held').parentElement!
  act(() => { vi.advanceTimersByTime(3000) })
  fireEvent.pointerEnter(pill)
  fireEvent.focus(screen.getByRole('button', { name: 'Undo' }))
  act(() => { vi.advanceTimersByTime(60_000) })
  fireEvent.pointerLeave(pill) // still focused
  act(() => { vi.advanceTimersByTime(60_000) })
  expect(commit).not.toHaveBeenCalled()
  fireEvent.blur(screen.getByRole('button', { name: 'Undo' }))
  act(() => { vi.advanceTimersByTime(2000) })
  expect(commit).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(2000) })
  expect(commit).toHaveBeenCalledTimes(1)
})

test('dismissing it, or pushing it out with newer ones, deletes exactly once', () => {
  vi.useFakeTimers()
  const first = vi.fn(() => Promise.resolve()), second = vi.fn(() => Promise.resolve())
  render(<Toaster />)
  act(() => deleteWithUndo('one', () => {}, () => {}, first))
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(first).toHaveBeenCalledTimes(1)
  act(() => { vi.advanceTimersByTime(1000) })
  act(() => deleteWithUndo('two', () => {}, () => {}, second))
  act(() => { toast('a'); toast('b'); toast('c') })
  expect(second).toHaveBeenCalledTimes(1)
  act(() => { vi.advanceTimersByTime(20_000) })
  expect(first).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledTimes(1)
})
