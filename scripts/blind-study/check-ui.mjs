// Optional engineering check in the existing repository. The browser bundle
// and all six roles run from index.html without Playwright or a server.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const chrome = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const p = await chrome.newPage({ viewport: { width: 1380, height: 880 }, acceptDownloads: true })
  const diagnostics = []
  p.on('pageerror', (e) => diagnostics.push(e.message))
  p.on('request', (req) => {
    if (!/^(file|blob|data):/.test(req.url())) diagnostics.push('external request')
  })
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await p.goto(new URL('./index.html', import.meta.url).href)
  await click('查看缺失项')
  assert.match(await p.locator('body').innerText(), /演练，不计入成绩/)
  await click('返回')
  await click('开始合成演练')
  for (const n of ['第一', '第二']) {
    await click('开始' + n + '段')
    await p.locator('textarea').first().waitFor({ timeout: 11000 })
    await p.locator('textarea').first().fill('模拟试跑')
    await click('听 30 秒原声')
    await p.locator('textarea').first().waitFor({ timeout: 38000 })
    for (const area of await p.locator('textarea').all()) await area.fill('合成答案')
    await click('开始找回旧点')
    await p.getByRole('slider').fill('18000')
    await click('选定这一帧')
  }
  assert.match(await p.locator('body').innerText(), /合成演练已完成/)
  const [download] = await Promise.all([p.waitForEvent('download'), click('保存单独的演练答卷')])
  const stream = await download.createReadStream()
  const data = JSON.parse(await stream.toArray().then((chunks) => Buffer.concat(chunks).toString()))
  assert.equal(data.simulation, true)
  assert.equal(data.trials.length, 2)
  for (const t of data.trials) {
    assert.equal(t.selectedMs, 18000)
    assert.equal(t.valid, true)
    console.log('演练', t.id, '静看', t.staticMs, '毫秒，有声', t.playMs, '毫秒')
  }
  assert.deepEqual(diagnostics, [])
  console.log('模拟双试次已完成，未发出网络请求。')
} finally {
  await chrome.close()
}
