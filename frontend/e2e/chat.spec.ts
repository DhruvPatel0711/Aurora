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

for (const theme of ['light', 'dark']) for (const reports of [true, false]) {
  test(`reading aloud, ${theme}, a voice that ${reports ? 'reports' : 'does not report'} its place`, async ({ page }, info) => {
    await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
    await page.route('**/api/tts/status', (r) => r.fulfill({ json: { available: false, voices: [] } }))
    await page.routeWebSocket('**/ws', (ws) => {
      ws.onMessage(() => {
        for (const e of [{ type: 'conversation', id: CHAT }, { type: 'token', text: 'Latency is a delay. Bandwidth is a rate.' }, { type: 'message_done', message_id: 'm1', provider: 'test', model: 'test', fallback_used: false }]) ws.send(JSON.stringify(e))
      })
    })
    await page.addInitScript(([t, on]) => {
      localStorage.setItem('tutor-theme', t as string)
      const voice = {
        getVoices: () => [], cancel: () => {}, pause: () => {}, resume: () => {}, addEventListener: () => {}, removeEventListener: () => {},
        speak: (u: SpeechSynthesisUtterance) => setTimeout(() => { u.onstart?.({} as SpeechSynthesisEvent); if (on) u.onboundary?.({ charIndex: 0 } as SpeechSynthesisEvent) }, 20), // and it never ends
      }
      Object.defineProperty(window, 'speechSynthesis', { value: voice, configurable: true })
    }, [theme, reports] as const)
    await page.goto('/')
    await page.getByLabel('Message').fill('What is latency?')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Read aloud' }).click()
    const stop = page.getByRole('button', { name: 'Stop reading' })
    await expect(stop).toBeVisible()
    if (reports) await expect(page.locator('.au-said[aria-current]')).toHaveText('Latency is a delay.')
    else { await page.waitForTimeout(400); await expect(page.locator('.au-said')).toHaveCount(0) }
    await check(page, 'reading', info)
    await stop.click()
    await expect(page.locator('.au-said')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Read aloud' })).toBeVisible()
  })
}

test.describe('on a touch phone with less motion', () => {
  test.use({ viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', colorScheme: 'dark' })
  test('every control is big enough to touch, and nothing waves', async ({ page }, info) => {
    const now = new Date().toISOString()
    let finish = () => {}
    await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
    await page.route('**/api/profile', (r) => r.fulfill({ json: { preferences: {}, topics: [], misconceptions: [] } }))
    await page.route('**/api/conversations', (r) => r.fulfill({ json: [{ id: CHAT, title: LONG, updated_at: now, pinned: true }] }))
    await page.routeWebSocket('**/ws', (ws) => {
      ws.onMessage(() => {
        const send = (e: object) => ws.send(JSON.stringify(e))
        send({ type: 'conversation', id: CHAT })
        send({ type: 'activity', agent: 'tutor', text: 'Reading your question' })
        finish = () => {
          send({ type: 'card', card: { id: 'c', kind: 'choices', question: 'Which level?', options: ['Beginner', 'Advanced'] } })
          send({ type: 'token', text: 'Latency is a delay.' })
          send({ type: 'message_done', message_id: 'm1', provider: 'test', model: 'test', fallback_used: false })
        }
      })
    })
    const small = (selector: string) => page.locator(selector).evaluateAll((all) => all.filter((el) => el.getClientRects().length).map((el) => ({ what: el.getAttribute('aria-label') ?? el.textContent, h: Math.round(el.getBoundingClientRect().height) })).filter((x) => x.h < 44))
    await page.goto('/')
    expect(await small('.au-composer button, .au-chips button')).toEqual([])
    await page.getByLabel('Message').fill('What is latency?')
    await page.getByRole('button', { name: 'Send' }).click()
    const wave = page.locator('.au-wave i').first()
    await expect(wave).toBeVisible()
    expect(await wave.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
    finish()
    await expect(page.getByRole('radio', { name: /Beginner/ })).toBeVisible()
    expect(await small('.au-composer button, .au-chips button, .au-line, .au-activity > button, .au-actions button')).toEqual([])
    await page.getByRole('button', { name: 'Open the menu' }).click()
    await page.waitForTimeout(350)
    expect(await small('.nav a, .nav .au-talks button, .nav .au-search')).toEqual([])
    await page.getByRole('link', { name: 'Personalization' }).click() // closes the menu too
    await page.getByRole('combobox', { name: 'Answer in' }).click({ timeout: 5000 })
    await expect(page.getByRole('option')).toHaveCount(8)
    expect(await small('[role=option]')).toEqual([])
    await check(page, 'language', info)
  })
})

test('the folded menu shows icons only, in the middle', async ({ page }, info) => {
  await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Collapse the menu' }).click()
  await check(page, 'rail', info)
  const off = await page.locator('.nav .au-side-row').evaluateAll((all) => all.filter((el) => el.getClientRects().length).map((el) => {
    const nav = el.closest('.nav')!.getBoundingClientRect(), icon = el.querySelector('svg')!.getBoundingClientRect()
    return { words: (el as HTMLElement).innerText.trim(), off: Math.abs(icon.x + icon.width / 2 - nav.x - nav.width / 2) }
  }).filter((x) => x.words || x.off > 2))
  expect(off).toEqual([])
})

for (const theme of ['light', 'dark']) for (const width of [1280, 375]) {
  test(`stopping an answer keeps its words and the draft, ${theme}, ${width} px`, async ({ page }, info) => {
    const heard: { type: string; content?: string }[] = []
    await page.route('**/api/**', (r) => r.fulfill({ json: [] }))
    await page.routeWebSocket('**/ws', (ws) => {
      ws.onMessage((m) => {
        const said = JSON.parse(String(m))
        heard.push(said)
        const send = (e: object) => ws.send(JSON.stringify(e))
        if (said.type === 'stop') return send({ type: 'message_done', message_id: 'm1', provider: 'test', model: 'test', fallback_used: false })
        send({ type: 'conversation', id: CHAT })
        send({ type: 'token', text: 'Latency is the delay' })
      })
    })
    await page.addInitScript((t) => localStorage.setItem('tutor-theme', t), theme)
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const box = page.getByLabel('Message')
    await box.fill('What is latency?')
    await page.getByRole('button', { name: 'Send' }).dblclick() // the second click must not stop it
    await expect(page.getByText('Latency is the delay')).toBeVisible()
    await box.fill('and bandwidth?')
    await page.keyboard.press('Enter') // still answering: not sent
    await check(page, 'answering', info)
    expect(heard.map((h) => h.type)).toEqual(['user_message'])

    await page.getByRole('button', { name: 'Stop the answer' }).click()
    await expect(page.getByRole('button', { name: 'Send' })).toBeEnabled()
    await expect(page.getByText('Latency is the delay')).toBeVisible()
    await expect(box).toHaveValue('and bandwidth?')
    await expect(box).toBeFocused()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect.poll(() => heard.map((h) => h.content ?? h.type)).toEqual(['What is latency?', 'stop', 'and bandwidth?'])
  })
}
