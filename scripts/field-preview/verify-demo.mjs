import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const folder = resolve(process.argv[2] || 'previews/多核心试演')
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
try {
  const p = await browser.newPage({
    viewport: { width: 1536, height: 930 },
    offline: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(pathToFileURL(resolve('previews/多核心试演/八项安排·可交互画布.html')).href)
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click({ timeout: 3000 })
  await p.locator('.field-v2').first().waitFor({ timeout: 4000 })
  for (const [name, count] of [
    ['八个分点', 8],
    ['单次强调', 9],
    ['共同目的', 9],
    ['明确归组', 6],
  ]) {
    await click(name)
    await p.waitForFunction((count) => document.querySelectorAll('.field-core').length === count, count, {
      timeout: 3000,
    })
    await p.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    )
    if (name === '共同目的') assert.equal(await p.locator('[data-kind=purpose]').count(), 3)
    if (name === '明确归组') assert.equal(await p.locator('.field-group strong:visible').count(), 3)
    if (['共同目的', '明确归组'].includes(name)) await p.screenshot({ path: resolve(folder, name + '.png') })
  }
  const [audience] = await Promise.all([
    p.waitForEvent('popup', { timeout: 5000 }),
    click('演示选项').then(() => click('打开独立投影窗口')),
  ])
  await audience.locator('.field-v2').waitFor({ timeout: 4000 })
  await audience.reload()
  await audience.locator('.field-v2').waitFor({ timeout: 4000 })
  await click('用时对比')
  await click('跟随发言')
  await audience.locator('.field-delta').filter({ hasText: '90分钟' }).waitFor({ timeout: 5000 })
  assert.deepEqual(errors, [])
  console.log('offline trial + popup and reconnect verified')
} finally {
  await browser.close()
}
