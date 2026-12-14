// Offline, real-time-length re-render. Each archived reply becomes available
// only at its original arrival time. Never apply future summaries to old shots.
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { replay } from './replay.mjs'
import { openSurface } from '../realtime-speech/screen.mjs'
import { encodeRecording } from '../realtime-speech/encode.mjs'
import { transcript } from './evidence.mjs'
const root = fileURLToPath(new URL('../../', import.meta.url))
const dir = process.argv[2],
  folder = resolve(process.argv[3])
if (!dir || existsSync(join(folder, 'clock.tsv'))) throw Error('需要原始记录和空帧目录')
const { timeline, photos, stats } = replay(dir)
const voice = join(root, 'previews/实时整理实录/纯画布投影.mp4')
const dest = join(root, 'previews/多核心画布/逐句整理·原速复盘.mp4')
const duration = 947.85
console.log(stats)
if (stats.problems.length) throw Error('检查画布布局')
const surface = await openSurface(folder, { replay: true })
const ms = (t) => Math.round(1000 * t)
const queue = new Set([0, ms(duration) - 100])
for (const cue of transcript) queue.add(ms(cue.at))
for (const { at } of timeline) {
  for (let i = 0; i <= 1440; i += 50) queue.add(ms(at) + i)
}
for (let i = 0; i < duration; i++) queue.add(i * 1000)
const byTime = new Map(timeline.map((frame) => [ms(frame.at), frame.graph]))
let last = 0,
  count = 0,
  action = '',
  mounted = 0
try {
  for (const [key, url] of Object.entries(photos)) await surface.event({ photo: { key, url } })
  for (const time of [...queue].sort((a, b) => a - b)) {
    if (time >= ms(duration)) break
    if (!byTime.has(time) && time > 0 && time - last < 12) continue
    await surface.advance(time - last)
    const graph = byTime.get(time)
    if (graph) {
      const points = graph.branches.flatMap((b) => b.groups[0].items)
      const current = graph.branches.find((b) => b.groups[0].items.some((n) => n.id === graph.activeId))
      mounted = points.filter((n) => n.image).length
      action = graph.branches.length
        ? graph.branches.length +
          ' 个主题  ·  ' +
          points.length +
          ' 个要点  ·  ' +
          graph.links.length +
          ' 条跨点联系' +
          (current ? '     /     ' + current.label : '')
        : '等待第一条整理结果'
      if (++count % 10 === 0) console.log(time / 1000, action)
    }
    const cue = transcript.findLast((c) => ms(c.at) <= time)
    const complete = time >= ms(timeline.at(-1).at)
    const text = complete
      ? '最后一段已入图，全场要点已保留'
      : time > 940300
        ? '演讲结束，等待最后一段整理完成'
        : cue?.text || '无聊与灵感  ·  Manoush Zomorodi'
    const info = {
      replay: true,
      text,
      status: complete ? '整理完成' : time > 940300 ? '正在整理' : '原声字幕',
      action,
      art: mounted ? '已配图 ' + mounted + ' 张  ·  原实录 GPT' : '',
    }
    await surface.event({ graph, info })
    await surface.grab(time / 1000, [], true)
    last = time
  }
} finally {
  await surface.close()
}
if (!process.argv.includes('--frames-only'))
  encodeRecording({ folder, voice, dest, until: duration, rateArg: 20, title: '无聊与灵感 · 原速离线复盘' })
