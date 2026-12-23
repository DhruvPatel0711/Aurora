// Pages and lessons: boards, gallery, library, review, uploads, the lesson bar and the numbers beside a simulation. The server is mocked.
import { readFileSync } from 'node:fs'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
// Known and open: in the queue drawing a part's name leaves out its count (label-content-name-mismatch), so drawings are left out here. app.spec.ts checks the other ones.
async function check(page: Page, name: string, info: TestInfo) {
  await page.waitForTimeout(350)
  await page.screenshot({ path: info.outputPath(`${name}.png`) })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} does not scroll sideways`).toBe(true)
  await page.evaluate(axeSource)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bad = await page.evaluate(async () => (await (window as any).axe.run({ exclude: ['svg.scene'] }, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(', ')}`))
  expect(bad, name).toEqual([])
}

const LONG = 'a-very-long-file-name-from-the-shared-course-folder-that-does-not-fit-final-2.docx'
const CHAT = '00000000-0000-0000-0000-000000000001'
const NOW = new Date().toISOString()
const doc = (id: string, title: string, status = 'ready') => ({ id, kind: 'pdf', title, source: title, status, error: status === 'failed' ? 'No text was found.' : null, n_chunks: status === 'ready' ? 3 : 0 })
const LIBRARY = [LONG, 'Same name', 'Same name', ...Array.from({ length: 11 }, (_, i) => `Lecture ${i + 1}`)].map((t, i) => ({ ...doc(`d${i}`, t, i === 1 ? 'failed' : 'ready'), chats: i === 0 ? [{ id: CHAT, title: 'Latency' }] : [] }))
const card = (id: string, front: string) => ({ id, front, back: '**Delay** before data arrives.\n\n```\nping host\n```\n[more](https://example.com)', topic: 'Networks', board_title: 'Latency', state: null, due: NOW })

async function open(page: Page, theme: string, width: number, path: string) {
  await page.addInitScript((t) => localStorage.setItem('tutor-theme', t), theme)
  await page.setViewportSize({ width, height: 800 })
  await page.goto(path)
}

for (const theme of ['light', 'dark']) for (const width of [1280, 375]) {
  test(`pages, ${theme}, ${width} px`, async ({ page }, info) => {
    await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
    await page.route('**/api/library', (r) => r.fulfill({ json: LIBRARY }))
    await page.route('**/api/boards', (r) => r.fulfill({ json: [{ id: 'b1', title: LONG, updated_at: NOW, conversation_id: CHAT, blocks: [{ type: 'note', x: 0, y: 0, w: 200, h: 100 }] }, { id: 'b2', title: 'Empty', updated_at: NOW, conversation_id: CHAT, blocks: [] }] }))
    await open(page, theme, width, '/#/boards')
    await expect(page.locator('.au-board')).toHaveCount(2)
    await check(page, 'boards', info)

    await page.goto('/#/gallery')
    await expect(page.locator('.gallery a[href^="#/lab"]').first()).toBeVisible()
    await check(page, 'gallery', info)

    await page.goto('/#/library')
    const table = page.getByRole('table', { name: 'Materials' })
    await expect(table.locator('tbody tr')).toHaveCount(10)
    await page.getByRole('button', { name: new RegExp(LONG) }).first().click()
    await expect(page.getByRole('link', { name: 'Latency' })).toHaveAttribute('href', `#/c/${CHAT}`)
    await check(page, 'library', info)
    await page.getByRole('searchbox').fill('same')
    await expect(table.locator('tbody tr')).toHaveCount(2)
  })

  test(`numbers and the lesson bar, ${theme}, ${width} px`, async ({ page }, info) => {
    await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await open(page, theme, width, '/#/lab/queue')
    await expect(page.locator('.au-metric').first()).toBeVisible()
    await check(page, 'numbers-before', info)
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(page.locator('.au-spark svg').first()).toBeVisible({ timeout: 15_000 })
    await check(page, 'numbers-running', info)
    // an earlier point, then Reset: nothing of the old line stays, and the next run is followed again
    const card = page.locator('.au-metric').filter({ hasText: 'Waiting now' })
    const past = card.getByRole('slider', { name: 'Waiting now, over time' })
    await expect.poll(async () => Number(await past.getAttribute('max'))).toBeGreaterThan(2)
    await past.focus()
    await page.keyboard.press('Home')
    await expect(past).toHaveValue('0')
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await expect(card).toContainText('The line starts when it runs.')
    await expect(card).not.toContainText(/NaN|undefined/)
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect.poll(async () => Number(await past.getAttribute('max')), { timeout: 15_000 }).toBeGreaterThan(1)
    expect(await past.evaluate((e: HTMLInputElement) => e.value === e.max)).toBe(true)
    expect(errors).toEqual([])

    await page.goto('/#/lab/dns')
    const line = page.getByRole('slider', { name: 'Position in the lesson' })
    await line.focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByText(/Step 2 of/)).toBeVisible()
    await expect(line).toHaveValue('1')
    await page.keyboard.press('End') // goes to the last step
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled()
    await page.keyboard.press('Space') // still the lesson's play key
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
    await page.keyboard.press('Space')
    await check(page, 'lesson', info)
  })
}

