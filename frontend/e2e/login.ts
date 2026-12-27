// The browser tests use the real backend as a throwaway user, never as the person whose computer this is.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const STATE = 'test-results/login.json'
const python = process.env.AURORA_PYTHON ?? (process.platform === 'win32' ? '../backend/.venv/Scripts/python.exe' : '../backend/.venv/bin/python')
const user = (...args: string[]) => execFileSync(python, ['../backend/scripts/browser_test_user.py', ...args], { encoding: 'utf8' }).trim()

export default function setup() {
  let cookies: object[] = []
  try {
    cookies = [{ name: 'aurora_session', value: user(), domain: 'localhost', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }]
  } catch { /* no backend here: the tests that need one skip themselves */ }
  mkdirSync(dirname(STATE), { recursive: true })
  writeFileSync(STATE, JSON.stringify({ cookies, origins: [] }))
  return () => { if (cookies.length) user('--remove') }
}
