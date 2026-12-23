import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { Select } from './Select'

const OPTIONS = [{ id: '', label: 'Custom', disabled: true }, { id: 'a', label: 'Apple' }, { id: 'b', label: 'Banana' }, { id: 'c', label: 'Cherry' }]
function Fruit({ start = 'a', disabled }: { start?: string; disabled?: boolean }) {
  const [v, setV] = useState(start)
  return <Select label="Fruit" options={OPTIONS} value={v} onChange={setV} disabled={disabled} />
}
const box = () => screen.getByRole('combobox', { name: /^Fruit/ })

test('the keyboard opens it, moves, jumps by letter, chooses, and Escape changes nothing', () => {
  const page = vi.fn()
  addEventListener('keydown', page)
  render(<Fruit />)
  fireEvent.keyDown(box(), { key: 'ArrowDown' })
  expect(box()).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(box(), { key: 'c' })
  expect(document.getElementById(box().getAttribute('aria-activedescendant')!)).toHaveTextContent('Cherry')
  fireEvent.keyDown(box(), { key: 'Escape' })
  expect(box()).toHaveAttribute('aria-expanded', 'false')
  expect(box()).toHaveAccessibleName('Fruit Apple')
  fireEvent.keyDown(box(), { key: ' ' })
  fireEvent.keyDown(box(), { key: 'End' })
  fireEvent.keyDown(box(), { key: 'Enter' })
  expect(box()).toHaveAccessibleName('Fruit Cherry')
  expect(page).not.toHaveBeenCalled() // the page's own shortcuts never saw these keys
  removeEventListener('keydown', page)
})

test('a disabled option can be the value but cannot be chosen, and a locked select does not open', () => {
  const { unmount } = render(<Fruit start="" />)
  expect(box()).toHaveAccessibleName('Fruit Custom')
  fireEvent.click(box())
  fireEvent.click(screen.getByRole('option', { name: 'Custom' }))
  expect(box()).toHaveAttribute('aria-expanded', 'true')
  fireEvent.pointerDown(document.body)
  expect(box()).toHaveAttribute('aria-expanded', 'false')
  unmount()
  render(<Fruit disabled />)
  fireEvent.click(box())
  expect(box()).toHaveAttribute('aria-expanded', 'false')
})
