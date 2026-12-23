import { act, fireEvent, render, screen } from '@testing-library/react'
import { VisualFrame } from './VisualFrame'

test('a visual comes to the centre on double-click and goes back on Esc', () => {
  render(<VisualFrame><p>the visual</p></VisualFrame>)
  fireEvent.doubleClick(screen.getByText('the visual'))
  expect(screen.getByRole('dialog', { name: 'Visual' })).toContainElement(screen.getByText('the visual'))
  act(() => (screen.getByRole('dialog') as HTMLDialogElement).close()) // what Escape does in a browser
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('the visual')).toBeInTheDocument()
})
