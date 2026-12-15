// Capture a one-speed, offline replay. Only the first card expansion,
// the return to live and the final overview are scripted viewer gestures.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { openSurface } from '../realtime-speech/screen.mjs'
import { encodeRecording } from '../realtime-speech/encode.mjs'
const [dir, audio, folder, out, mode] = process.argv.slice(2)
const read = (base) => JSON.parse(readFileSync(join(dir, base + '.json'), 'utf8'))
const { duration, hash } = read('input')
if (createHash('sha256').update(readFileSync(audio)).digest('hex') !== hash) throw Error('音频与听写不匹配')
const frames = read('timeline')
const end = Math.floor(duration * 1000)
const card = frames.find((f) => Object.keys(f.graph?.resources || {}).length)
const start = card?.at + 2200,
  finish = start + 8600
const point = Object.keys(card?.graph?.resources || {})[0]
const clock = new Set([0, end - 160])
const chapter = [[0, '原声与听写']]
const glide = (t) => {
  for (let i = 0; i <= 2300; i += 100) clock.add(t + i)
}
for (const f of frames) {
  if (f.graph) {
    glide(f.at)
    const revisit = f.graph.branches.find((b) => (b.collection || b.revisit) && b.id === f.graph.activeId)
    if (revisit && !chapter.some(([t, name]) => name === '回到 ' + revisit.label && f.at - t < 5000))
      chapter.push([f.at, '回到 ' + revisit.label])
    if (f.graph.shortLabel) chapter.push([f.at, '再次提到 ' + f.graph.shortLabel])
  } else clock.add(f.at)
}
if (card) {
  glide(start)
  glide(finish)
  chapter.push([card.at, card.graph.resources[point][0].name + ' · 资料可查'])
  chapter.push([start, '模拟点开资料'])
}
glide(end - 8400)
chapter.push([end - 8400, '手动回看全图'])
chapter.sort((a, b) => a[0] - b[0])
for (let i = 0; i < end; i += 1000) clock.add(i)
if (mode !== 'encode') {
  mkdirSync(folder)
  const surface = await openSurface(folder, { replay: true })
  let cursor = 0,
    prev = 0,
    grabbed = -200,
    last,
    info = {
      replay: true,
      locator: true,
      status: '接收原声',
      text: '等待第一段声音',
      action: '先听后整理，临时听写不进入公开图',
    }
  const samples = []
  try {
    let phase = ''
    for (const t of [...clock].sort((a, b) => a - b)) {
      if (t >= end) break
      const next = t >= end - 8400 ? 'overview' : t >= start && t < finish ? 'detail' : 'live'
      let draw = phase !== next
      phase = next
      await surface.advance(t - prev)
      let refresh = false
      while (cursor < frames.length && frames[cursor].at <= t) {
        const f = frames[cursor++]
        if (f.graph) {
          last = f.graph
          draw = true
        }
        info = f.info
        refresh = true
      }
      if (draw || refresh || t === 0) {
        const view = phase === 'overview' ? { fit: true } : phase === 'detail' ? { focusId: point } : null
        const action =
          phase === 'overview'
            ? '手动拉远 · 同一张画布的全图'
            : phase === 'detail'
              ? '模拟点开资料 · 学校简介与已核验图片，未改变发言关系'
              : info.action
        await surface.event({ info: { ...info, action }, ...(draw && last ? { graph: last, view } : {}) })
      }
      prev = t
      if (t - grabbed < 65 && !draw) continue
      await surface.grab(t / 1000, [], true)
      grabbed = t
      if (
        draw ||
        t % 1000 === 0 ||
        phase === 'detail' ||
        last?.branches.some((b) => (b.collection || b.revisit) && b.id === last.activeId) ||
        (card && t >= card.at && t < start)
      ) {
        const status = await surface.fieldStatus(),
          notes = await surface.visibleNotes()
        samples.push({
          t,
          phase,
          ...notes,
          ...status.latestPlan,
          requested: last?.activeId,
          settledFocus: status.visible?.focusId,
          visible: status.visible?.visibleIds,
        })
      }
      if (t % 30000 === 0) console.log(t / 1000, surface.stats())
    }
  } finally {
    await surface.close()
  }
  writeFileSync(join(dir, 'screen.json'), JSON.stringify(samples))
  console.log(
    '画面提示',
    [...new Set(samples.map((s) => s.mention).filter(Boolean))],
    '含图卡片',
    samples.some((s) => s.resource && s.photo),
  )
}
const voice = join(folder, 'original.m4a')
execFileSync('ffmpeg', [
  '-nostdin',
  '-v',
  'error',
  '-y',
  '-i',
  audio,
  '-vn',
  '-c:a',
  'aac',
  '-b:a',
  '112k',
  voice,
])
writeFileSync(
  join(folder, 'markers.meta'),
  ';FFMETADATA1\n' +
    chapter
      .map(
        ([ms, title], i) =>
          '[CHAPTER]\nTIMEBASE=1/1000\nSTART=' +
          ms +
          '\nEND=' +
          (chapter[i + 1]?.[0] ?? end) +
          '\ntitle=' +
          title +
          '\n',
      )
      .join(''),
)
encodeRecording({
  folder,
  voice,
  dest: out,
  cleanDest: process.env.CLEAN_RECORDING,
  until: duration,
  rateArg: 12,
  crf: 20,
  title: '织语 · 观众探索 · 真实演讲原速回放',
})
