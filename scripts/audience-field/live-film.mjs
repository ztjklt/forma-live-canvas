// Encode immutable 60-second spans while the room is running. A frame is
// displayed until its successor's observed timestamp. No artificial camera
// moves, transcript edits or timing based on the eventual outline.
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const [dir, capture, original, out] = process.argv.slice(2)
if (!out) throw Error('需要 实跑目录 帧目录 公开音频 影片目录')
const root = resolve(capture)
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
const input = read('input')
if (createHash('sha256').update(readFileSync(original)).digest('hex') !== input.hash)
  throw Error('原声指纹不匹配')
const ff = (...argv) =>
  execFileSync('ffmpeg', ['-nostdin', '-hide_banner', '-v', 'error', '-y', ...argv], { stdio: 'inherit' })
const hz = 12,
  span = 60000
const atlas = process.argv.includes('--atlas')
const edits = atlas
  ? [['overview', '全图现场实录', 'crop=1920:1080:0:0']]
  : [
      ['stage', '画布与听写实录', 'null'],
      ['canvas', '纯大屏实录', 'crop=1920:1080:0:0'],
    ]
const clock = () =>
  readFileSync(join(root, 'clock.tsv'), 'utf8')
    .split('\n')
    .slice(0, -1)
    .map((line) => {
      const [time, name] = line.split('\t')
      if (!/^\d+\.jpg$/u.test(name) || !Number.isFinite(Number(time))) throw Error('无效的帧记录')
      return { at: Math.round(Number(time) * 1000), name }
    })
function render(begin, end, frames) {
  const name = String(begin).padStart(9, '0')
  const names = edits.map(([id]) => join(root, id + name + '.mp4'))
  if (names.every((file) => existsSync(file))) return name
  const first = frames.findLast((f) => f.at <= begin)
  const chosen = [{ ...first, at: begin }, ...frames.filter((f) => f.at > begin && f.at < end)]
  const path = join(root, 'part-' + name + '.ffconcat')
  const line = (f) => "file '" + f.name + "'\noption framerate 1000\n"
  let concat = 'ffconcat version 1.0\n'
  for (const [i, f] of chosen.entries()) {
    const gap = (chosen[i + 1]?.at ?? end) - f.at
    if (gap <= 0 || !f.name) throw Error('帧时钟无序')
    concat += line(f) + 'duration ' + (gap / 1000).toFixed(3) + '\n'
  }
  concat += line(chosen.at(-1))
  writeFileSync(path, concat)
  const args = ['-f', 'concat', '-safe', '0', '-i', path]
  for (const [i, [, , crop]] of edits.entries()) {
    const filter =
      'fps=' +
      hz +
      ':round=up,' +
      crop +
      ',scale=out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p'
    args.push(
      '-map',
      '0:v',
      '-an',
      '-vf',
      filter,
      '-threads',
      '3',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-c:v',
      'libx264',
      '-g',
      '24',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-frames:v',
      String(Math.ceil(((end - begin) * hz) / 1000)),
      names[i] + '.work.mp4',
    )
  }
  ff(...args)
  names.forEach((name) => renameSync(name + '.work.mp4', name))
  console.log('原速编码', begin / 1000, '至', end / 1000, chosen.length, '帧')
  return name
}
const until = Date.now() + (input.duration + 200) * 1000
const parts = []
let start = 0
let total, frames
while (Date.now() < until) {
  frames = clock()
  const done = existsSync(join(dir, 'report.json'))
  const latest = frames.at(-1).at
  if (latest >= start + span) {
    parts.push(render(start, start + span, frames))
    start += span
    continue
  }
  if (done) {
    const output = read('report')
    if (
      !read('input').finished ||
      !output.actual ||
      output.errors.length ||
      latest < input.duration * 1000 - 320
    )
      throw Error('源录制不完整')
    total = latest + 100
    parts.push(render(start, total, frames))
    break
  }
  await sleep(1800)
}
if (!total) throw Error('等待原速录制完成超时')
mkdirSync(out, { recursive: true })
const report = read('report')
const chapters = [{ at: 0, title: '原声开始' }]
for (const mark of report.markers) {
  if (mark.at >= total || mark.at - chapters.at(-1).at < 1800) continue
  if (mark.type === '关系' && chapters.some((c) => c.title === mark.label)) continue
  const name = mark.type === '关系' ? mark.label : mark.type + ' · ' + mark.label
  chapters.push({ at: mark.at, title: name.replace(/[=;#\\\r\n]/gu, ' ') })
}
const metadata = join(root, 'film.meta')
writeFileSync(
  metadata,
  ';FFMETADATA1\n' +
    chapters
      .map(
        (c, i) =>
          '[CHAPTER]\nTIMEBASE=1/1000\nSTART=' +
          c.at +
          '\nEND=' +
          (chapters[i + 1]?.at ?? total) +
          '\ntitle=' +
          c.title +
          '\n',
      )
      .join(''),
)
for (const [id, title] of edits) {
  const list = join(root, id + '.txt')
  writeFileSync(list, parts.map((p) => "file '" + id + p + ".mp4'\n").join(''))
  const file = join(out, title + '.mp4')
  // Keep the chapter list in film.json for the local viewer. FFmpeg 9 can
  // overflow QuickTime chapter durations when the input time base is 1 ms.
  ff(
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-i',
    original,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-map_chapters',
    '-1',
    '-map_metadata',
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
    (total / 1000).toFixed(3),
    '-movflags',
    '+faststart',
    '-metadata',
    'title=织语 · ' + title,
    file,
  )
}
const gaps = frames.slice(1).map((f, i) => f.at - frames[i].at)
writeFileSync(
  join(dir, atlas ? 'overview-film.json' : 'film.json'),
  JSON.stringify(
    {
      fps: hz,
      duration: total / 1000,
      audioSeconds: input.duration,
      frames: frames.length,
      maxHoldMs: Math.max(...gaps),
      frameClockHash: createHash('sha256')
        .update(readFileSync(join(root, 'clock.tsv')))
        .digest('hex'),
      chapters,
    },
    null,
    2,
  ),
)
console.log('编码完成', total / 1000, frames.length, '次真实采样', chapters.length, '章')
