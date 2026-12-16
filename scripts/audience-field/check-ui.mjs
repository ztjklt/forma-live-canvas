// Two isolated mobile browser contexts and a presenter, on loopback only.
// Images use a dated local capture unless --network is explicitly supplied.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
const network = process.argv.includes('--network')
const shots = process.env.EXPLORE_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const server = await createServer({ mode: 'test', logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
await server.listen()
const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
const errors = []
function watch(p) {
  p.on('pageerror', (e) => errors.push(e.name + ' ' + e.message.slice(0, 80)))
  p.setDefaultTimeout(12000)
}
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
watch(page)
await page.route('**/*', (route) => {
  const request = route.request()
  if (request.resourceType() === 'media' || (!network && !request.url().startsWith(url))) return route.abort()
  return route.continue()
})
const tap = (p, name) => p.getByRole('button', { name, exact: true }).first().click()
const openRecords = async () => {
  await tap(page, '实时转写')
  await tap(page, '现场记录')
}
const sleep = (ms) => page.waitForTimeout(ms)
const result = { screen: 'Chrome', audienceWindows: [], network, qrDecoded: false, proofs: [] }
function confirm(label) {
  result.proofs.push(label)
  console.log('通过', label)
}
try {
  let calls = 0
  const fixture = 'output/观众探索验证/校园图片/response.json'
  await page.route('**/api/forma/enrichment', async (route) => {
    const { grant, sessionId, id, mode, ...extra } = route.request().postDataJSON()
    if (!grant || !sessionId || mode !== 'image' || id !== 'sysu' || Object.keys(extra).length) {
      errors.push('发现未预期的检索参数')
      return route.abort()
    }
    calls++
    if (network) return route.continue()
    // Without a captured Commons photo, test a real policy denial instead.
    const photo = existsSync(fixture)
      ? { image: JSON.parse(readFileSync(fixture, 'utf8')).image, status: 'ok' }
      : { status: 'miss' }
    await route.fulfill({
      json: { ...photo, id, sessionId, mode, checkedAt: Date.now(), expiresAt: Date.now() + 300000 },
    })
  })
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s) => (window.qaURL = s) } }),
  )
  await page.goto(url + '?open=explore&engine=on')
  await page.locator('.field-reference').first().waitFor()
  assert.equal(calls, 0)
  confirm('本地词表可用，默认没有检索')
  await openRecords()
  await page.locator('.research-panel summary').first().click()
  await tap(page, '确认本场公开，允许所选检索')
  await page.locator('.research-panel [role=status]').first().waitFor()
  const photo = network || existsSync(fixture)
  if (photo) assert.match(await page.locator('.research-panel').innerText(), /图片已核实/)
  await tap(page, '关闭现场记录')
  await page.locator('.field-piece').filter({ hasText: '中山大学' }).first().click()
  await sleep(750)
  if (photo) await page.locator('.reading-drawer figure img').waitFor()
  assert.equal(
    await page.locator('.reading-drawer footer a').getAttribute('href'),
    'https://www.sysu.edu.cn/xxg/zdjj1.htm',
  )
  await tap(page, '收起补充')
  confirm('讲者在原节点阅读，附官网链接')
  await tap(page, '观众扫码浏览')
  await page.getByLabel('需要六位入场码').check()
  await tap(page, '开启只读浏览')
  await page.locator('.room-qr').waitFor()
  await tap(page, '复制链接')
  const href = await page.evaluate(() => window.qaURL)
  const code = await page.locator('.map-room .pin').innerText()
  if (new URL(href).hostname !== '127.0.0.1' || href.includes(code))
    throw Error('只允许本机测试链接，入场码必须分开发放')
  if (process.platform === 'darwin') {
    const image = Buffer.from((await page.locator('.room-qr').getAttribute('src')).split(',')[1], 'base64')
    const decoded = execFileSync(
      '/usr/bin/swift',
      [
        '-e',
        'import Foundation; import CoreImage;let im=CIImage(data: FileHandle.standardInput.readDataToEndOfFile())!;let d=CIDetector(ofType:CIDetectorTypeQRCode,context:nil,options:nil)!;if let f=d.features(in:im).first as? CIQRCodeFeature {print(f.messageString ?? "")}',
      ],
      { input: image, encoding: 'utf8', timeout: 60000 },
    ).trim()
    if (decoded !== href) throw Error('系统二维码解码内容与复制链接不一致')
    result.qrDecoded = true
    confirm('Core Image 实际解码，链接与二维码一致')
  }
  const reader = async (width, height) => {
    const p = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true })
    watch(p)
    await p.goto(href)
    await p.locator('#pin').waitFor()
    assert.equal(await p.locator('#world button').count(), 0)
    await p.locator('#pin').fill(code)
    await tap(p, '进入画布')
    await p.locator('.has-note').first().waitFor()
    result.audienceWindows.push([width, height])
    return p
  }
  const phone = await reader(390, 844),
    other = await reader(412, 892)
  await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click()
  confirm('两个独立浏览器凭码进入，输入前均无公开图')
  const snap = async (name) => {
    if (!shots) return
    await sleep(680)
    for (const [suffix, p] of [
      ['讲者', page],
      ['观众', phone],
    ])
      await p.screenshot({ path: join(shots, name + '-' + suffix + '.png') })
  }
  const select = async (fragment) => {
    await tap(phone, '查看全图')
    await phone.locator('#world').getByRole('button', { name: fragment }).first().tap()
    await phone.locator('#contents h2').waitFor()
  }
  await select('ASR')
  assert.match(await phone.locator('#contents').innerText(), /Automatic Speech Recognition/)
  await snap('01-ASR')
  const first = await phone.locator('#world .selected').getAttribute('data-id')
  await tap(page, '上屏延迟')
  await phone.locator('#follow').filter({ hasText: '新进展' }).waitFor()
  assert.equal(await phone.locator('#world .selected').getAttribute('data-id'), first)
  assert.equal(await other.locator('#world .selected').count(), 0)
  assert.ok(await other.locator('#follow').isDisabled())
  await snap('02-讲者继续')
  confirm('读者保持原节点，另一位跟随讲者')
  await select('中山大学')
  if (photo) {
    await phone.waitForFunction(() => document.querySelector('#contents img')?.naturalWidth > 40)
    await phone.locator('#contents img').scrollIntoViewIfNeeded()
    assert.match(await phone.locator('#contents').innerText(), /CC0|CC BY/)
  }
  await page.locator('.field-piece').filter({ hasText: '中山大学' }).first().click()
  await page.locator('.reading-drawer').waitFor()
  await snap('03-照片来源')
  await tap(page, '收起补充')
  await phone.locator('#follow').tap()
  assert.equal(await phone.locator('#world .selected').count(), 0)
  assert.equal(calls, 1)
  confirm('切换话题仍可查阅来源，所有读者共用一次查询')
  await tap(page, '分母待核')
  await phone.locator('#world button').filter({ hasText: '加权平均延迟' }).first().waitFor()
  assert.doesNotMatch(await phone.locator('#world').innerText(), /Σ|除以|分母/)
  await snap('04-分母待核')
  await tap(page, '补充定义')
  await tap(page, '代入数值')
  await select('Σ')
  assert.match(await phone.locator('#contents').innerText(), /250毫秒/)
  assert.equal(await phone.locator('#contents math mfrac').count(), 1)
  await snap('05-确认算例')
  await tap(page, '撤回算式')
  await phone.waitForFunction(() => !document.querySelector('#world button[aria-label*="Σ"]'))
  for (const p of [phone, other])
    assert.doesNotMatch(await p.locator('body').innerText(), /250毫秒|Σ|撤回这个公式/)
  await snap('06-撤回')
  confirm('不公开缺失分母，确认后得到 250 毫秒，撤回后两端均清空')
  await tap(page, '括号有歧义')
  await openRecords()
  await page.locator('.math-option').first().waitFor()
  assert.doesNotMatch(await phone.locator('#world').innerText(), /n *\+ *1/)
  await snap('07-只问讲者')
  await page.locator('.math-option').first().click()
  await tap(page, '关闭现场记录')
  await select('1 ÷')
  assert.match(await phone.locator('#contents h2').getAttribute('aria-label'), /1 ÷ \(n \+ 1\)/)
  assert.equal(await phone.locator('#contents math mfrac').count(), 1)
  await snap('08-作用域')
  confirm('候选括号私有，讲者确认后原位显示')
  await openRecords()
  const settings = page.locator('.research-panel details').first()
  if (!(await settings.evaluate((e) => e.open))) await settings.locator('summary').click()
  await tap(page, '停止外查并移除联网资料')
  await tap(page, '关闭现场记录')
  await select('中山大学')
  assert.equal(await phone.locator('#contents img').count(), 0)
  await tap(page, '观众扫码浏览')
  await tap(page, '结束分享')
  for (const p of [phone, other]) {
    await p
      .locator('#notice')
      .filter({ hasText: /已结束/ })
      .waitFor()
    assert.equal(await p.locator('#world button').count(), 0)
  }
  confirm('外查停止即移除图片，分享撤销后两端均清空')
  assert.deepEqual(errors, [])
  if (shots) writeFileSync(join(shots, '核验.json'), JSON.stringify(result, null, 2))
} catch (error) {
  console.error('检查中断', error.name, error.message.slice(0, 380), errors)
  throw error
} finally {
  for (const context of browser.contexts()) await context.close().catch(() => {})
  await browser.close()
  await server.close()
}
