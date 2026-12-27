// Started by bench.py: opens the app in Edge and times what a person waits for.
//   node page.mjs FRONTEND_FOLDER URL SESSION SHORT_CHAT LONG_CHAT RUNS
// The tutor's answer is made up here (/ws is replaced), so no model is called.
import { createRequire } from 'node:module'
import { join } from 'node:path'

const [folder, base, session, shortChat, longChat, runs] = process.argv.slice(2)
const { chromium } = createRequire(join(folder, 'package.json'))('@playwright/test')
const TOKENS = 20
const GAP = 130 // ms between tokens: longer than one redraw, so redraws are never merged
const KEYS = 'explain that again'

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const found = new Map()
const note = (name, value) => found.set(name, [...(found.get(name) ?? []), value])

const browser = await chromium.launch({ channel: 'msedge' })

async function open(context) {
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.__keys = []
    new PerformanceObserver((l) => { window.__lcp = l.getEntries().at(-1).startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown') window.__keys.push(e.duration) }).observe({ type: 'event', durationThreshold: 16 })
  })
  await page.routeWebSocket(/\/ws$/, (ws) => {
    ws.onMessage(async (raw) => {
      const asked = JSON.parse(raw)
      if (asked.type !== 'user_message') return
      const say = (e) => ws.send(JSON.stringify(e))
      say({ type: 'conversation', id: asked.conversation_id })
      for (let i = 0; i < TOKENS; i++) {
        say({ type: 'token', text: `word${i} ` })
        await new Promise((r) => setTimeout(r, GAP))
      }
      say({ type: 'message_done', message_id: crypto.randomUUID(), provider: null, model: null, fallback_used: false })
    })
  })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000
  return { page, busy }
}

async function load(page, hash, ready) {
  await page.goto('about:blank')
  await page.goto(`${base}/${hash}`)
  await page.locator(ready).first().waitFor()
  await page.waitForTimeout(400) // the last large thing has been painted
  return page.evaluate(() => {
    const files = performance.getEntriesByType('resource').filter((r) => /\.(js|tsx?|jsx)(\?|$)|\/node_modules\/|\/@/.test(r.name))
    return { lcp: window.__lcp, files: files.length, kb: files.reduce((n, r) => n + r.decodedBodySize, 0) / 1024 }
  })
}

for (let run = 0; run <= Number(runs); run++) {
  const keep = run ? note : () => {}
  for (const [name, hash, ready] of [
    ['home', '#/', 'textarea[aria-label="Message"]'],
    ['long chat', `#/c/${longChat}`, 'article.msg.assistant'],
  ]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await context.addCookies([{ name: 'aurora_session', value: session, domain: 'localhost', path: '/' }])
    const { page, busy } = await open(context)
    const cold = await load(page, hash, ready)
    keep(`${name}: LCP, empty cache | ms`, cold.lcp)
    keep(`${name}: script loaded | KB`, cold.kb)
    keep(`${name}: script files | files`, cold.files)
    keep(`${name}: LCP, second visit | ms`, (await load(page, hash, ready)).lcp)
    if (name === 'long chat') {
      for (const [chat, id] of [['short chat', shortChat], ['long chat', longChat]]) {
        await load(page, `#/c/${id}`, 'article.msg.assistant')
        const box = page.locator('textarea[aria-label="Message"]')
        await box.click()
        await page.evaluate(() => { window.__keys = [] })
        let from = await busy()
        await box.pressSequentially(KEYS, { delay: 60 })
        await page.waitForTimeout(100)
        keep(`${chat}: typing, page work per key | ms`, (await busy() - from) / KEYS.length)
        const keys = await page.evaluate(() => window.__keys)
        keep(`${chat}: typing, slowest key to paint | ms`, Math.max(0, ...keys))
        from = await busy()
        await box.press('Enter')
        await page.getByText(`word${TOKENS - 1}`).first().waitFor()
        await page.waitForTimeout(100)
        keep(`${chat}: answer arriving, page work per token | ms`, (await busy() - from) / TOKENS)
      }
    }
    await context.close()
  }
}
await browser.close()

console.log('| Operation | Median | Spread | Notes |\n|---|---|---|---|')
for (const [key, v] of found) {
  const [name, unit] = key.split(' | ')
  console.log(`| ${name} | ${median(v).toFixed(1)} ${unit} | ${Math.min(...v).toFixed(1)} to ${Math.max(...v).toFixed(1)} | |`)
}
