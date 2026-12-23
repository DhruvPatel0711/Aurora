import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { NumberField, QuantityStepper } from './NumberField'

function Stepper({ disabled }: { disabled?: boolean }) {
  const [n, setN] = useState(5)
  return <QuantityStepper label="Tries" min={1} max={20} value={n} disabled={disabled} onChange={setN} />
}

test('the stepper takes arrow keys and typed digits, and stays inside its limits', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  render(<Stepper />)
  const n = screen.getByRole('spinbutton', { name: 'Tries' })
  const at = (v: number) => expect(n).toHaveAttribute('aria-valuenow', String(v))
  fireEvent.keyDown(n, { key: 'ArrowUp' }); at(6)
  fireEvent.keyDown(n, { key: '1' }); at(1)
  fireEvent.keyDown(n, { key: '2' }); at(12) // 1 then 2 is 12
  fireEvent.keyDown(n, { key: '9' }); at(9) // 129 does not fit: it starts over
  fireEvent.keyDown(n, { key: '0' }); at(9) // 90 does not fit, and 0 is below the least
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More: Tries' }), { button: 0 })
  fireEvent.pointerUp(screen.getByRole('button', { name: 'More: Tries' })); at(10)
  vi.unstubAllGlobals()
})

test('a locked stepper changes nothing', () => {
  render(<Stepper disabled />)
  fireEvent.keyDown(screen.getByRole('spinbutton', { name: 'Tries' }), { key: 'ArrowUp' })
  expect(screen.getByRole('spinbutton', { name: 'Tries' })).toHaveAttribute('aria-valuenow', '5')
  expect(screen.getByRole('button', { name: 'More: Tries' })).toBeDisabled()
})

test('less and more keep to the step and the limits', () => {
  const commit = vi.fn()
  render(<NumberField label="Rate" min={0} max={1} step={0.1} value={0.95} onCommit={commit} />)
  fireEvent.click(screen.getByRole('button', { name: 'More: Rate' }))
  expect(commit).toHaveBeenLastCalledWith('1')
  fireEvent.click(screen.getByRole('button', { name: 'Less: Rate' }))
  expect(commit).toHaveBeenLastCalledWith('0.85')
})
