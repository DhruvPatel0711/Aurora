// Menus, dialogs, drawers, the command bar, the undo toast and the selection bar: whole, on top, and accessible.
import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
async function check(page: Page, box: Locator, name: string, info: TestInfo) {
  await expect(box).toBeVisible()
  await page.waitForTimeout(350) // after its way in
  const r = (await box.boundingBox())!
  const size = page.viewportSize()!
  expect(r.x >= -1 && r.y >= -1 && r.x + r.width <= size.width + 1 && r.y + r.height <= size.height + 1, `${name} is inside the window: ${JSON.stringify(r)}`).toBe(true)
  expect(await box.evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 60))) }), `${name} is on top`).toBe(true)
  await page.screenshot({ path: info.outputPath(`${name}.png`) })
  await page.evaluate(axeSource)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bad = await page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(', ')}`))
  expect(bad, name).toEqual([])
}
const backendUp = (page: Page) => page.request.get('/health').then((r) => r.ok()).catch(() => false)
const select = (el: Locator, words: string) => el.evaluate((node, w) => {
  const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode() as Text
  const at = text.data.indexOf(w)
  const r = document.createRange()
  r.setStart(text, at)
  r.setEnd(text, at + w.length)
  getSelection()!.removeAllRanges()
  getSelection()!.addRange(r)
  node.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
}, words)

for (const theme of ['light', 'dark']) for (const width of [1280, 375]) {
  test(`chat, ${theme}, ${width} px: menu, drawer, sketch and the bar over selected words`, async ({ page }, info) => {
    test.skip(!(await backendUp(page)), 'needs the backend')
    const sent: string[] = []
    await page.routeWebSocket('**/ws', (ws) => {
      ws.onMessage((m) => {
        sent.push(String(m))
        ws.send(JSON.stringify({ type: 'conversation', id: '00000000-0000-0000-0000-000000000001' }))
        ws.send(JSON.stringify({ type: 'token', text: 'Latency is the delay before data arrives.' }))
        ws.send(JSON.stringify({ type: 'message_done', message_id: `m${sent.length}`, provider: 'test', model: 'test', fallback_used: false }))
      })
    })
    await page.addInitScript((t) => localStorage.setItem('tutor-theme', t), theme)
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    const add = page.getByRole('button', { name: 'Add', exact: true })
    await add.click()
    await check(page, page.getByRole('menu', { name: 'Add' }), 'menu', info)
    await page.keyboard.press('Escape')
    await expect(add).toBeFocused()

    await add.click()
    await page.keyboard.press('m')
    const drawer = page.getByRole('dialog', { name: 'Materials for this chat' })
    await check(page, drawer, 'drawer', info)
    await expect(drawer.locator('.au-grab')).toBeVisible({ visible: width === 375 })
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(add).toBeFocused()

    await add.click()
    await page.keyboard.press('s')
    await check(page, page.getByRole('dialog', { name: 'Sketch' }), 'sketch', info)
    await page.keyboard.press('Escape')

    await page.getByLabel('Message').fill('What is latency?')
    await page.keyboard.press('Enter')
    const answer = page.locator('article.msg.assistant [data-askable] p').first()
    await expect(answer).toContainText('delay before data')
    await select(answer, 'delay before data')
    const bar = page.getByRole('toolbar', { name: 'Selected text' })
    await check(page, bar, 'selection', info)
    await bar.getByRole('button', { name: 'Explain' }).click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]).toContain('> delay before data\\n\\nExplain this.')
    await expect(bar).toHaveCount(0)
  })

  if (width === 1280) test(`board, ${theme}: command bar, menu, dialogs, drawers, note formatting and undo`, async ({ page }, info) => {
    test.skip(!(await backendUp(page)), 'needs the backend')
    for (const old of await (await page.request.get('/api/boards')).json()) if (old.title === `Overlay check ${theme}`) await page.request.delete(`/api/boards/${old.id}`) // left by a run that stopped half way
    const b = await (await page.request.post('/api/boards', { data: { title: `Overlay check ${theme}` } })).json()
    const lab = JSON.parse(readFileSync('src/fixtures/scenes/dns-lesson.json', 'utf8'))
    await page.request.put(`/api/boards/${b.id}`, { data: { version: b.version, doc: { blocks: [
      { id: 'n1', type: 'note', x: 0, y: 0, w: 360, h: 160, data: { text: 'Leaves are green' } },
      { id: 's1', type: 'scene', x: 420, y: 0, w: 900, h: 760, data: { scene: lab } },
    ], edges: [{ id: 'e1', source: 'n1', target: 's1', label: 'related', by: 'user' }] } } })
    await page.addInitScript((t) => localStorage.setItem('tutor-theme', t), theme)
    await page.setViewportSize({ width, height: 860 })
    await page.goto(`/#/board/${b.id}`)
    const note = page.getByRole('group', { name: /^Note/ })
    await expect(note).toBeVisible()
    await page.getByRole('button', { name: 'Show everything' }).click()
    await page.waitForTimeout(500)

    // a list inside a zoomed block is not cut off or scaled away
    await page.getByRole('combobox', { name: /^Speed/ }).click()
    await check(page, page.locator('.au-pop[data-open]'), 'list-in-block', info)
    await page.keyboard.press('Escape')

    await page.keyboard.press('Control+k')
    const ask = page.getByRole('dialog', { name: 'Ask the tutor' })
    await check(page, ask, 'command', info)
    await page.keyboard.type('/find leaves')
    await page.keyboard.press('Enter')
    await expect(ask).toBeHidden()
    await expect(page.locator('.board-block.is-selected')).toHaveCount(1)
    await page.waitForTimeout(500)

    await note.locator('.block-drag').click({ button: 'right' })
    await check(page, page.getByRole('menu', { name: 'Block' }), 'block-menu', info)
    await page.keyboard.press('Escape')

    // words in a note: make them bold, and it is kept
    const word = await note.locator('.note-editor p').evaluate((p) => { const r = document.createRange(); r.setStart(p.firstChild!, 11); r.setEnd(p.firstChild!, 16); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } })
    await page.mouse.dblclick(word.x, word.y)
    const bar = page.getByRole('toolbar', { name: 'Selected text' })
    await check(page, bar, 'format', info)
    await bar.getByRole('button', { name: 'Bold' }).click()
    await expect(note.locator('strong')).toHaveText('green')
    await expect(bar.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
    await bar.getByRole('button', { name: 'Ask about this' }).click()
    await expect(ask).toContainText('green')
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Visual', exact: true }).click()
    await check(page, page.getByRole('dialog', { name: 'Add a visual' }), 'picker', info)
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Outline' }).click()
    await expect(bar).toHaveCount(0) // a press elsewhere put it away, though the word is still selected
    const outline = page.getByRole('dialog', { name: 'Outline' })
    await check(page, outline, 'outline', info)
    await page.getByRole('button', { name: 'History' }).click() // the board stays in use; one drawer at a time
    await expect(outline).toBeHidden()
    const history = page.getByRole('dialog', { name: 'Restore points' })
    await history.getByRole('button', { name: 'Save a restore point now' }).click()
    await check(page, history, 'history', info)
    await history.getByRole('button', { name: 'Restore', exact: true }).first().click()
    const sure = page.getByRole('dialog', { name: 'Go back to this point?' })
    await check(page, sure, 'confirm', info)
    await page.keyboard.press('Escape')
    await expect(sure).toBeHidden()
    await history.getByRole('button', { name: 'Close' }).click()

    await page.getByRole('button', { name: 'Show everything' }).click() // its button was outside the window
    await page.waitForTimeout(500)
    await page.getByRole('group', { name: /^Visual/ }).getByRole('button', { name: 'Open full screen' }).click()
    const full = page.getByRole('dialog', { name: 'Scene, full screen' })
    await check(page, full, 'focus', info)
    await page.keyboard.press('Delete') // the block behind it stays
    await page.keyboard.press('Escape')
    await expect(full).toBeHidden()
    await expect(page.getByRole('group', { name: /^Visual/ })).toHaveCount(1)

    // pointing at the toast holds it
    await note.locator('.block-drag').click()
    await page.keyboard.press('Delete')
    await expect(note).toHaveCount(0)
    const pill = page.getByRole('status').filter({ hasText: 'Block deleted' })
    await pill.hover()
    await page.waitForTimeout(7000)
    await check(page, pill, 'toast', info)
    await pill.getByRole('button', { name: 'Undo' }).click()
    await expect(note).toBeVisible()
    await page.request.delete(`/api/boards/${b.id}`)
  })
}
