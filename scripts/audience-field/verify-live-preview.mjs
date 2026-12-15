import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'

const [site, out] = process.argv.slice(2)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--mute-audio'],
})
const errors = [],
  results = []
mkdirSync(out, { recursive: true })
const local = (path) => pathToFileURL(resolve(site, path)).href
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [844, 390],
    [320, 700],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, offline: true, reducedMotion: 'reduce' })
    p.setDefaultTimeout(6000)
    p.on('pageerror', (err) => errors.push(err.message))
    const snap = async (name) => {
      await p.waitForTimeout(180)
      await p.screenshot({
        path: join(out, name + width + '.jpg'),
        quality: 91,
        type: 'jpeg',
        fullPage: true,
      })
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        name + ' overflow at ' + width,
      )
    }
    await p.goto(local('从这里看.html'))
    await p.waitForFunction(() => document.querySelector('video').readyState > 0)
    await snap('入口')
    await p.locator('.toc button').filter({ hasText: '第三个核心' }).click()
    await p.waitForFunction(() => document.querySelector('video').currentTime > 588)
    await p.evaluate(() => document.querySelector('video').pause())
    await snap('跳转')
    for (const index of [1, 2, 3, 0]) {
      await p.locator('nav button').nth(index).click()
      await p.waitForFunction((i) => {
        const v = document.querySelector('video')
        return (
          v.readyState >= 2 &&
          !v.seeking &&
          v.videoWidth === 1920 &&
          v.videoHeight === (i === 1 ? 1080 : 1240) &&
          Math.abs(v.currentTime - (i === 3 ? 49 : 589)) < 2
        )
      }, index)
      const link = decodeURI(await p.locator('#map').getAttribute('href'))
      assert(link.includes(index === 2 ? '首轮可交互画布.html#' : '/可交互画布.html#'))
    }
    // Start from the recording. The overview must show only cores that
    // existed at that moment, including during a seek across a promotion.
    await p.locator('#map').click()
    await p.waitForSelector('.playback main')
    await p.waitForFunction(() => Math.abs(document.querySelector('audio').currentTime - 589) < 2)
    const atFilm = await p.locator('.mode').textContent()
    assert(atFilm.includes('自由浏览') && atFilm.includes('2 个核心'))
    await snap('同刻全图')
    await p.locator('input[type=range]').fill('591')
    await p.waitForFunction(() => document.querySelector('.mode').textContent.includes('3 个核心'))
    assert((await p.locator('.mode').textContent()).includes('自由浏览'))
    await p.locator('nav button').filter({ hasText: '多个核心' }).click()
    await p.waitForSelector('.field-guide')
    await snap('双核心')
    // Narrow screens retain the two topic buttons and omit the caption.
    const hubs = p.locator('.field-guide button[data-guide]:not(.field-guide-context):visible')
    const list = await hubs.allInnerTexts()
    assert(list.length >= 2 && new Set(list).size === list.length)
    await hubs.last().click()
    await p.waitForFunction(() => document.querySelector('.mode').textContent.includes('自由浏览'))
    await p.locator('nav button').filter({ hasText: '资料' }).click()
    await p.waitForSelector('.reading-drawer img')
    const photo = await p
      .locator('.reading-drawer img')
      .first()
      .evaluate((i) => i.complete && i.naturalWidth > 0)
    assert(photo)
    await snap('资料')
    await p.locator('nav button').filter({ hasText: '结尾全图' }).click()
    await snap('全图')
    // Overview intentionally replaces the close-up navigator with spatial
    // labels. Verify the actual public nodes, not a hidden HUD.
    const final = await p.locator('.mode').textContent()
    const names = await p.evaluate(() => {
      const { frames } = JSON.parse(document.querySelector('#recording').textContent)
      return frames
        .at(-1)
        .graph.branches.filter((b) => b.core)
        .map((b) => b.label)
    })
    assert(names.length >= 2 && final.includes(names.length + ' 个核心'))
    for (const term of names) assert((await p.locator('main').innerText()).includes(term))
    await p.locator('nav button').filter({ hasText: '从头听' }).click()
    await p.waitForFunction(
      () =>
        document.querySelector('audio').currentTime > 0 && document.querySelector('audio').currentTime < 3,
    )
    await p.evaluate(() => document.querySelector('audio').pause())
    await p.goto(local('修正回访后离线复算.html'))
    await p.locator('nav button').filter({ hasText: '多个核心' }).click()
    await p.waitForSelector('.field-guide')
    const revised = await hubs.allInnerTexts()
    assert(revised.length === 2 && (await p.locator('.mode').textContent()).includes('2 个核心'))
    await p.locator('nav button').filter({ hasText: '资料' }).click()
    await p.waitForSelector('.reading-drawer img')
    assert((await p.locator('.mode').textContent()).includes('3 个核心'))
    await snap('修正后资料')
    await p.goto(local('首轮可交互画布.html') + '#at=611&view=map')
    await p.waitForSelector('.playback main')
    await p.waitForFunction(() => Math.abs(document.querySelector('audio').currentTime - 611) < 1)
    assert((await p.locator('.mode').textContent()).includes('1 个核心'))
    results.push({ width, height, list, atFilm, final, photo, playback: true, revised })
    await p.close()
  }
  assert.deepEqual(errors, [])
  writeFileSync(join(out, '核验.json'), JSON.stringify({ results, errors }, null, 2))
  console.log('通过', results.length, '个窗口，影片、同刻切换、回听、核心、资料、全图')
} finally {
  await browser.close()
}
