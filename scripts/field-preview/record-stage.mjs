// Offline, source-clock recording. This path cannot call a provider.
// Every frame uses the real HTML field, planner, settlement events and camera.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { fixtureDir } from '../../server/archive.js'
import { openSurface } from '../realtime-speech/screen.mjs'
import { encodeRecording } from '../realtime-speech/encode.mjs'
const { values } = parseArgs({
  options: { out: { type: 'string' }, staircase: { type: 'boolean' }, encode: { type: 'boolean' } },
})
if (!values.out) throw Error('缺少 --out，先生成 meeting.json 或 case.json')
const dir = resolve(values.out)
const stairs = values.staircase
const { frames, photos = {} } = JSON.parse(readFileSync(join(dir, stairs ? 'case.json' : 'meeting.json')))
const folder = join(dir, 'frames'),
  start = stairs ? 603 : 0,
  end = stairs ? 682 : 1152
const voice = join(dir, 'clip.m4a')
const source = stairs ? resolve('previews/实时整理实录/纯画布投影.mp4') : join(fixtureDir, 'b2.mp3')
const fft = (args) => execFileSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args])
if (!values.encode) {
  mkdirSync(folder, { recursive: false })
  fft([
    '-ss',
    String(start),
    '-i',
    source,
    '-map',
    '0:a:0',
    '-vn',
    '-t',
    String(end - start),
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    voice,
  ])
  const surface = await openSurface(folder, { replay: true })
  const events = new Map()
  const capture = new Set([0, Math.round((end - start) * 1000) - 100])
  const samples = []
  const t = (s) => Math.max(0, Math.round((s - start) * 1000))
  if (!stairs) {
    // An explicit presenter overview, the subsequent release and the
    // diagnostic rollback are marked as operator actions in the trace.
    for (const at of [288, 492, 908, 1095]) {
      const previous = frames.findLast((f) => f.at <= at)
      const next = frames.find((f) => f.at > at)
      if (!previous || next?.at - at < 6) continue
      frames.push({ ...previous, at, view: { fit: true }, reason: '讲者查看全图' })
      frames.push({ ...previous, at: at + 4.7, view: null, reason: '讲者恢复跟随' })
      frames.sort((a, b) => a.at - b.at)
    }
  }
  for (const f of frames) {
    if (f.at >= end) continue
    const at = t(f.at)
    events.set(at, f)
    for (let ms = 0; ms <= 2460; ms += 50) capture.add(at + ms)
    for (let ms = 2500; ms <= 5400; ms += 200) capture.add(at + ms)
  }
  for (let i = 0; i < (end - start) * 1000; i += 1000) capture.add(i)
  try {
    for (const [key, url] of Object.entries(photos)) await surface.event({ photo: { key, url } })
    let last = 0
    for (const ms of [...capture].sort((a, b) => a - b)) {
      if (ms >= (end - start) * 1000) break
      await surface.advance(ms - last)
      const f = events.get(ms)
      if (f) {
        const info = {
          replay: true,
          text: stairs ? '原声与历史模型回复 · 新版画布复算' : '多人圆桌 · 历史听写与本轮真实模型回复',
          status: '原速回放',
          action: f.reason,
        }
        await surface.event({ info, graph: f.graph, view: f.view })
      }
      await surface.grab(ms / 1000, [], true)
      if (ms % 1000 === 0 || f) {
        const { visible, latestPlan } = await surface.fieldStatus()
        samples.push({
          ms,
          reason: f?.reason,
          focus: visible?.focusId,
          revision: visible?.graphRevision,
          action: latestPlan?.action,
          plan: latestPlan?.reason,
        })
      }
      if (ms % 120000 === 0) console.log(ms / 1000 + 's')
      last = ms
    }
    writeFileSync(join(dir, 'samples.json'), JSON.stringify(samples))
  } finally {
    await surface.close()
  }
}
const chapters = stairs
  ? [
      [0, '回到挑战周'],
      [27, '案例暂存'],
      [45, '结论出现'],
      [76, '旧版改正时刻'],
    ]
  : [
      [0, '主持人引入'],
      [250, '检查关系依据'],
      [287, '全图与回访'],
      [450, '模拟断网，继续摘录'],
      [490, '恢复同步'],
      [587, '不同背景的编辑'],
      [877, '用语与理解'],
      [1088, '回看全场'],
      [1141, '切回原版与恢复'],
    ]
writeFileSync(
  join(folder, 'markers.meta'),
  ';FFMETADATA1\n' +
    chapters
      .map(
        ([a, name], i) =>
          '[CHAPTER]\nTIMEBASE=1/1000\nSTART=' +
          a * 1000 +
          '\nEND=' +
          (chapters[i + 1]?.[0] || end - start) * 1000 +
          '\ntitle=' +
          name +
          '\n',
      )
      .join(''),
)
encodeRecording({
  folder,
  voice,
  dest: join(dir, 'review.mp4'),
  cleanDest: join(dir, 'audience.mp4'),
  until: end - start,
  rateArg: 20,
  crf: 17,
  title: stairs ? '楼梯案例 · 原速重放' : '科学传播圆桌 · 原速重放',
})
console.log('encoded')
