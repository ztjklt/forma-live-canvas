import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
export async function openSurface(folder, { replay = false } = {}) {
  const code = (
    await build({
      entryPoints: [fileURLToPath(new URL('wall.js', import.meta.url))],
      bundle: true,
      outdir: 'packed',
      define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
      write: false,
      minify: true,
      platform: 'browser',
      format: 'iife',
    })
  ).outputFiles
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: [
      '--mute-audio',
      '--disable-gpu',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  })
  const p = await browser.newPage({ viewport: { width: 1920, height: 1240 }, offline: true })
  if (replay) {
    const start = Date.UTC(2026, 0, 1)
    await p.clock.install({ time: new Date(start) })
    await p.clock.pauseAt(new Date(start + 1000))
  }
  await p.setContent(
    '<!doctype html><html lang=zh-CN><meta charset=utf-8><body style="margin:0"><div style="height:1080px;position:relative" id="projection"></div><canvas id="wall" style="display:block" width=1920 height=160></canvas></body></html>',
  )
  await p.addStyleTag({ content: code.find((x) => x.path.endsWith('.css')).text })
  await p.addScriptTag({ content: code.find((x) => x.path.endsWith('.js')).text })
  const event = (data) => p.evaluate((d) => window.eventOnWall(d), data)
  let seq = 0,
    busy = false,
    miss = 0
  mkdirSync(folder, { recursive: true })
  async function grab(t, levels, force = false) {
    if (busy && !force) {
      miss++
      return
    }
    if (force) while (busy) await wait(10)
    busy = true
    try {
      const ready = await p.evaluate((d) => window.take(...d), [t, levels, force])
      if (ready) {
        const jpg = await p.screenshot({ type: 'jpeg', quality: 95 })
        const name = String(++seq).padStart(6, '0') + '.jpg'
        writeFileSync(folder + '/' + name, jpg)
        appendFileSync(folder + '/clock.tsv', t.toFixed(5) + '\t' + name + '\n')
      }
    } finally {
      busy = false
    }
  }
  async function advance(ms) {
    if (!replay) throw Error('Only available in offline replay')
    if (ms > 0) await p.clock.fastForward(ms)
  }
  return {
    event,
    grab,
    advance,
    fieldStatus: () => p.evaluate(() => window.fieldStatus()),
    visibleNotes: () =>
      p.evaluate(() => ({
        mention: document.querySelector('.field-mention')?.innerText,
        resource: document.querySelector('.reading-drawer h3')?.innerText,
        photo: !!document.querySelector('.reading-drawer img')?.naturalWidth,
      })),
    close: () => browser.close(),
    stats: () => ({ seq, miss }),
  }
}
