// The login page and the account settings. The answers are made up: signing up for real on a
// computer without an account would take over its owner's data.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
async function violations(page: Page) {
  // half-way through its fade, text has too little contrast
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.evaluate(axeSource)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: { id: string }) => v.id))
}

for (const [theme, width] of [['light', 1280], ['dark', 390]] as const) {
  test(`log in, out, and the first account, ${theme}, ${width} px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 800 })
    await page.emulateMedia({ colorScheme: theme })
    let inside = false
    let first = true
    await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
    await page.route('**/api/profile', (r) => r.fulfill({ json: { level_notes: '', goals: '', topics: [], misconceptions: [], interests: [], name: '', style: '', language: '', about: [] } }))
    await page.route('**/api/auth/me', (r) => r.fulfill(inside ? { json: { username: 'sam', owner: false } } : { status: 401, json: { detail: 'Log in first.', first } }))
    await page.route('**/api/auth/login', (r) => {
      inside = r.request().postDataJSON().password === 'correct horse'
      return r.fulfill(inside ? { json: { username: 'sam', owner: false } } : { status: 403, json: { detail: 'Wrong username or password.' } })
    })
    await page.route('**/api/auth/logout', (r) => { inside = false; return r.fulfill({ status: 204 }) })
    await page.routeWebSocket('**/ws', () => {})

    await page.goto('/#/library')
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
    await expect(page.getByRole('navigation')).toHaveCount(0)
    expect(await violations(page)).toEqual([])
    await page.screenshot({ path: info.outputPath('first.png') })

    first = false
    await page.reload()
    await page.evaluate(() => { localStorage.setItem('lesson-step:x', '3'); localStorage.setItem('tutor-theme', 'system') })
    await page.getByLabel('Username').fill('sam')
    await page.getByLabel('Password', { exact: true }).fill('wrong')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('alert')).toContainText('Wrong username or password.')
    expect(await violations(page)).toEqual([])
    await page.screenshot({ path: info.outputPath('wrong.png') })
    await page.getByLabel('Password', { exact: true }).fill('correct horse')
    await page.keyboard.press('Enter')
    await expect(page.locator('#nav')).toBeAttached()
    expect(await page.evaluate(() => [localStorage.getItem('lesson-step:x'), localStorage.getItem('tutor-theme')])).toEqual([null, 'system'])

    await page.goto('/#/profile')
    await page.getByRole('tab', { name: 'Devices and data' }).click()
    await expect(page.getByText('What leaves this computer')).toBeVisible()
    await expect(page.getByText('Back up now')).toHaveCount(0) // only for the owner
    await page.getByRole('tab', { name: 'Account' }).click()
    await expect(page.getByText('Logged in as sam')).toBeVisible()
    expect(await violations(page)).toEqual([])
    await page.screenshot({ path: info.outputPath('account.png') })
    await page.getByRole('button', { name: 'Delete my account' }).click()
    await expect(page.getByLabel('Your password')).toBeFocused()
    await page.waitForTimeout(400)
    await page.screenshot({ path: info.outputPath('delete.png') })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
  })
}
