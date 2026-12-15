import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 940 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 120))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('External requests')
  })
  await page.goto(pathToFileURL(resolve('previews/多核心试演/回看.html')).href)
  const check = async (height, time = 0) =>
    page.waitForFunction(
      ([h, t]) => {
        const v = document.querySelector('video')
        return (
          !v.error &&
          v.readyState >= 2 &&
          v.videoHeight === h &&
          !v.seeking &&
          Math.abs(v.currentTime - t) < 2
        )
      },
      [height, time],
      { timeout: 4500 },
    )
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 3000 })
  await check(1080)
  if (process.argv[2]) await page.screenshot({ path: resolve(process.argv[2], 'trial.png'), fullPage: true })
  await click('播放演讲')
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0.1)
  await page.locator('#chapters button').nth(5).click()
  await check(1080, 389)
  await page.evaluate(() => {
    const v = document.querySelector('video')
    v.pause()
    v.currentTime = 393
  })
  await page.waitForFunction(() => document.querySelector('#why').textContent.includes('重新归组'), null, {
    timeout: 3000,
  })
  await click('讲者核对')
  await check(1240, 393)
  assert.equal(await page.locator('video').evaluate((v) => v.paused), true)
  if (process.argv[2]) await page.screenshot({ path: resolve(process.argv[2], 'review.png') })
  await page.locator('#inspect').click()
  await page.locator('.field-v2').waitFor({ timeout: 3000 })
  const locate = page.locator('.map-status>button')
  assert.match(await locate.innerText(), /盲盒解决方案/)
  await click('拆分前')
  assert.match(await locate.innerText(), /解决方案探索/)
  await locate.click()
  const old = await page.locator('.field-note.is-near').getAttribute('data-id', { timeout: 3000 })
  await click('拆分后')
  assert.match(await locate.innerText(), /盲盒解决方案/)
  assert.equal(await page.locator('.field-note.is-near').getAttribute('data-id', { timeout: 3000 }), old)
  await page.locator('.field-note.is-near .field-play').click({ timeout: 3500 })
  await page.locator('.field-note.is-speaking').waitFor({ timeout: 2500 })
  if (process.argv[2]) await page.screenshot({ path: resolve(process.argv[2], 'graph.png') })
  await click('三处重点')
  assert.equal(await page.locator('.field-core.is-priority').count(), 3)
  if (process.argv[2]) {
    await page.waitForTimeout(1300)
    await page.screenshot({ path: resolve(process.argv[2], 'three.png') })
  }
  await click('录制原貌')
  assert.equal(await page.locator('.field-core.is-priority').count(), 0)
  await click('复算重点')
  assert.equal(await page.locator('.field-core.is-priority').count(), 3)
  await click('全场')
  await page.locator('.map-status b').filter({ hasText: '8 个主题 · 82 个要点' }).waitFor({ timeout: 3000 })
  await click('框选切片')
  await page.locator('.field-instruction').waitFor({ timeout: 3000 })
  await page.keyboard.press('Escape')
  await click('回到录像 ×')
  for (const [title, t] of [
    ['多人圆桌', 1138],
    ['楼梯案例', 74],
  ]) {
    await click(title)
    await check(1240)
    await page.locator('#chapters button').last().click()
    await check(1240, t)
    await click('观众大屏')
    await check(1080, t)
    assert.equal(await page.locator('video').evaluate((v) => v.paused), false)
    await click('讲者核对')
    await check(1240, t)
    await page.locator('#endmap').click()
    await page.locator('.field-v2').waitFor({ timeout: 3000 })
    await click('回到录像 ×')
  }
  await click('长演讲')
  await page.locator('.art button').last().click()
  await check(1240, 352)
  assert.equal(
    await page.locator('.art img').evaluateAll((imgs) => imgs.filter((img) => img.naturalWidth > 100).length),
    2,
  )
  await page.setViewportSize({ width: 390, height: 820 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  if (process.argv[2]) await page.screenshot({ path: resolve(process.argv[2], 'phone.png') })
  assert.deepEqual(errors, [])
  console.log('验证六路本地视频、跳转、切换、两张插图和手机宽度，未产生外部请求。')
} finally {
  await browser.close()
}
