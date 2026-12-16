import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

// Exercise getUserMedia, AudioWorklet and the production Studio hook using
// Chrome's synthetic microphone. Intercept the ASR socket entirely in memory.
const source = `
  import React, { useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { useStudio } from '../src/Studio.jsx'
  const levels = window.levels = []
  const lines = window.lines = []
  const captions = {
    level: n => levels.push(n),
    text: (s, final) => lines.push([s, final]),
    clear: () => lines.push(null),
  }
  function App() {
    const [open, openPanel] = useState(false)
    const studio = useStudio({
      captionInput: captions, say: console.log, openPanel, panelOpen: open, width: 1100, infinite: true,
      openMinutes: () => { window.minutesOpened = true },
      visuals: { theme: 'ink' }, paused: true, positions: {}, resetCamera() {}, resetField() {},
    })
    window.studio = studio
    return <>
      <button onClick={() => studio.enter({
        title: '书展', writer: 'excerpt', speech: 'whisper', outline: [], records: [], sources: {},
        startExploring: true, recordNow: true,
      })}>开始</button>
      {!open && studio.session && <button onClick={studio.showText}>实时转写</button>}
      {open && studio.session && studio.panel()}
    </>
  }
  createRoot(document.querySelector('main')).render(<App />)
`

async function client() {
  const entry = resolve('tests/virtual-capture.jsx')
  const { output } = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'capture',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? source : null),
      },
    ],
    build: { write: false, rollupOptions: { input: entry, output: { inlineDynamicImports: true } } },
  })
  return output.find((a) => a.type === 'chunk').code
}

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  'mic level, evolving text and final reach the stage with the transcript closed',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const js = await client()
    const browser = await chromium.launch({
      executablePath,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    })
    t.after(() => browser.close())
    const page = await browser.newPage()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<main></main><script type=module src="/test.js"></script>',
        })
      if (url.pathname === '/test.js') return route.fulfill({ contentType: 'text/javascript', body: js })
      return route.abort()
    })
    let send,
      frames = 0
    await page.routeWebSocket('**/*', (ws) => {
      send = (item) => ws.send(JSON.stringify(item))
      ws.onMessage((data) => {
        if (data === ' ') send({ ready: true })
        else if (data === 'stop') {
          send({ final: '收尾内容' })
          send({ end: true })
        } else if (data.length === 4800) frames++
      })
    })
    await page.goto('http://127.0.0.1:8276/')
    await page.getByText('开始').click()
    await page.waitForFunction(() => studio.state === '正在收音')
    assert.equal(await page.locator('.transcript').count(), 0)
    const tap = (name) => page.getByRole('button', { name, exact: true }).click()
    await tap('实时转写')
    await page.getByLabel('麦克风输入电平').waitFor({ state: 'attached' })
    await tap('关闭实时转写')
    assert.equal(await page.locator('.mic-level').count(), 0)
    await page.evaluate(() => {
      levels.length = 0
    })
    await page.waitForFunction(() => levels.length > 3 && levels.some((n) => n > 0))
    assert.ok(frames >= 3)
    send({ partial: '甲' })
    send({ partial: '管' })
    send({ partial: '甲馆', replace: true })
    await page.waitForFunction(() => studio.partial === '甲馆')
    assert.equal(await page.evaluate(() => studio.session.records.length), 0)
    await tap('实时转写')
    await page.locator('.live-draft').getByText('甲馆').waitFor()
    assert.ok(await page.getByRole('button', { name: '会议纪要' }).isDisabled())
    await tap('现场记录')
    await page.locator('.record-scroll').getByText('甲馆').waitFor()
    await tap('返回实时转写')
    await tap('关闭实时转写')
    send({ final: '甲馆有三百座' })
    await page.waitForFunction(() => studio.session.records.length === 1)
    await tap('实时转写')
    await page.locator('.live-text article').getByText('甲馆有三百座').waitFor()
    await tap('停止收音')
    await page.waitForFunction(() => !studio.state)
    await page.locator('.live-text article').getByText('收尾内容').waitFor()
    await tap('会议纪要')
    assert.equal(await page.evaluate(() => window.minutesOpened), true)
    await tap('要点速览')
    await page.locator('.live-topic').first().waitFor()
    await tap('逐句原文')
    assert.equal(await page.locator('.live-text article').count(), 2)
    assert.deepEqual(await page.evaluate(() => lines.filter(Boolean)), [
      ['甲', false],
      ['甲管', false],
      ['甲馆', false],
      ['甲馆有三百座', true],
    ])
    assert.deepEqual(await page.evaluate(() => studio.session.records.map((r) => r.text)), [
      '甲馆有三百座',
      '收尾内容',
    ])
    assert.equal(await page.evaluate(() => lines.at(-1)), null)
    await tap('关闭实时转写')
    await page.evaluate(() =>
      studio.enter({
        title: '文字画布',
        writer: 'excerpt',
        speech: 'local',
        outline: [],
        records: [{ text: '本次活动在周末举办。', speaker: '小林' }],
      }),
    )
    await tap('实时转写')
    await page.locator('.live-text article').getByText('小林').waitFor()
    assert.equal(await page.getByRole('button', { name: '开始收音' }).count(), 0)
    await tap('现场记录')
    await page.getByLabel('补充发言').fill('入场时记得携带学生证。')
    await tap('添加摘录')
    await tap('关闭现场记录')
    await tap('实时转写')
    await page.locator('.live-text article').getByText('入场时记得携带学生证。').waitFor()
    await tap('要点速览')
    await page.locator('.live-topic').first().waitFor()
    assert.deepEqual(errors, [])
  },
)
