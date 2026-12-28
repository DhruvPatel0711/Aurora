import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import axe from 'axe-core'
import { Account } from './Account'
import { useAuth, watchForLogout } from './auth'
import { Gate } from './Gate'
import { LoginForm } from './LoginForm'

const answers = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status < 400, status, json: async () => body })))
beforeEach(() => useAuth.setState({ state: 'checking', me: null, first: false }))
afterEach(() => vi.unstubAllGlobals())

test('the app shows only to someone logged in, and a server that is down is not a logout', async () => {
  answers(401, { detail: 'Log in first.', first: false })
  const { unmount } = render(<Gate>the app</Gate>)
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  expect(screen.queryByText('the app')).toBeNull()
  unmount()
  useAuth.setState({ state: 'checking' })
  answers(500, null)
  render(<Gate>the app</Gate>)
  expect(await screen.findByText('the app')).toBeInTheDocument()
})

test('any request that finds the session ended brings back the login page', async () => {
  answers(200, { username: 'sam', owner: true })
  watchForLogout()
  render(<Gate>the app</Gate>)
  await screen.findByText('the app')
  answers(401, {})
  watchForLogout()
  await fetch('/api/boards')
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
})

test('the first account says what it gets; a wrong password is said in plain words', async () => {
  const onSubmit = vi.fn(async () => 'Wrong username or password.')
  const { unmount, container } = render(<LoginForm first onSubmit={onSubmit} />)
  expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
  expect(screen.getByText(/gets the chats, boards and files/)).toBeInTheDocument()
  expect((await axe.run(container)).violations).toEqual([])
  unmount()
  render(<LoginForm onSubmit={onSubmit} />)
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sam' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope' } })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Wrong username or password.')
  expect(onSubmit).toHaveBeenCalledWith('login', 'sam', 'nope')
  expect(screen.getByLabelText('Password')).toHaveValue('nope') // kept, to be corrected
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
})

test('deleting the account asks for the password first', async () => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
  const onDelete = vi.fn(async () => 'That is not your password.')
  const none = async () => null
  render(<Account username="sam" onLogOut={none} onChangePassword={none} onDelete={onDelete} />)
  expect(screen.getByRole('link', { name: 'Download my data' })).toHaveAttribute('href', '/api/auth/export')
  fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))
  expect(onDelete).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'guess' } })
  fireEvent.submit(document.getElementById('delete-account')!)
  await waitFor(() => expect(onDelete).toHaveBeenCalledWith('guess'))
  expect(await screen.findByRole('alert')).toHaveTextContent('That is not your password.')
})
