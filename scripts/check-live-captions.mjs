// node scripts/check-live-captions.mjs  (optional CHROME_BIN, UI_SHOTS)
// Production React entry, two Chrome windows, synthetic microphone and ASR.
// Keep all requests in memory. No backend, saved credentials or real device.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

const { output } = await build({
  configFile: false,
  envFile: false,
  logLevel: 'error',
  define: { 'import.meta.env.DEV': 'true' }, // expose the loopback recording UI
  build: {
    write: false,
    rollupOptions: { input: resolve('src/main.jsx'), output: { inlineDynamicImports: true } },
  },
})
const js = output.find((a) => a.type === 'chunk').code
const css = output.find((a) => a.fileName.endsWith('.css')).source
const shots = process.env.UI_SHOTS
if (shots) await mkdir(shots, { recursive: true })

// Run after the browser's WebSocket interceptor and before React. Measure
// receipt to the first animation frame with visible DOM, not ASR latency.
function instrument() {
  if (location.hash.startsWith('#project-')) {
    const mirror = new BroadcastChannel(location.hash.slice(1))
    window.sentLines = []
    mirror.onmessage = ({ data }) => {
      if (data.type === 'caption' && data.data?.text) window.sentLines.push(data.data.text)
    }
    return
  }
  window.timings = []
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args)
      this.addEventListener('message', ({ data }) => {
        const { id, partial, final } = JSON.parse(data)
        if (id !== 1) return
        const start = performance.now()
        const whenVisible = (selector, kind) => {
          const frame = () => {
            const el = [...document.querySelectorAll(selector)].find((n) =>
              n.textContent.includes(partial || final),
            )
            const ms = performance.now() - start
            if (el?.checkVisibility({ opacityProperty: true }) && el.getBoundingClientRect().width)
              window.timings.push({ kind, ms: Math.round(ms) })
            else if (ms < 2500) requestAnimationFrame(frame)
          }
          requestAnimationFrame(frame)
        }
        whenVisible('.voice-caption', final ? '定稿字幕' : '临时字幕')
        if (final) whenVisible('.field-node', '本机摘录节点')
      })
    }
  }
}

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<link rel="stylesheet" href="/app.css"></head><body><div id="root"></div>
<script>(${instrument.toString()})()</script><script type="module" src="/app.js"></script></body></html>`
const origin = 'http://127.0.0.1:8792'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
})
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 890 },
    serviceWorkers: 'block',
  })
  context.setDefaultTimeout(8000)
  const errors = []
  context.on('weberror', (e) => errors.push(e.error().message))
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) {
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
      if (url.pathname === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: js })
      if (url.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
      if (url.pathname === '/api/forma/status') return route.fulfill({ json: { whisper: true } })
      if (/^\/art\/[\w-]+\.webp$/u.test(url.pathname))
        return route.fulfill({ path: join('public', url.pathname) })
      if (url.pathname.startsWith('/api/')) errors.push('未预期的 API 请求 ' + url.pathname)
    }
    return route.abort()
  })
  let send,
    frames = 0,
    peak = 0
  await context.routeWebSocket('**/*', (ws) => {
    if (!ws.url().startsWith('ws://127.0.0.1:8792/api/forma/listen?provider=whisper&')) {
      errors.push('未预期的 WebSocket 请求')
      return ws.close()
    }
    send = (item) => ws.send(JSON.stringify(item))
    ws.onMessage((data) => {
      if (data === ' ') send({ ready: true })
      else if (data === 'stop') {
        send({ id: 'tail', final: '收尾句' })
        send({ end: true })
      } else if (data.length === 4800) {
        frames++
        for (let i = 0; i < data.length; i += 2) peak = Math.max(peak, Math.abs(data.readInt16LE(i)))
      }
    })
  })
  const host = await context.newPage()
  const tap = (name) => host.getByRole('button', { name, exact: true }).click()
  await host.goto(origin)
  await host.getByLabel('画布主题').fill('书展场地')
  const infinite = host.getByRole('button', { name: '无限画布', exact: true })
  if ((await infinite.getAttribute('aria-pressed')) !== 'true') await infinite.click()
  assert.equal(await infinite.getAttribute('aria-pressed'), 'true')
  await tap('本次模型')
  await host.getByLabel('输入方式').selectOption('whisper')
  await host.getByLabel('观点整理').selectOption('excerpt')
  await tap('关闭')
  await tap('开始收音')
  const transcript = host.getByRole('button', { name: '实时转写', exact: true })
  await host.getByRole('button', { name: '停止收音', exact: true }).waitFor()
  assert.equal(await transcript.getAttribute('aria-expanded'), 'false')
  const viewport = await host.locator('.infinite-stage').boundingBox()
  await transcript.click()
  await host.getByLabel('麦克风输入电平').waitFor()
  assert.equal((await host.locator('.infinite-stage').boundingBox()).width, viewport.width)
  const toggle = host.locator('.voice-switch')
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
  await tap('演示选项')
  const [screen] = await Promise.all([context.waitForEvent('page'), tap('打开独立投影窗口')])
  await screen.locator('.infinite-stage').waitFor()
  assert.equal(await screen.locator('.transcript-window').count(), 0)
  const audience = await screen.locator('.infinite-stage').boundingBox()
  await tap('并排显示')
  const docked = await host.locator('.infinite-stage').boundingBox()
  const panel = await host.locator('.transcript-window').boundingBox()
  assert.ok(docked.width < viewport.width && docked.x + docked.width <= panel.x + 1)
  assert.deepEqual(await screen.locator('.infinite-stage').boundingBox(), audience)
  await tap('并排显示')
  assert.equal((await host.locator('.infinite-stage').boundingBox()).width, viewport.width)
  const quiet = async () => {
    // A timed-out line would also disappear by itself after a few seconds.
    await screen.locator('.voice-caption').waitFor({ state: 'detached', timeout: 1000 })
    assert.deepEqual(
      await screen.evaluate(() => sentLines.filter((s) => /未开|暂停|恢复后|私密|重载后|收尾句/.test(s))),
      [],
    )
  }
  const cue = async (item) => {
    const value = item.partial || item.final
    send(item)
    await Promise.all(
      [host, screen].map((p) => p.locator('.voice-caption[aria-label="' + value + '"]').waitFor()),
    )
  }
  const capture = async (name) => {
    if (shots)
      await Promise.all(
        [host, screen].map((p, i) =>
          p.screenshot({ path: join(shots, name + (i ? '大屏' : '讲者') + '.png') }),
        ),
      )
  }

  send({ id: 0, partial: '未开字幕' })
  await host.locator('.live-draft').getByText('未开字幕').waitFor()
  assert.equal(await host.locator('.voice-caption').count(), 0)
  await toggle.click()
  send({ id: 0, partial: '未开的半句', replace: true })
  await host.locator('.live-draft').getByText('未开的半句').waitFor()
  await quiet()
  send({ id: 0, final: '' })
  await tap('关闭实时转写')
  assert.equal(await host.locator('.transcript-window').count(), 0)
  await cue({ id: 1, partial: '我们在看' })
  await screen.waitForFunction(
    () => Number(document.querySelector('.voice-caption')?.style.getPropertyValue('--voice-rise')) > 0,
  )
  await cue({ id: 1, partial: '我们在看两个厂地', replace: true })
  await host.waitForFunction(() => timings.length === 2)
  await cue({ id: 1, partial: '我们在看两个场地', replace: true })
  await host.waitForFunction(() => timings.length === 3)
  assert.equal(await screen.locator('.field-node').filter({ hasText: '两个场地' }).count(), 0)
  await capture('临时更正')
  const final = '我们在看两个场地，甲馆有三百座。'
  await cue({ id: 1, final })
  await host.waitForFunction(() => timings.length === 5)
  await screen.locator('.field-node').filter({ hasText: final }).waitFor()
  await capture('定稿')
  console.log('模拟识别事件到讲者端首个可见动画帧（毫秒）', await host.evaluate(() => timings))

  send({ id: 'paired', partial: '跟是船交是先' })
  send({ id: 'paired', final: '可是传教士先把那个。' })
  await cue({ id: 2, partial: '乙馆两百座' })
  for (const p of [host, screen]) {
    assert.equal(await p.locator('.voice-previous').textContent({ timeout: 1000 }), '可是传教士先把那个。')
    assert.equal(await p.locator('.voice-line').textContent(), '乙馆两百座')
  }
  await tap('锁定投影')
  await quiet()
  send({ id: 2, partial: '暂停期间', replace: true })
  await tap('恢复同步')
  send({ id: 2, partial: '恢复后的半句', replace: true })
  send({ id: 2, final: '' })
  await cue({ id: 3, partial: '周六内部试展' })
  await tap('黑屏')
  await screen.locator('.audience-blackout').waitFor()
  send({ id: 3, partial: '暂停期间', replace: true })
  await tap('恢复投影')
  await tap('恢复同步')
  send({ id: 3, partial: '恢复后仍是旧句', replace: true })
  send({ id: 3, final: '' })
  await cue({ id: 4, partial: '展览时间' })
  send({ id: 4, partial: '私密内容', replace: true })
  await quiet()
  send({ id: 4, final: '' })

  await cue({ id: 5, partial: '周六上午' })
  await screen.reload()
  await screen.locator('.field-node').filter({ hasText: final }).waitFor()
  send({ id: 5, partial: '重载后的旧句', replace: true })
  await host.locator('.voice-caption[aria-label="重载后的旧句"]').waitFor()
  await quiet()
  send({ id: 5, final: '' })
  await cue({ id: 6, partial: '换个场地' })
  assert.deepEqual(await screen.evaluate(() => sentLines), ['换个场地'])
  await toggle.click()
  await quiet()
  send({ id: 6, partial: '暂停期间的旧句', replace: true })
  await toggle.click()
  send({ id: 6, partial: '恢复后的旧句', replace: true })
  send({ id: 6, final: '' })
  await cue({ id: 7, partial: '接下来讨论票价' })
  await tap('停止收音')
  await screen.locator('.field-node').filter({ hasText: '收尾句' }).waitFor()
  await quiet()
  assert.ok(frames > 0 && peak > 0)
  assert.deepEqual(errors, [])
  console.log(
    '通过双屏收音、转写浮窗、更正、定稿、投影锁定、黑屏、隐私、重载和停止。Chrome 虚拟麦克风 PCM 帧数',
    frames,
    '峰值',
    peak,
  )
} finally {
  await browser.close()
}
