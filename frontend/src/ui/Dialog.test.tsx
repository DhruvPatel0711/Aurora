import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { Drawer, Focus, Modal } from './Dialog'
import { toast, Toaster } from './Toast'

test('a modal keeps its keys from the page, and closes from outside only when the press began there', () => {
  const close = vi.fn(), page = vi.fn()
  render(<div onKeyDown={page}><Modal open title="Rename" onClose={close}><input aria-label="Name" /></Modal></div>)
  const box = screen.getByRole('dialog', { name: 'Rename' })
  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Delete' })
  expect(page).not.toHaveBeenCalled()
  fireEvent.pointerDown(screen.getByLabelText('Name')) // selecting text and letting go outside
  fireEvent.click(box)
  expect(close).not.toHaveBeenCalled()
  fireEvent.pointerDown(box)
  fireEvent.click(box)
  expect(close).toHaveBeenCalledTimes(1)
})

test('a full-screen view lets a lesson hear its keys, but not Escape', () => {
  const page = vi.fn()
  render(<div onKeyDown={page}><Focus open label="Visual" onClose={() => {}}><button type="button">x</button></Focus></div>)
  fireEvent.keyDown(screen.getByText('x'), { key: 'ArrowRight' })
  expect(page).toHaveBeenCalledTimes(1)
  fireEvent.keyDown(screen.getByText('x'), { key: 'Escape' })
  expect(page).toHaveBeenCalledTimes(1)
})

test('a drawer beside the page closes with Escape and leaves the page in reach; toasts move into a modal one', () => {
  const close = vi.fn()
  const { rerender } = render(<><Drawer open modal={false} title="Outline" onClose={close}>words</Drawer><Toaster /></>)
  act(() => { toast('Saved') })
  const drawer = screen.getByRole('dialog', { name: 'Outline' })
  expect(drawer).not.toContainElement(screen.getByText('Saved'))
  fireEvent.keyDown(drawer, { key: 'Escape' })
  expect(close).toHaveBeenCalledTimes(1)
  rerender(<><Drawer open title="Outline" onClose={close}>words</Drawer><Toaster /></>)
  expect(screen.getByRole('dialog', { name: 'Outline' })).toContainElement(screen.getByText('Saved'))
})
