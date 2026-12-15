// Side-by-side evidence reel. Each screen is the original 16:9 crop at
// original speed. The thin data strips are calculated from timestamped logs;
// they are never projected back into either canvas or model.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const [previous, now, captures, oldFilm, mp3, destination] = process.argv.slice(2)
const atlas = process.argv.includes('--atlas')
const bothLive = process.argv.includes('--both-live')
const timing = atlas ? 'overview-film' : 'film'
const read = (dir, name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
const lines = (name) =>
  readFileSync(join(now, name + '.ndjson'), 'utf8')
    .split('\n')
    .slice(0, -1)
    .filter(Boolean)
    .map(JSON.parse)
const input = read(now, 'input')
assert.equal(input.hash, createHash('sha256').update(readFileSync(mp3)).digest('hex'))
assert.equal(input.hash, read(previous, 'input').hash)
assert(read(previous, 'input').finished)
const ff = (...args) =>
  execFileSync('ffmpeg', ['-y', '-nostdin', '-v', 'error', ...args], { stdio: 'inherit' })
const root = resolve(captures, 'pair')
mkdirSync(root, { recursive: true })
const ms = (n) => String(n).padStart(9, '0')
const long0 = read(previous, 'projection')
const sections = new Map(
  read(previous, 'timeline')
    .filter((f) => f.graph)
    .map(({ graph: g }) => [g.revision, g.branches.reduce((n, b) => n + b.groups.length, 0)]),
)
const summarize = (items, old) =>
  items.map((r) => ({
    at: r.audioMs,
    n: r.branches,
    count: old ? sections.get(r.revision) || 0 : r.sections,
    main: r.cores,
    active: r.active || '',
    link: r.bridge?.label || '',
  }))
const old = summarize(long0, true)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
const page = await browser.newPage({ offline: true })
const empty = { n: 0, count: 0, main: [], active: '', link: '' }
const parts = []
async function segment(start, stop, film) {
  const dest = 'paired' + ms(start) + '.mp4'
  if (existsSync(join(root, dest))) return dest
  const next = summarize(lines('projection'), false)
  const times = [
    ...new Set([
      start,
      ...old
        .concat(next)
        .map((r) => r.at)
        .filter((t) => start < t && t < stop),
    ]),
  ].sort((a, b) => a - b)
  const scenes = []
  for (const t of times) {
    const data = [old, next].map((list) => list.findLast((r) => r.at <= t) || empty)
    const token = JSON.stringify(data, (k, v) => (k === 'at' ? null : v))
    if (scenes.at(-1)?.token === token) continue
    const png = await page.evaluate(
      ({ pair, atlas, bothLive }) => {
        const c = document.createElement('canvas')
        c.width = 2560
        c.height = 304
        const ctx = c.getContext('2d')
        const ink = (s, x, y, px, col, weight = 500, width = 1030) => {
          ctx.fillStyle = col
          ctx.textBaseline = 'middle'
          ctx.font = weight + ' ' + px + 'px "PingFang SC",system-ui,sans-serif'
          ctx.fillText(s, x, y, width)
        }
        pair.forEach((p, i) => {
          const x = i * 1280
          const bg = i ? '#113e35' : '#25363d',
            accent = i ? '#afe2be' : '#bed0da'
          ctx.fillStyle = bg
          ctx.fillRect(x, 0, 1280, 304)
          ink(i ? '新版' : '上一版', x + 48, 63, 43, '#fffdf5', 650)
          ink(
            bothLive
              ? (atlas ? '全图现场 · ' : '大屏现场 · ') + (i ? '关系理解与构图' : '关系画布')
              : atlas
                ? i
                  ? '全图 · 现场实录'
                  : '全图 · 快照回放'
                : i
                  ? '原声重听 · 关系与取景'
                  : '上次原声 · 动态归组',
            x + 222,
            66,
            29,
            accent,
            500,
            372,
          )
          const stats = [
            [p.count, '小节'],
            [p.n, '分区'],
            [p.main.length, '核心'],
          ]
          for (let j = 0; j < stats.length; j++) {
            const at = x + 674 + j * 192
            ink(String(stats[j][0]), at, 64, 49, '#fffdf5', 650, 83)
            ink(stats[j][1], at + 83, 69, 27, accent, 500)
          }
          ctx.fillStyle = i ? '#4f8675' : '#63747c'
          ctx.fillRect(x, 126, 1280, 2)
          ink('当前', x + 48, 181, 26, accent, 600)
          ink(p.active || '等待进入画布', x + 156, 180, 33, '#fffdf5', 530, 1030)
          ink('核心', x + 48, 249, 26, accent, 600)
          if (!p.main.length) ink('尚未形成', x + 156, 248, 30, '#cfdbd3', 400)
          else {
            const total = p.main.join('').length
            const size = Math.min(30, Math.max(24, (1044 - p.main.length * 31) / total))
            const trim = p.main.length > 4 || total > 34
            const names = p.main.map((s) => (trim && s.length > 7 ? s.slice(0, 7) + '…' : s))
            ink(names.join('    ·    '), x + 156, 248, size, '#fff7de', 550, 1070)
          }
        })
        return c.toDataURL().split(',')[1]
      },
      { pair: data, atlas, bothLive },
    )
    const path = 'band' + ms(t) + '.png'
    writeFileSync(join(root, path), Buffer.from(png, 'base64'))
    scenes.push({ t, path, token })
  }
  const source = join(root, 'band' + ms(start) + '.txt')
  const img = (r) => "file '" + r.path + "'\noption framerate 1000\n"
  writeFileSync(
    source,
    'ffconcat version 1.0\n' +
      scenes
        .map((r, i) => img(r) + 'duration ' + (((scenes[i + 1]?.t ?? stop) - r.t) / 1000).toFixed(3) + '\n')
        .join('') +
      img(scenes.at(-1)),
  )
  const temp = join(root, 'temp.mp4')
  const n = Math.ceil(((stop - start) * 12) / 1000)
  ff(
    '-ss',
    String(start / 1000),
    '-threads',
    '2',
    '-i',
    oldFilm,
    '-threads',
    '2',
    '-i',
    film,
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    source,
    '-filter_complex_threads',
    '3',
    '-filter_complex',
    '[0:v]setpts=PTS-STARTPTS,fps=12,scale=1280:720:flags=lanczos,tpad=stop_mode=clone:stop_duration=8[left];' +
      '[1:v]setpts=PTS-STARTPTS,fps=12,scale=1280:720:flags=lanczos[right];' +
      '[left][right]hstack=shortest=1,drawbox=x=1278:y=0:w=4:h=720:c=0xabc0b5:t=fill[body];' +
      '[2:v]fps=fps=12:round=up,scale=out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p,split[a][b];' +
      '[a]crop=2560:128:0:0[top];[b]crop=2560:176:0:128[tail];[top][body][tail]vstack=inputs=3:shortest=1,setsar=1[finish]',
    '-map',
    '[finish]',
    '-an',
    '-vcodec',
    'libx264',
    '-preset',
    'veryfast',
    '-threads',
    '4',
    '-crf',
    '17',
    '-g',
    '24',
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-frames:v',
    String(n),
    temp,
  )
  const count = Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v',
      '-show_entries',
      'stream=nb_frames',
      '-of',
      'csv=p=0',
      temp,
    ]),
  )
  assert.equal(count, n, '核验对照影片的帧数')
  renameSync(temp, join(root, dest))
  console.log('已同步', start / 1000, stop / 1000, n, '帧')
  return dest
}
try {
  const deadline = Date.now() + 1000 * (input.duration + 200)
  let start = 0
  while (Date.now() < deadline) {
    const path = join(captures, (atlas ? 'overview' : 'canvas') + ms(start) + '.mp4')
    if (!existsSync(path)) {
      await wait(1800)
      continue
    }
    const stop = existsSync(join(now, timing + '.json'))
      ? Math.min(start + 60000, Math.round(read(now, timing).duration * 1000))
      : start + 60000
    if (start + 60000 > input.duration * 1000 && !existsSync(join(now, timing + '.json'))) {
      await wait(1200)
      continue
    }
    parts.push(await segment(start, stop, path))
    start = stop
    if (existsSync(join(now, timing + '.json')) && start >= Math.round(read(now, timing).duration * 1000))
      break
  }
  assert.equal(start, Math.round(read(now, timing).duration * 1000))
  const run = read(now, 'report')
  assert(run.actual && read(now, 'input').finished && !run.errors.length)
  const list = join(root, 'chapters.txt')
  writeFileSync(list, parts.map((name) => "file '" + name + "'").join('\n'))
  ff(
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-i',
    mp3,
    '-map',
    '0:v',
    '-map',
    '1:a',
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '144k',
    '-af',
    'apad',
    '-t',
    String(start / 1000),
    '-movflags',
    '+faststart',
    '-metadata',
    'title=织语 · 同一场演讲的两版画布',
    destination,
  )
  console.log('完成', destination, start / 1000)
} finally {
  await browser.close()
}
