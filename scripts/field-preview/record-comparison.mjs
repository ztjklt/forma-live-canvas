// Render the local review at its source clock, including waiting time.
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { reviewChapters } from './review-chapters.mjs'
import { encodeRecording } from '../realtime-speech/encode.mjs'
const output = fileURLToPath(new URL('../../previews/并行核对/', import.meta.url))
const html = join(output, '无聊与灵感·并行核对.html')
const voice = fileURLToPath(new URL('../../previews/实时整理实录/纯画布投影.mp4', import.meta.url))
const { transcript, frames } = JSON.parse(
  readFileSync(html, 'utf8').match(/<script id="review" type="application\/json">([\s\S]*?)<\/script>/)[1],
)
const whole = process.argv.includes('--whole')
const start = whole ? 0 : 603000,
  end = whole ? 947850 : 682000,
  until = (end - start) / 1000
const times = new Set([start, end - 80])
for (let t = start; t < end; t += 1000) times.add(t)
for (const cue of transcript) for (const s of [cue.at, cue.end]) times.add(Math.round(s * 1000))
for (const f of frames) {
  for (let t = 0; t <= 1400; t += 50) times.add(Math.round(f.at * 1000) + t)
}
const folder = mkdtempSync(join(tmpdir(), 'zhiyu-comparison-'))
const dest = join(output, whole ? '无聊与灵感·全程核对.mp4' : '楼梯案例·原速对照.mp4')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, offline: true })
  let failure
  page.on('pageerror', (e) => {
    failure = e
  })
  const zero = Date.UTC(2026, 0, 1)
  await page.clock.install({ time: new Date(zero) })
  await page.clock.pauseAt(new Date(zero + 1000))
  await page.goto(pathToFileURL(html).href + '#movie')
  await page.waitForFunction(() => !!window.advanceReview, undefined, { polling: 50, timeout: 5000 })
  await page.evaluate(async (s) => {
    window.advanceReview(s)
    await document.fonts.ready
  }, start / 1000)
  await page.clock.fastForward(1600)
  const clock = []
  let last = start
  for (const t of [...times].filter((t) => t >= start && t < end).sort((a, b) => a - b)) {
    if (t !== start && t - last < 10) continue
    if (t > last) await page.clock.fastForward(t - last)
    await page.evaluate((s) => window.advanceReview(s), t / 1000)
    if (failure) throw failure
    const name = String(clock.length).padStart(6, '0') + '.jpg'
    await page.screenshot({ path: join(folder, name), type: 'jpeg', quality: 94 })
    clock.push(((t - start) / 1000).toFixed(3) + '\t' + name)
    if (clock.length % 300 === 0) console.log('source', t / 1000)
    last = t
  }
  writeFileSync(join(folder, 'clock.tsv'), clock.join('\n') + '\n')
} finally {
  await browser.close()
}
try {
  const audio = join(folder, 'source.m4a')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-nostdin',
    '-ss',
    String(start / 1000),
    '-i',
    voice,
    '-t',
    String(until),
    '-map',
    '0:a:0',
    '-vn',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    audio,
  ])
  writeFileSync(join(folder, 'markers.meta'), reviewChapters(start, end))
  encodeRecording({
    folder,
    voice: audio,
    dest,
    until,
    rateArg: 20,
    crf: 20,
    title: '织语 · 无聊与灵感 / 原速并行核对',
  })
} finally {
  rmSync(folder, { recursive: true, force: true })
}
