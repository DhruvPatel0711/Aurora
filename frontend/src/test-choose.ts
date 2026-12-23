import { fireEvent, screen, within } from '@testing-library/react'

/** Opens the app's Select called `name` and picks an option, as a learner would. */
export function choose(name: string | RegExp, option: string | RegExp) {
  const box = screen.getByRole('combobox', { name: typeof name === 'string' ? new RegExp(`^${name}`) : name })
  fireEvent.click(box)
  fireEvent.click(within(document.getElementById(box.getAttribute('aria-controls')!)!).getByRole('option', { name: option }))
}
