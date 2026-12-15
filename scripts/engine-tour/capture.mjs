// Capture the guide itself, including the camera, HUD and every actual
// chapter change. Mux the exact narration assets on the media clock.
import { chromium } from 'playwright-core'
import { pathToFileURL, fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
const dir = fileURLToPath(new URL('../../', import.meta.url))
const out = path.join(dir, 'output/观众探索验证/视觉引擎导览')
const preview = path.join(dir, 'previews/视觉引擎导览')
const shots = fs.mkdtempSync(path.join(out, 'screen-'))
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--mute-audio'],
})
const voice = JSON.parse(fs.readFileSync(path.join(out, 'voice/voice.json')))
const start = voice.map((t, i) => voice.slice(0, i).reduce((n, v) => n + v.duration, 0))
const end = start.at(-1) + voice.at(-1).duration
const frames = [],
  seen = new Set()
try {
  const p = await browser.newPage({ viewport: { width: 1728, height: 1080 }, offline: true })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('pageerror', e.message)
  })
  p.on('request', (r) => {
    if (/^https?:/i.test(r.url())) errors.push('online')
  })
  await p.goto(pathToFileURL(path.join(preview, '织语视觉引擎.html')).href)
  await p.waitForSelector('.field-node[data-pair]')
  await p.waitForTimeout(450)
  await p.screenshot({ path: path.join(preview, '引擎架构.png') })
  await p.locator('.listen').click()
  await p.mouse.move(2, 1)
  await p.waitForFunction(() => document.querySelector('audio').currentTime > 0)
  const since = Date.now()
  while (Date.now() - since < 175000) {
    const entry = await p.evaluate(() => {
      const node = document.querySelector('.counter b'),
        a = document.querySelector('audio')
      return node
        ? {
            n: parseInt(node.textContent) - 1,
            t: a.currentTime,
            mode: document.querySelector('main').dataset.page,
          }
        : null
    })
    if (!entry) break
    const { n, t, mode } = entry,
      at = start[n] + t
    if (!seen.has(n)) {
      console.log(n, mode, t, voice[n].title)
      seen.add(n)
    }
    assert.equal(voice[n].mode, mode)
    if (frames.length === 0 || at - frames.at(-1).at > 0.129) {
      const img = String(frames.length).padStart(5, '0') + '.jpg'
      const file = path.join(shots, img)
      await p.screenshot({ path: file, quality: 94 })
      if (t > 1 && t < 1.8) fs.copyFileSync(file, path.join(out, '章节' + n + '.jpg'))
      frames.push({ n, at: frames.length ? at : 0, img })
    }
    await p.waitForTimeout(43)
  }
  assert.deepEqual(errors, [])
  assert.equal(seen.size, voice.length)
  assert(end - frames.at(-1).at < 0.45)
} finally {
  await browser.close()
}
fs.writeFileSync(path.join(out, '讲解画面.json'), JSON.stringify(frames))
fs.writeFileSync(
  path.join(shots, 'frames.txt'),
  frames
    .map((f, i) => "file '" + f.img + "'\nduration " + ((frames[i + 1]?.at ?? end) - f.at).toFixed(6))
    .join('\n') +
    "\nfile '" +
    frames.at(-1).img +
    "'\n",
)
const ff = (...args) =>
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args], { stdio: 'inherit' })
const inputs = voice.flatMap((v) => ['-i', path.resolve(dir, v.file)])
const meta =
  ';FFMETADATA1\ntitle=织语 · 视觉引擎导览\n' +
  voice
    .map(
      (c, i) =>
        '[CHAPTER]\nTIMEBASE=1/1000\nSTART=' +
        Math.round(start[i] * 1000) +
        '\nEND=' +
        Math.round((start[i + 1] ?? end) * 1000) +
        '\ntitle=' +
        c.title +
        '\n',
    )
    .join('')
fs.writeFileSync(path.join(out, '讲解章节.txt'), meta)
ff(
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  path.join(shots, 'frames.txt'),
  ...inputs,
  '-i',
  path.join(out, '讲解章节.txt'),
  '-filter_complex',
  voice.map((_, i) => '[' + (i + 1) + ':a:0]').join('') + 'concat=n=' + voice.length + ':v=0:a=1[speech]',
  '-map',
  '0:v',
  '-map',
  '[speech]',
  '-map_chapters',
  String(voice.length + 1),
  '-vf',
  'fps=12,format=yuv420p',
  '-c:v',
  'libx264',
  '-crf',
  '17',
  '-preset',
  'veryfast',
  '-c:a',
  'aac',
  '-b:a',
  '128k',
  '-t',
  String(end),
  '-movflags',
  '+faststart',
  path.join(preview, '织语讲视觉引擎.mp4'),
)
console.log('完成', end, frames.length)
