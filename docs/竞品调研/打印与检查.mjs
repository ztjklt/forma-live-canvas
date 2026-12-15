// 本地静态文档的打印、溢出检查和自动化回归。无网络依赖。
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const root = new URL('../../', import.meta.url),
  file = (p) => fileURLToPath(new URL(p, root))
await mkdir(file('output/pdf'), { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const errors = []
  const page = await browser.newPage({
    viewport: { width: 1366, height: 934 },
    offline: true,
    acceptDownloads: true,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(new URL('./织语竞品调研.html', import.meta.url).href)
  await page.emulateMedia({ media: 'print' })
  const stats = await page.evaluate(async () => {
    await document.fonts.ready
    const box = (x) => x.getBoundingClientRect()
    return [...document.querySelectorAll('.sheet')].map((s) => [
      s.id,
      Math.round(box(s.querySelector('footer')).top - box(s.querySelector('.sheetbody')).bottom),
      Math.round(s.scrollWidth - s.clientWidth),
      Math.round(s.scrollHeight - s.clientHeight),
    ])
  })
  console.table(stats)
  const pdf = file('output/pdf/织语竞品调研.pdf')
  await page.pdf({
    path: pdf,
    format: 'A4',
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
    outline: true,
  })
  await page.emulateMedia({ media: 'screen' })
  assert.equal(await page.locator('.sheet').count(), 18)
  assert.equal(await page.locator('.record').count(), 32)
  const allRefs = await page
    .locator('#report a[target]')
    .evaluateAll((ls) => [...new Set(ls.map((a) => a.href))])
  assert.equal(allRefs.length, 79)
  assert(!/<br>|undefined|\uFFFD/.test(await page.locator('#report').innerText()))
  let $ = (id) => page.locator('#' + id)
  const tab = async (id) => {
    await page.locator('.tabs a[href="#' + id + '"]').click()
    await $(id === 's01' ? 'report' : id).waitFor({ state: 'visible' })
  }
  await tab('matrix')
  assert.equal(await $('tgrid').locator('tbody tr').count(), 32)
  await $('cat').selectOption('直接对手')
  assert.equal(await $('tgrid').locator('tbody tr').count(), 8)
  await $('tag').selectOption('实操')
  assert.equal(await $('tgrid').locator('tbody tr').count(), 2)
  for (const id of [1, 2]) await page.locator('[data-pick="' + id + '"]').check()
  await $('compare').click()
  assert.match(await $('content').innerText(), /已选|Weave/)
  assert.match(await $('content').innerText(), /Tellavibe/)
  assert.match(await $('content').innerText(), /织语 · 本机版/)
  await $('withOwn').uncheck()
  assert.doesNotMatch(await $('content').innerText(), /织语 · 本机版/)
  await $('withOwn').check()
  await $('close').click()
  const download = page.waitForEvent('download')
  await $('csv').click()
  const csv = await readFile(await (await download).path(), 'utf8')
  assert(
    csv.includes('https://sayweave.com/pricing') &&
      csv.includes('现场成图') &&
      !csv.includes('https://www.iflyrec.com/'),
  )
  await $('clear').click()
  await $('q').fill('撤回')
  assert((await $('tgrid').locator('tbody tr').count()) > 0)
  await $('q').fill('不存在的品牌名')
  assert(await $('csv').isDisabled())
  await $('clear').click()
  await tab('cost')
  const estimate = await $('est').innerText()
  for (const t of ['$24', '£12.99', '$30', '2,040']) assert(estimate.includes(t), t)
  await $('人数').fill('31')
  assert.match(await $('est').innerText(), /须询价/)
  await $('次数').fill('0')
  assert.match(await $('total').innerText(), /请输入/)
  await $('default').click()
  assert.equal(await $('est').innerText(), estimate)
  const tmp = file('tmp/pdfs/zhiyu-research/')
  if (process.argv.includes('--preview')) await mkdir(tmp, { recursive: true })
  for (const width of [1366, 390, 330]) {
    await page.setViewportSize({ width, height: 868 })
    for (const id of ['s01', 'matrix', 'cost']) {
      if ((await page.url()).split('#')[1] !== id) await tab(id)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert(overflow <= 1, 'overflow ' + width + ' ' + id + ' ' + overflow)
      if (process.argv.includes('--preview') && width !== 330)
        await page.screenshot({ path: tmp + id + width + '.png' })
    }
  }
  assert.deepEqual(errors, [])
  console.log('目录、32 档、79 链接、筛选、比较、下载与试算通过')
  assert(
    stats.every(([id, gap, x, y]) => gap >= 8 && x < 2 && y < 2),
    '请调整打印溢出或页脚间距',
  )
} finally {
  await browser.close()
}
