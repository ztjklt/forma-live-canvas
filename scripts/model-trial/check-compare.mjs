import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
const path = 'output/观众探索验证/混合模型试跑/'
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--mute-audio'],
  headless: true,
})
try {
  for (const [width, height] of [
    [1536, 960],
    [390, 844],
    [320, 700],
    [844, 390],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, offline: true, reducedMotion: 'reduce' })
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    p.on('request', (r) => {
      if (/^https?:/i.test(r.url())) errors.push('online')
    })
    p.setDefaultTimeout(5400)
    await p.goto(pathToFileURL('previews/混合模型试跑/画布对照.html').href)
    const shot = async (k) => {
      await p.waitForTimeout(430)
      await p.screenshot({ path: path + k + width + '.jpg', quality: 93 })
      const results = await p.evaluate(() => {
        const nodes = [...document.querySelectorAll('.sheet')]
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          sheets: nodes.map((n) => {
            const root = n.querySelector('.field-root')
            const bounds=n.getBoundingClientRect()
            if ([...n.querySelectorAll('.view-tools button')].some(b=>{
              const rect=b.getBoundingClientRect()
              return rect.width && (rect.left < bounds.left-1 || rect.right>bounds.right+1)
            })) throw Error('工具栏超出画布')
            if (
              ![...n.querySelectorAll('.field-node strong')].some(
                (e) => e.offsetHeight && getComputedStyle(e).visibility === 'visible',
              )
            )
              throw Error('文字不可见')
            return [
              root?.clientHeight,
              root?.clientWidth,
              n.querySelectorAll('.field-node').length,
              n.querySelector('.field-layer')?.dataset.lens || '-',
            ]
          }),
        }
      })
      console.log(k, width, results)
      assert(results.overflow <= 1)
      assert(results.sheets.every(([h, w, n]) => h > 100 && w > 140 && n > 0))
    }
    const select = p.locator('.sheet-title select').first()
    await p.waitForSelector('.field-node')
    await shot('开场')
    await p.getByRole('button', { name: '播放', exact: true }).click()
    await p.waitForFunction(() => document.querySelector('audio').currentTime > 569.1)
    await p.getByRole('button', { name: '暂停', exact: true }).click()
    await p.getByText('并排', { exact: true }).click()
    await select.selectOption('sol0')
    await p.locator('nav button').nth(4).click()
    await shot('暂不')
    await select.selectOption('ds')
    await p.locator('nav button').last().click()
    await shot('片尾')
    await p.getByText('单幅', { exact: true }).click()
    await select.selectOption('sol')
    await p.locator('nav button').nth(5).click()
    await shot('比较')
    await p.locator('header button').last().click()
    await p.locator('nav button').first().click()
    await p.waitForFunction(() => document.querySelector('audio').currentTime < 2)
    assert.equal(await p.locator('.waiting').count(), 1)
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await browser.close()
}