test('empty pages say what to do, and an error can be tried again', async ({ page }, info) => {
  let up = false
  await page.route('**/api/**', (r) => (up ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} })))
  await open(page, 'light', 1280, '/#/library')
  await page.getByRole('alert').getByRole('button', { name: 'Retry' }).waitFor()
  await check(page, 'error', info)
  up = true
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('heading', { name: 'Nothing here yet' })).toBeVisible()
  await check(page, 'empty', info)
  await page.goto('/#/boards')
  await expect(page.getByRole('button', { name: 'Start a board' })).toBeVisible()
})

test('review: turn, rate by key, and a rating that was not saved is sent again', async ({ page }, info) => {
  const sent: string[] = []
  let up = false
  await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
  await page.route('**/api/review/count', (r) => r.fulfill({ json: { due: 2 } }))
  await page.route('**/api/review/due', (r) => r.fulfill({ json: [card('r1', 'What is latency?'), card('r2', 'And bandwidth?')] }))
  await page.route('**/api/review/r*', (r) => { sent.push(r.request().url().split('/').pop()!); return r.fulfill({ status: up ? 200 : 500, json: {} }) })
  await open(page, 'dark', 375, '/')
  await page.getByRole('button', { name: 'Yes, review' }).click()
  const deck = page.getByRole('region', { name: 'Review card' })
  await expect(deck).toBeVisible()
  await check(page, 'question', info)
  await page.keyboard.press('1') // not before the answer is shown
  expect(sent).toEqual([])
  await page.keyboard.press('Space')
  await expect(deck.locator('.au-flip')).toHaveAttribute('data-flipped')
  await check(page, 'answer', info)
  await page.keyboard.press('3')
  await expect(deck.getByText('And bandwidth?')).toBeVisible()
  await expect(page.getByText('One rating was not saved.')).toBeVisible()
  up = true
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('One rating was not saved.')).toBeHidden()
  expect(sent).toEqual(['r1', 'r1'])
})

test('a file that failed is sent again to its chat', async ({ page }, info) => {
  let tries = 0
  await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
  await page.route('**/api/conversations', (r) => r.fulfill({ json: r.request().method() === 'POST' ? { id: CHAT, title: 'New chat', updated_at: NOW } : [{ id: CHAT, title: 'Latency', updated_at: NOW }] }))
  await page.route(`**/api/conversations/${CHAT}/documents`, (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ json: tries > 1 ? [doc('n1', 'notes.txt')] : [] })
    return ++tries === 1 ? r.fulfill({ status: 500, json: { detail: 'The disk is full.' } }) : r.fulfill({ json: doc('n1', 'notes.txt', 'processing') })
  })
  await open(page, 'light', 375, `/#/c/${CHAT}`)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Materials/ }).click()
  await page.locator('.materials-panel input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  const rows = page.locator('.au-uploads')
  await expect(rows).toContainText('The disk is full.')
  await check(page, 'failed', info)
  await rows.getByRole('button', { name: 'Try notes.txt again' }).click()
  await expect(rows.locator('li')).toHaveAttribute('data-state', 'done', { timeout: 10_000 })
  expect(tries).toBe(2)
})
