// The shared controls and popups in a real browser: places where a popup is easily cut off or covered.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { choose } from './choose'

const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
async function violations(page: Page) {
  await page.evaluate(axeSource)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(', ')}`))
}
/** The open list is on top at its middle, and inside the window. */
async function onTop(page: Page) {
  await page.waitForTimeout(250)
  return page.evaluate(() => {
    const el = document.querySelector('.au-pop[data-open]')
    if (!el) return 'no open popup'
    const r = el.getBoundingClientRect()
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return `outside: ${JSON.stringify(r)}`
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) ? 'ok' : 'covered'
  })
}

test('a list opens whole and on top in the player bar and in full screen, and closes with Escape alone', async ({ page }) => {
  await page.goto('/#/lab/dns')
  const speed = page.getByRole('combobox', { name: /^Speed/ })
  await speed.click()
  expect(await onTop(page)).toBe('ok')
  await page.keyboard.press('Escape')
  await expect(speed).toHaveAttribute('aria-expanded', 'false')

  await page.getByRole('button', { name: 'Full screen' }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  await speed.click()
  expect(await onTop(page)).toBe('ok')
  await page.getByRole('option', { name: '2×', exact: true }).click()
  await expect(speed).toHaveAccessibleName('Speed 2×')
  // the keyboard on the list does not move the lesson
  await speed.press('ArrowDown')
  await speed.press('ArrowDown')
  await speed.press('Enter')
  await expect(page.locator('.explain .step-count')).toContainText('Step 1 of 6')
})

test('open lists have no accessibility violations, in both themes, on a computer and a phone', async ({ page }) => {
  for (const theme of ['light', 'dark']) for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/#/lab/sorting')
    await page.evaluate((t) => localStorage.setItem('tutor-theme', t), theme)
    await page.reload()
    await page.getByRole('combobox', { name: /^Algorithm/ }).click()
    expect(await onTop(page), `${theme} ${width}`).toBe('ok')
    expect(await violations(page), `${theme} ${width}`).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  }
})

test('with reduced motion a list still opens and chooses', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#/lab/sorting')
  await choose(page, 'Algorithm', /Merge/)
  await expect(page.getByRole('region', { name: 'Call stack' })).toBeVisible()
})
