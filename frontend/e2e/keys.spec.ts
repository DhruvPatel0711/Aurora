// People's own API keys, with the real backend. The key is made up and nothing is sent to its company.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const SECRET = 'gsk-made-up-0123456789'
const axeSource = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
async function violations(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.evaluate(axeSource)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: { id: string; nodes: { html: string }[] }) => `${v.id} ${v.nodes[0].html}`))
}

test('add, choose, limit, replace and remove an own key, light and dark, wide and narrow', async ({ page }, info) => {
  const backend = await page.request.get('/api/keys').catch(() => null)
  test.skip(!backend?.ok(), 'needs the backend')
  const answers: string[] = []
  page.on('response', async (r) => { if (/\/api\/(keys|needs)/.test(r.url())) answers.push(await r.text().catch(() => '')) })
  const look = async (name: string) => {
    for (const [colorScheme, width] of [['light', 1280], ['dark', 1280], ['light', 390], ['dark', 390]] as const) {
      await page.emulateMedia({ colorScheme })
      await page.setViewportSize({ width, height: 900 })
      expect(await violations(page), `${name} ${colorScheme} ${width}`).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} ${width}`).toBeLessThanOrEqual(0)
      await page.screenshot({ path: info.outputPath(`${name}-${colorScheme}-${width}.png`), fullPage: true })
    }
    await page.setViewportSize({ width: 1280, height: 900 })
  }
  await page.goto('/#/profile')
  await page.getByRole('tab', { name: 'AI and keys' }).click()
  await page.getByRole('button', { name: 'Add a key' }).click()
  await look('privacy')
  await page.getByRole('button', { name: 'I agree' }).click()
  await page.getByLabel('Key', { exact: true }).fill(SECRET)
  await page.getByLabel('Name, if you like').fill('Voice')
  await look('form')
  await page.getByRole('button', { name: 'Save the key' }).click()
  await expect(page.getByText('0 of 100 calls used in the last 24 hours')).toBeVisible()

  const speech = page.getByRole('group', { name: 'Speech to text', exact: true })
  await speech.getByRole('radio', { name: 'Your key' }).click()
  await expect(speech.getByLabel('Model')).toHaveValue('whisper-large-v3-turbo')
  await expect(speech.getByText('Aurora uses this model itself.')).toBeVisible()
  await page.getByRole('combobox', { name: /^Limit for Voice/ }).click()
  await page.getByRole('option', { name: '20 calls a day' }).click()
  await expect(page.getByText('0 of 20 calls')).toBeVisible()
  await page.getByRole('button', { name: 'Replace Voice' }).click()
  await page.getByLabel('New key for api.groq.com').fill(`${SECRET}-2`)
  await page.getByRole('button', { name: 'Save the key' }).click()
  await look('chosen')

  await page.reload()
  await page.getByRole('tab', { name: 'AI and keys' }).click()
  await expect(speech.getByRole('radio', { name: 'Your key' })).toBeChecked()
  await page.getByRole('button', { name: 'Remove Voice' }).click()
  await page.getByRole('group', { name: 'Remove Voice' }).getByRole('button', { name: 'Remove' }).click()
  await expect(speech.getByRole('radio', { name: 'Shared' })).toBeChecked()
  expect(answers.length).toBeGreaterThan(5)
  expect(answers.join() + (await page.content())).not.toContain(SECRET)
})
