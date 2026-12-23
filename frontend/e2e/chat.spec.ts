// The chat's own parts: starters, files after an @, steps, numbered choices, a quiz by letter, rating. The server is mocked.
import { readFileSync } from 'node:fs'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
async function check(page: Page, name: string, info: TestInfo) {
  await page.waitForTimeout(350) // after its way in
  await page.screenshot({ path: info.outputPath(`${name}.png`) })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} does not scroll sideways`).toBe(true)
  await page.evaluate(axeSource)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bad = await page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(', ')}`))
  expect(bad, name).toEqual([])
}

const LONG = 'a-very-long-file-name-from-the-shared-course-folder-that-does-not-fit-final-2.docx'
const doc = (id: string, title: string) => ({ id, kind: 'pdf', title, source: '', status: 'ready', error: null, n_chunks: 3 })
const CHAT = '00000000-0000-0000-0000-000000000001'

for (const theme of ['light', 'dark']) for (const width of [1280, 375]) {
  test(`chat parts, ${theme}, ${width} px`, async ({ page }, info) => {
    const sent: string[] = []
    let finish = () => {}
    const now = new Date().toISOString()
    await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
    await page.route('**/api/documents', (r) => r.fulfill({ json: [doc('d1', 'Graph slides'), doc('d2', LONG)] }))
    await page.route('**/api/conversations', (r) => r.fulfill({ json: [{ id: CHAT, title: 'Latency', updated_at: now }, { id: CHAT.replace(/1$/, '2'), title: LONG, updated_at: now, pinned: true, unread: true }] }))
    await page.routeWebSocket('**/ws', (ws) => {
      ws.onMessage((m) => {
        sent.push(JSON.parse(String(m)).content)
        const send = (e: object) => ws.send(JSON.stringify(e))
        send({ type: 'conversation', id: CHAT })
        send({ type: 'activity', agent: 'tutor', text: 'Reading your question' })
        send({ type: 'activity', agent: 'researcher', text: 'Searching your files' })
        finish = () => {
          send({ type: 'card', card: { id: `c${sent.length}`, kind: 'choices', question: 'Which level?', options: ['Beginner', 'Advanced'] } })
          send({ type: 'card', card: { id: `q${sent.length}`, kind: 'quiz', topic: 'Networks', questions: [
            { mode: 'choice', question: 'What is latency?', options: ['Delay', 'Size', 'Colour'], correct_index: 0, explanation: 'It is the delay.', key_points: [] },
            { mode: 'choice', question: 'What is bandwidth?', options: ['Delay', 'Data in a second'], correct_index: 1, explanation: 'It is the rate.', key_points: [] },
          ] } })
          send({ type: 'card', card: { id: `p${sent.length}`, kind: 'practice', topic: 'Networks', problems: [{ question: 'How long do 10 bits take at 5 bits a second?', hints: ['Divide.'], answer: '2', explanation: '10 / 5 = 2.', given: '2', correct: true }, { question: 'And 20 bits?', hints: ['Divide.'], answer: '4', explanation: '20 / 5 = 4.' }] } })
          send({ type: 'token', text: 'Latency is the delay before data arrives.' })
          send({ type: 'message_done', message_id: `m${sent.length}`, provider: 'test', model: 'test', fallback_used: false })
        }
      })
    })
    await page.addInitScript((t) => localStorage.setItem('tutor-theme', t), theme)
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')

    // a starter writes, and does not send
    const box = page.getByLabel('Message')
    await page.getByRole('button', { name: 'Merge sort' }).click()
    await expect(box).toHaveValue('Show me how merge sort works step by step.')
    await expect(box).toBeFocused()
    expect(sent).toEqual([])
    await check(page, 'home', info)

    // files after an @
    await box.fill('explain @')
    const files = page.getByRole('listbox', { name: 'Your files' })
    await expect(files.getByRole('option')).toHaveCount(2)
    await check(page, 'files', info)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: `Do not use ${LONG}` })).toBeVisible()
    await expect(files).toBeHidden()
    expect(sent).toEqual([])

    // the steps are in the open while it works, then folded
    await box.fill('What is latency?')
    await page.keyboard.press('Enter')
    await expect(page.locator('.au-chain li[data-state="now"]')).toContainText('Searching your files')
    await check(page, 'steps', info)
    finish()
    const steps = page.getByRole('button', { name: 'Thought in 2 steps' })
    await expect(steps).toHaveAttribute('aria-expanded', 'false')
    await steps.click()
    await expect(page.locator('.au-chain li')).toHaveCount(2)

    // a quiz, by letter: only from inside it
    const quiz = page.getByRole('region', { name: 'Quiz' })
    await box.fill('b')
    await expect(quiz.getByText('0 of 2 answered')).toBeVisible()
    await box.fill('')
    await quiz.getByRole('button', { name: /^A/ }).focus()
    await page.keyboard.press('b')
    await expect(quiz.getByText('✕ Your answer')).toBeVisible()
    await expect(quiz.getByText('✓ Right answer')).toBeVisible()
    await check(page, 'quiz', info)
    await quiz.getByRole('button', { name: 'Next question' }).click()
    await expect(quiz.getByRole('button', { name: /^A/ })).toBeFocused()

    // rating
    const bad = page.getByRole('button', { name: 'Bad answer' })
    await bad.click()
    await page.getByRole('button', { name: 'Too long' }).click()
    await check(page, 'rating', info)
    await page.keyboard.press('Escape')
    await expect(bad).toBeFocused()

    // numbered choices
    await page.getByRole('radio', { name: /Beginner/ }).focus()
    await page.keyboard.press('2')
    await page.keyboard.press('Enter')
    await expect.poll(() => sent).toEqual(['What is latency?', 'Advanced'])

    if (width === 375) {
      await page.getByRole('button', { name: 'Open the menu' }).click()
      await expect(page.getByRole('link', { name: /^Latency/ })).toBeVisible()
      await check(page, 'menu', info)
    }
    // a long name is cut short, so its pin stays in the menu
    const menu = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!
    const pin = (await page.getByRole('button', { name: `Pin ${LONG}` }).boundingBox())!
    expect(pin.x + pin.width).toBeLessThan(menu.x + menu.width)
  })
}

test('the language field lists languages, and takes one that is not listed', async ({ page }, info) => {
  await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
  await page.route('**/api/profile', (r) => r.fulfill({ json: { preferences: { language: 'Hindi' }, topics: [], misconceptions: [] } }))
  await page.goto('/#/profile')
  const field = page.getByRole('combobox', { name: 'Answer in' })
  await field.click()
  await expect(page.getByRole('option')).toHaveCount(8)
  await check(page, 'language', info)
  await field.fill('Span')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue('Spanish')
  await field.fill('Marathi')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue('Marathi')
})
