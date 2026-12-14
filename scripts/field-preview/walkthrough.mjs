// A browser capture, including a visible pointer for the headless recorder.
// Playwright records video only. Align each original audio excerpt to its
// actual playback start in the browser.
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs'
import { encodeRecording } from '../realtime-speech/encode.mjs'
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { strict as assert } from 'node:assert'
const root = fileURLToPath(new URL('../../', import.meta.url))
const out = join(root, 'previews/多核心画布')
const tmp = resolve(process.argv[2])
const viewport = { width: 1600, height: 1000 }
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--mute-audio', '--disable-gpu'],
})
let clips,
  start,
  stop,
  loop,
  index = 0
const frames = join(tmp, String(Date.now()))
mkdirSync(frames, { recursive: true })
try {
  const ctx = await browser.newContext({ viewport, offline: true })
  start = Date.now()
  const p = await ctx.newPage()

  p.setDefaultTimeout(18000)
  p.on('pageerror', (e) => console.log(e.message.slice(0, 120)))
  await p.goto(pathToFileURL(join(out, '无聊与灵感·画布.html')).href)
  await p.waitForSelector('.field-node')
  await p.evaluate(async () => {
    await Promise.all([...document.images].map((e) => e.decode().catch(() => {})))
    await document.fonts.ready
    window.refs = [...document.querySelectorAll('.field-node')]
    window.plays = []
    const a = document.getElementById('talk')
    a.addEventListener('playing', () => plays.push({ t: Date.now(), at: a.currentTime }))
    a.addEventListener('pause', () => {
      if (plays.length) plays.at(-1).duration = a.currentTime - plays.at(-1).at
    })
    const cursor = document.createElement('div')
    Object.assign(cursor.style, {
      position: 'fixed',
      top: '-12px',
      left: '-12px',
      width: '24px',
      height: '24px',
      borderRadius: '50%',
      background: '#f2a55388',
      boxShadow: '0 0 0 2px white,0 0 0 4px #ab4b29,0 4px 10px #422f2170',
      pointerEvents: 'none',
      zIndex: 100,
      display: 'none',
    })
    document.body.append(cursor)
    window.addEventListener(
      'pointermove',
      (e) => {
        cursor.style.display = 'block'
        cursor.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'
      },
      true,
    )
    window.addEventListener(
      'pointerdown',
      () => {
        cursor.style.background = '#c34b23'
      },
      true,
    )
    window.addEventListener(
      'pointerup',
      () => {
        cursor.style.background = '#f2a55388'
      },
      true,
    )
  })
  const wait = (t) => p.waitForTimeout(t)
  const el = (id) => p.locator('.field-node[data-id="' + id + '"]')
  const btn = (txt) => p.locator('.actions button').filter({ hasText: txt })
  async function click(loc) {
    const { x, y, width, height } = await loc.boundingBox()
    await p.mouse.move(x + width / 2, y + height / 2, { steps: 22 })
    await wait(240)
    await p.mouse.down()
    await wait(150)
    await p.mouse.up()
  }
  async function intact() {
    assert.equal(
      await p.evaluate(
        () =>
          refs.length === 16 &&
          refs.every(
            (n) => n.isConnected && document.querySelector('[data-id="' + n.dataset.id + '"]') === n,
          ),
      ),
      true,
    )
  }
  await p.screenshot({ path: join(out, '全图.png') })
  // Sample the full viewport, including the control row. The built-in
  // screencast crops the bottom when the virtual display is shorter.
  start = Date.now()
  loop = (async () => {
    while (!stop) {
      const when = Date.now()
      const frame = await p.screenshot({ type: 'jpeg', quality: 95 })
      const name = String(++index).padStart(6, '0') + '.jpg'
      writeFileSync(join(frames, name), frame)
      appendFileSync(
        join(frames, 'clock.tsv'),
        (index === 1 ? 0 : (when - start) / 1000).toFixed(4) + '\t' + name + '\n',
      )
      await wait(6)
    }
  })()
  await wait(2100)
  const a = await el('week').boundingBox(),
    b = await el('window').boundingBox(),
    c = await el('minutes').boundingBox()
  await click(btn('框选'))
  await p.waitForSelector('.field-instruction')
  await wait(500)
  await p.mouse.move(a.x - 44, c.y - 23, { steps: 30 })
  await wait(220)
  await p.mouse.down()
  for (let i = 1; i <= 44; i++) {
    const t = i / 44
    await p.mouse.move(
      a.x - 44 + (b.x + b.width + 45 - (a.x - 44)) * t,
      c.y - 23 + (b.y + b.height + 22 - (c.y - 23)) * t,
    )
    await wait(17)
  }
  await wait(550)
  await p.mouse.up()
  await wait(1750)
  assert.equal(await p.locator('.range-hint').innerText(), '框选区域')
  await intact()
  await p.screenshot({ path: join(out, '跨核心切片.png') })
  await wait(1100)
  await click(el('minutes').locator('.field-piece'))
  await wait(1600)
  await click(p.locator('.listen'))
  await p.waitForFunction(() => !document.getElementById('talk').paused)
  await wait(8000)
  await p.mouse.move(965, 620, { steps: 15 })
  await p.mouse.down()
  await p.mouse.move(825, 465, { steps: 46 })
  await p.mouse.up()
  await p.waitForFunction(() => document.getElementById('talk').paused)
  await wait(600)
  await click(btn('全图'))
  await wait(2000)
  await intact()
  await click(el('coffee').locator('.field-play'))
  await p.waitForFunction(() => !document.getElementById('talk').paused)
  await p.waitForFunction(() => document.getElementById('talk').paused)
  await wait(500)
  await click(p.locator('[aria-label="返回上一个取景"]'))
  await wait(2400)
  await intact()
  clips = await p.evaluate(() => plays)
  stop = Date.now()
  await loop
  await ctx.close()
} finally {
  stop ||= Date.now()
  await loop?.catch(() => {})
  await browser.close()
}
const total = (stop - start) / 1000
console.log({ total, clips, index, frames })
assert.equal(clips.length, 2)
const soundtrack = join(root, 'previews/实时整理实录/纯画布投影.mp4')
const pcm = Buffer.alloc(Math.round(total * 48000) * 2)
for (const { t, at, duration } of clips) {
  const phrase = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-ss',
      String(at),
      '-i',
      soundtrack,
      '-t',
      String(duration),
      '-map',
      '0:a:0',
      '-ac',
      '1',
      '-ar',
      '48000',
      '-f',
      's16le',
      'pipe:1',
    ],
    { maxBuffer: 8e6 },
  )
  assert.ok(phrase.length > duration * 94000)
  phrase.copy(pcm, (t - start) * 96)
}
const voice = join(frames, 'phrases.m4a')
execFileSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-f',
    's16le',
    '-ar',
    '48000',
    '-ac',
    '1',
    '-i',
    'pipe:0',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    voice,
  ],
  { input: pcm },
)
encodeRecording({
  folder: frames,
  voice,
  dest: join(out, '画布局部取景实录.mp4'),
  until: total,
  rateArg: 25,
  title: '无聊与灵感 · 画布局部取景',
})
