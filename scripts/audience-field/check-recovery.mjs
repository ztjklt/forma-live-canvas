// Isolated browser using the actual home and presenter controls. Fake
// device and WebSocket, no live microphone. Only --perform can invoke a
// provider, for the retry of one fixed, public broadcast segment.
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { liveDeepOutline } from '../../server/providers.js'
import { makeMeter } from '../../server/usage.js'
const out = process.env.RECOVERY_SHOTS
if (out) mkdirSync(out, { recursive: true })
const perform = process.argv.includes('--perform')
const source =
  '可是中山大学中轴线的那个问题，在2018年的时候已经解决了，所以这个环评在当时也已经通过，就让这件事情就没有人再跟进。'
const evidence = {
  mode: perform ? '公开节目定稿，第一次回放失败应答，第二次实时请求' : '本机模拟',
  speech: '模拟百炼定稿（固定文字）',
  requests: 0,
}
// Do not load the application's Vite plugin, its credentials or its ASR backend.
const server = await createServer({
  configFile: false,
  envFile: false,
  mode: 'test',
  logLevel: 'error',
  optimizeDeps: { entries: ['index.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
await server.listen()
const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
page.setDefaultTimeout(8000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const tap = async (name) => page.getByRole('button', { name, exact: true }).first().click()
const shot = async (name) => {
  if (out) await page.screenshot({ path: join(out, name + '.png') })
}
const save = () => {
  if (out) writeFileSync(join(out, '核验.json'), JSON.stringify(evidence, null, 2) + '\n')
}
try {
  let feed
  await page.route('**/*', (route) => {
    const request = route.request()
    if (!request.url().startsWith(url) || request.resourceType() === 'media') return route.abort()
    if (request.url().startsWith(url + 'api/')) {
      errors.push('未预期的 API 请求 ' + new URL(request.url()).pathname)
      return route.abort()
    }
    return route.continue()
  })
  await page.routeWebSocket(/\/api\/forma\/listen\?/, async (ws) => {
    feed = ws
    let ready = false
    ws.onMessage((data) => {
      if (!ready) {
        ready = true
        ws.send(JSON.stringify({ ready: true }))
      } else if (data === 'stop') ws.send(JSON.stringify({ end: true }))
    })
  })
  await page.route('**/api/forma/status', (route) =>
    route.fulfill({ json: { aliyun: true, whisper: true, deepseek: true } }),
  )
  await page.route('**/api/forma/outline', async (route) => {
    const input = route.request().postDataJSON()
    if (
      input.text !== source ||
      input.engineVersion !== 2 ||
      input.turns.length !== 1 ||
      input.turns[0].text !== source ||
      input.turns[0].ref !== 0 ||
      input.topicIndex.length ||
      input.previous.length ||
      ++evidence.requests > 2
    ) {
      errors.push([
        '请求越界',
        input.engineVersion,
        input.turns?.length,
        input.text === source,
        input.previous?.length,
      ])
      return route.abort()
    }
    const result = {
      outline: [{ label: '原文片段', points: [source.slice(0, 19) + '…'] }],
      events: [],
      warning: 'DeepSeek 暂未返回有效结果，本段按原文排版',
    }
    if (evidence.requests === 1) return route.fulfill({ json: result })
    const ref = 0
    let next = {
      outline: [{ label: '环评进度', points: ['中山大学中轴线问题2018年已解决，环评当时通过'] }],
      events: [],
      audit: { accepted: [{ ref, start: 0, end: source.length }], rejected: [] },
    }
    if (perform) {
      const store = keyStore({}, await macEntries())
      await store.load(savedProviders())
      await store.unlock('deepseek')
      const meter = makeMeter(),
        used = makeMeter(null)
      const start = performance.now()
      next = await liveDeepOutline(
        {
          ...store.env,
          meter: {
            add(e) {
              meter.add(e)
              used.add(e)
            },
          },
        },
        {
          title: '城市发展',
          turns: [{ ref, text: source }],
          text: source,
          previous: [],
          topicIndex: [],
          engineVersion: 2,
        },
      )
      evidence.ms = Math.round(performance.now() - start)
      evidence.usage = used.report().providers.deepseek
    }
    evidence.response = next
    save()
    return route.fulfill({ json: next })
  })
  await page.goto(url)
  const infinite = page.getByRole('button', { name: '无限画布', exact: true })
  if ((await infinite.getAttribute('aria-pressed')) !== 'true') await infinite.click()
  assert.equal(await infinite.getAttribute('aria-pressed'), 'true')
  await tap('本次模型')
  await page.getByLabel('输入方式').selectOption('aliyun')
  await page.getByLabel('观点整理').selectOption('deepseek')
  await tap('关闭')
  await page.getByLabel('画布主题').fill('城市发展')
  await shot('01-设置')
  await tap('开始收音')
  await page.getByRole('button', { name: '停止收音', exact: true }).waitFor()
  assert.equal(await page.locator('.transcript-window').count(), 0)
  assert.ok(feed)
  feed.send(JSON.stringify({ id: 'ali-51', final: source, at: 604.1, to: 615 }))
  const filter = page.getByRole('button', { name: '未提炼 1', exact: true })
  await tap('实时转写')
  await page.locator('.live-text article').getByText(source).waitFor()
  await tap('现场记录')
  await filter.waitFor()
  await filter.click()
  const retry = page.getByRole('button', { name: /重试第 1 段/ })
  assert.ok(await retry.isDisabled())
  assert.equal(await page.locator('.field-piece').filter({ hasText: '2018' }).count(), 0)
  assert.equal(evidence.requests, 1)
  await page.locator('.stop-recording').first().click()
  await page.waitForFunction(() => !!document.querySelector('.outline-recovery button:nth-child(2):enabled'))
  await shot('02-等待重试')
  await retry.click()
  await page
    .locator('.field-piece')
    .filter({ hasText: /中轴线|环评/ })
    .first()
    .waitFor({ timeout: 40000 })
  await page.getByRole('button', { name: '未提炼 0', exact: true }).waitFor()
  await page.waitForTimeout(1000)
  assert.equal(evidence.requests, 2)
  assert.equal(await page.locator('.record-item').count(), 0)
  await tap('清除筛选')
  assert.equal(await page.locator('.record-item').count(), 1)
  assert.deepEqual(errors, [])
  await tap('关闭现场记录')
  await page.waitForTimeout(950)
  await shot('03-画布')
  evidence.success = true
  save()
  console.log('单段重试通过', evidence)
} catch (e) {
  await shot('失败')
  save()
  console.error((await page.locator('body').innerText()).slice(-430), errors)
  throw e
} finally {
  await browser.close()
  await server.close()
}
