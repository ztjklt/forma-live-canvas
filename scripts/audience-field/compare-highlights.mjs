// Real-time excerpts cut from the finished comparison. The editorial
// caption occupies an extra strip below the two untouched screen captures.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const [base, notes, scratch, output] = process.argv.slice(2)
const markers = JSON.parse(readFileSync(notes, 'utf8'))
const dir = resolve(scratch)
mkdirSync(dir, { recursive: true })
assert.equal(
  markers.reduce((n, r) => n + r.length, 0),
  90,
)
const stamp = (t) => [Math.floor(t / 60), Math.floor(t % 60)].map((v) => String(v).padStart(2, '0')).join(':')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--mute-audio'],
})
try {
  const p = await browser.newPage({ offline: true })
  for (const [i, r] of markers.entries()) {
    assert(Number.isInteger(r.start) && Number.isInteger(r.length) && r.start >= 0 && r.length > 0)
    assert(!i || r.start >= markers[i - 1].start + markers[i - 1].length)
    const section = String(i + 1).padStart(2, '0') + '  /  ' + String(markers.length).padStart(2, '0')
    const png = await p.evaluate(
      ({ section, range, headline, detail }) => {
        const c = document.createElement('canvas')
        c.width = 2560
        c.height = 140
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#fbf7eb'
        ctx.fillRect(0, 0, c.width, c.height)
        const text = (s, x, size, color, bold, width) => {
          ctx.fillStyle = color
          ctx.font = (bold ? 650 : 500) + ' ' + size + 'px "PingFang SC", sans-serif'
          ctx.fillText(s, x, 85, width)
        }
        text(section, 52, 38, '#9e6240', true, 170)
        text(range, 258, 39, '#586c64', false, 335)
        ctx.fillStyle = '#d1cfc0'
        ctx.fillRect(650, 32, 2, 74)
        text(headline, 708, 51, '#144539', true, 560)
        text(detail, 1340, 41, '#24453b', false, 1150)
        return c.toDataURL().split(',')[1]
      },
      {
        section,
        range: stamp(r.start) + ' — ' + stamp(r.start + r.length),
        headline: r.title,
        detail: r.text,
      },
    )
    writeFileSync(join(dir, i + '.png'), Buffer.from(png, 'base64'))
  }
} finally {
  await browser.close()
}
const ff = (...args) =>
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { stdio: 'inherit' })
const files = []
for (const [i, r] of markers.entries()) {
  const source = join(resolve(base), r.close ? '并排对照.mp4' : '全图并排对照.mp4')
  const out = join(dir, i + '.mp4')
  ff(
    '-ss',
    String(r.start),
    '-threads',
    '3',
    '-i',
    source,
    '-i',
    join(dir, i + '.png'),
    '-t',
    String(r.length),
    '-filter_complex',
    '[0:v]pad=2560:1164:0:0:color=white[main];[main][1:v]overlay=0:1024:format=auto,format=yuv420p[v];[0:a]afade=t=in:d=0.035,afade=t=out:st=' +
      (r.length - 0.055) +
      ':d=0.055[a]',
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-threads',
    '4',
    '-crf',
    '15',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    out,
  )
  files.push("file '" + i + ".mp4'\nduration " + r.length)
}
writeFileSync(join(dir, 'reel.txt'), files.join('\n') + '\n')
ff(
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  join(dir, 'reel.txt'),
  '-map',
  '0:v',
  '-map',
  '0:a',
  '-c:v',
  'copy',
  '-af',
  'aresample=async=1:first_pts=0',
  '-c:a',
  'aac',
  '-b:a',
  '160k',
  '-t',
  '90',
  '-movflags',
  '+faststart',
  resolve(output),
)
const length = +execFileSync('ffprobe', [
  '-v',
  'error',
  '-show_entries',
  'format=duration',
  '-of',
  'csv=p=0',
  resolve(output),
])
assert(Math.abs(length - 90) < 0.15)
console.log(length, output)
