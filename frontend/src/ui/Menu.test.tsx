import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { Menu, MenuAt } from './Menu'

test('a menu: arrow keys, letters, a second level, and focus goes back to its button', () => {
  const a = vi.fn(), b = vi.fn(), page = vi.fn()
  render(<div onKeyDown={page}><Menu label="Add" trigger="+" items={[{ label: 'Files', hotkey: 'F', onPick: a }, { label: 'More', items: [{ label: 'Sketch', onPick: b }] }]} /></div>)
  const button = screen.getByRole('button', { name: 'Add' })
  fireEvent.click(button)
  const menu = screen.getByRole('menu', { name: 'Add' })
  expect(menu).toHaveFocus()
  fireEvent.keyDown(menu, { key: 'f' })
  expect(a).toHaveBeenCalledTimes(1)
  expect(button).toHaveFocus()
  expect(button).toHaveAttribute('aria-expanded', 'false')

  fireEvent.click(button)
  fireEvent.keyDown(menu, { key: 'ArrowDown' })
  fireEvent.keyDown(menu, { key: 'ArrowRight' })
  expect(screen.getByRole('menuitem', { name: 'Back from More' })).toBeInTheDocument()
  fireEvent.keyDown(menu, { key: 'Enter' })
  expect(b).toHaveBeenCalledTimes(1)
  expect(page).not.toHaveBeenCalled() // the page's own keys stay out of it
})

test('a menu at the pointer closes on a press elsewhere and after a choice', () => {
  const close = vi.fn(), run = vi.fn()
  render(<MenuAt at={{ x: 5, y: 5 }} label="Block" onClose={close} items={[{ label: 'Delete', danger: true, onPick: run }]} />)
  fireEvent.pointerDown(document.body)
  expect(close).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
  expect(run).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(2)
})
