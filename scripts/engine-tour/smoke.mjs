import { chromium } from 'playwright-core'
import { pathToFileURL, fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const dir = fileURLToPath(new URL('../../', import.meta.url))
const out = path.join(dir, 'output/观众探索验证/视觉引擎导览')
const file = path.join(dir, 'previews/视觉引擎导览/织语视觉引擎.html')
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--mute-audio'],
})
const fast = process.argv.includes('--fast')
const results = []
try {
  for (const [width, height] of fast
    ? [
        [1440, 900],
        [390, 844],
      ]
    : [
        [1440, 900],
        [390, 844],
        [320, 700],
        [844, 390],
        [1280, 720],
      ]) {
    const p = await browser.newPage({ viewport: { width, height }, offline: true, reducedMotion: 'reduce' })
    const err = []
    p.setDefaultTimeout(4000)
    p.on('pageerror', (e) => {
      err.push(e.message)
      console.log('error', e.message)
    })
    p.on('request', (r) => {
      if (/^https?:/i.test(r.url())) err.push('online')
    })
    await p.goto(pathToFileURL(file).href)
    const shot = async (name) => {
      await p.waitForTimeout(245)
      await p.screenshot({ path: path.join(out, name + width + '.jpg'), quality: 94 })
      const info = await p.evaluate(() => {
        const root = document.querySelector('.field-root'),
          frame = root.getBoundingClientRect()
        const labels = [...root.querySelectorAll('.field-node[data-pair] strong')].filter(
          (n) => n.offsetHeight,
        )
        const clipped = labels
          .filter((n) => {
            let a = n.getBoundingClientRect()
            return (
              a.left < frame.left - 1 ||
              a.right > frame.right + 1 ||
              a.top < frame.top - 1 ||
              a.bottom > frame.bottom + 1
            )
          })
          .map((n) => n.innerText)
        const overlap = []
        for (let a of labels) {
          for (let b of labels.slice(labels.indexOf(a) + 1)) {
            const l = a.getBoundingClientRect(),
              r = b.getBoundingClientRect()
            if (
              Math.min(l.right, r.right) - Math.max(l.left, r.left) > 2 &&
              Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top) > 2
            )
              overlap.push([a.innerText, b.innerText])
          }
        }
        return {
          lens: root.querySelector('.field-layer').dataset.lens,
          labels: labels.length,
          clipped,
          overlap,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        }
      })
      results.push({ width, name, ...info })
      if (info.clipped.length || info.overlap.length || info.overflow || !info.labels)
        console.log(width, name, info)
    }
    const nav = (name) => p.locator('nav button').filter({ hasText: name }).click()
    await p.waitForSelector('.field-node[data-pair]')
    await shot('架构')
    await p.locator('[data-pair="landmark"]').filter({ hasText: '关系核验' }).click()
    await shot('关系')
    await nav('三个问题')
    await shot('路线')
    await nav('原声实测')
    await shot('实测')
    await nav('关系复盘')
    await shot('证据')
    assert.equal(await p.locator('.audit .item').count(), 6)
    await p.locator('.filters button').last().click()
    assert.equal(await p.locator('.audit .item').count(), 13)
    await p.locator('.audit .item summary').nth(9).click()
    assert.match(await p.locator('.audit .item').nth(9).innerText(), /已有关系/)
    await nav('原声实测')
    await p.locator('.switch button').last().click()
    await p.waitForSelector('main[data-page=revised] [data-pair]')
    await shot('修订')
    // The overview intentionally drops the endpoint captions at the smallest
    // sizes, keeping them in the same public graph and the narration panel.
    assert((await p.locator('.stage').textContent()).includes('加强滨海湿地保护'))
    assert((await p.locator('.body').innerText()).includes('加强滨海湿地保护'))
    if (width >= 1280) assert((await p.locator('.stage').innerText()).includes('加强滨海湿地保护'))
    await nav('架构全图')
    if (width === 1440) {
      const download = p.waitForEvent('download')
      await p.locator('button[aria-label="导出当前切片"]').click()
      const dest = path.join(out, '导出架构.png')
      await (await download).saveAs(dest)
      assert(fs.statSync(dest).size > 4000)
      await p.locator('button[aria-label="框选切片"]').click()
      const root = await p.locator('.field-root').boundingBox()
      await p.mouse.move(root.x + 0.16 * root.width, root.y + 0.23 * root.height)
      await p.mouse.down()
      await p.mouse.move(root.x + 0.7 * root.width, root.y + 0.76 * root.height, { steps: 8 })
      await p.mouse.up()
      await p.waitForFunction(() => document.querySelector('.toolrow').textContent.includes('自由浏览'))
      await p.locator('.tools [title="查看全图"]').click()
    }
    await p.locator('.listen').click()
    await p.waitForFunction(() => document.querySelector('audio').currentTime > 0.05)
    await p.locator('.listen').click()
    assert(await p.locator('audio').evaluate((n) => n.paused))
    for (const [i, key] of [
      'map',
      'part',
      'part',
      'part',
      'sample',
      'part',
      'audit',
      'sample',
      'sample',
      'revised',
      'part',
      'road',
    ].entries()) {
      if (i) await p.locator('[aria-label="下一段"]').click()
      await p.waitForSelector('main[data-page=' + key + ']')
      if (!fast && [0, 5, 6, 8, 9, 11].includes(i)) await shot('导览' + i + '-')
    }
    await p.locator('[aria-label="结束讲解"]').click()
    await nav('架构全图')
    for (const target of ['语音识别', '事实提炼', '话题归组', '关系核验', '画布编排', '观众浏览']) {
      await p.locator('[data-pair="landmark"]').filter({ hasText: target }).click()
      await p.waitForSelector('main[data-page=part] .reader h2')
      await p.locator('.headnote button').click()
    }
    assert.deepEqual(err, [])
    await p.close()
  }
  assert(
    results.every((s) => !s.clipped.length && !s.overlap.length && !s.overflow && s.labels > 0),
    '检查画布文字和窗口适配',
  )
  console.log('通过', results.length, '个取景，含点击、讲解、修订切换和导出。')
} finally {
  fs.writeFileSync(path.join(out, '窗口检查.json'), JSON.stringify(results, null, 2))
  await browser.close()
}
