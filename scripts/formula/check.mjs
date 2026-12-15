import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--mute-audio'],
})
const base = resolve(process.argv[2] || 'previews/口述公式实测')
const shots = process.argv[3]
try {
  for (const [width, height] of [
    [1360, 860],
    [390, 800],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', offline: true })
    const errors = []
    p.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text())
    })
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('external')
    })
    p.setDefaultTimeout(5500)
    const go = (label) => p.getByRole('button', { name: label, exact: true }).click()
    await p.goto(pathToFileURL(join(base, '回看.html')).href)
    await p.waitForFunction(() => document.querySelector('video')?.duration === 494)
    if (shots) await p.screenshot({ path: join(shots, 'view' + width + '.png'), fullPage: true })
    await go('从圆的公式看起')
    await p.waitForFunction(
      () => document.querySelector('video').currentTime >= 362 && !document.querySelector('video').paused,
    )
    await go('纯投影')
    await p.waitForFunction(() => document.querySelector('video').videoHeight === 1080)
    await go('交互画布')
    await p.locator('nav button').nth(6).click()
    await p.locator('.field-equation .is-current').filter({ hasText: 'N' }).first().waitFor()
    await p.waitForTimeout(230)
    const clear = await p
      .locator('.field-equation .is-current')
      .filter({ hasText: 'N' })
      .first()
      .evaluate((n) => {
        const a = n.getBoundingClientRect()
        return [...document.querySelectorAll('[data-read=title] .field-piece')].every((t) => {
          const b = t.getBoundingClientRect()
          return a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left
        })
      })
    assert.ok(clear, 'A surrounding title covered the active formula')
    if (shots) await p.screenshot({ path: join(shots, 'pan' + width + '.png'), fullPage: true })
    assert.equal(await p.locator('[data-visual="formula"]').count(), 7)
    if (width > 1000) {
      const n = p
        .locator('.field-node[data-visual="formula"]')
        .filter({ has: p.locator('.is-current', { hasText: 'N' }) })
      await n.locator('[data-sound]').click()
      await n.locator('button[aria-label^="暂停"]').waitFor()
      await n.locator('[data-sound]').click()
      const save = p.waitForEvent('download', { timeout: 15000 })
      await go('存图')
      assert.match((await save).suggestedFilename(), /png$/i)
    }
    await go('全图')
    await go('聚焦')
    await go('放大')
    await go('缩小')
    await p.locator('nav button').nth(1).click()
    assert.equal(await p.locator('[data-visual="formula"]').count(), 1)
    await p.locator('nav button').nth(3).click()
    assert.equal(await p.locator('[data-visual="formula"]').count(), 2)
    await go('听写与画布')
    await p.waitForFunction(() => document.querySelector('video').videoHeight === 1240)
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    console.log(width, 'ok')
    await p.close()
  }
} finally {
  await browser.close()
}
