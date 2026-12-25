// Who is logged in. The session itself is an HttpOnly cookie that no script here can read.
import { create } from 'zustand'

export type Me = { username: string; owner: boolean }

/** `first`: this computer has no account yet, so the next one takes over what is already here. */
export const useAuth = create<{ state: 'checking' | 'in' | 'out'; me: Me | null; first: boolean }>(() => ({ state: 'checking', me: null, first: false }))

/** Only a 401 means "logged out": a server that is still starting must not show the login page. */
export async function checkLogin(): Promise<void> {
  const r = await fetch('/api/auth/me').catch(() => null)
  if (!r || r.status !== 401) return useAuth.setState({ state: 'in', me: r?.ok ? await r.json() : null })
  const { first } = await r.json().catch(() => ({ first: false }))
  useAuth.setState({ state: 'out', me: null, first: !!first })
}

/** Any request can be the one that finds out the session has ended, so all of them are watched here. */
export function watchForLogout(): void {
  const plain = window.fetch.bind(window)
  window.fetch = async (...args) => {
    const r = await plain(...args)
    if (r.status === 401 && useAuth.getState().state === 'in') useAuth.setState({ state: 'out', me: null, first: false })
    return r
  }
}

async function send(method: string, path: string, body?: unknown): Promise<string | null> {
  const r = await fetch(`/api/auth/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }).catch(() => null)
  if (r?.ok) return null
  const detail = (await r?.json().catch(() => null))?.detail
  if (r?.status === 422) return 'Use 3 to 30 letters, numbers, dots, dashes or underscores for the username, and at least 8 characters for the password.'
  return typeof detail === 'string' ? detail : "The app's server is not answering. Check that it is running, then try again."
}

const ABOUT_THE_SCREEN = ['tutor-theme', 'tutor-palette', 'voice-pref', 'nav-collapsed', 'tutor-visual-layout']
/** Start the page again, so nothing of the last person stays in memory or in this browser. */
function startAgain(): void {
  for (const key of Object.keys(localStorage)) if (!ABOUT_THE_SCREEN.includes(key)) localStorage.removeItem(key)
  history.replaceState(null, '', location.pathname)
  location.reload()
}

// Each returns what went wrong in plain words, or null.
const thenStartAgain = async (failed: Promise<string | null>) => { const f = await failed; if (!f) startAgain(); return f }
export type SignIn = (mode: 'login' | 'signup', username: string, password: string) => Promise<string | null>
export const signIn: SignIn = (mode, username, password) => thenStartAgain(send('POST', mode, { username, password }))
export const logOut = () => thenStartAgain(send('POST', 'logout'))
export const deleteAccount = (password: string) => thenStartAgain(send('POST', 'delete', { password }))
export const changePassword = (current: string, next: string) => send('PUT', 'password', { current, new: next })
