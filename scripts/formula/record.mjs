// Screen-capture a replay on the ASR response clock. Frames leave the actual
// InfiniteStage instance alive, so reading time and camera locks still apply.
import { parseArgs } from 'node:util'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { openSurface } from '../realtime-speech/screen.mjs'
import { encodeRecording } from '../realtime-speech/encode.mjs'
const {
  values: { dir, out, quick, encode, clean },
} = parseArgs({
  options: {
    dir: { type: 'string' },
    out: { type: 'string' },
    quick: { type: 'boolean' },
    encode: { type: 'boolean' },
    clean: { type: 'boolean' },
  },
})
const read = (file) => JSON.parse(readFileSync(join(dir, file + '.json')))
const frames = read('timeline'),
  log = read('projection')
const { duration } = read('input')
const folder = resolve(out, 'frames')
const changes = log.filter((e) => e.kind === 'final' && e.changes.length)
const chapter = [[0, '原声开始'], ...changes.map((e) => [e.at, e.changes.at(-1)])]
const ends = Math.round(duration * 1000)
if (!encode) {
  mkdirSync(folder, { recursive: false })
  const surface = await openSurface(folder, { replay: true })
  const clock = new Set([0, ends - 100])
  for (const f of frames) {
    if (f.at >= ends) continue
    if (f.graph) {
      for (let n = 0; n <= 3000; n += quick ? 250 : 50) clock.add(f.at + n)
      for (let n = 3200; n <= 5500; n += quick ? 400 : 200) clock.add(f.at + n)
    } else if (!quick) clock.add(f.at)
  }
  for (let ms = 0; ms < ends; ms += 1000) clock.add(ms)
  // Explicitly labelled overview at the end of the continuous recording.
  // It sees exactly the same graph as the preceding shot.
  const recap = ends - 7200
  const last = frames.findLast((f) => f.at <= recap && f.graph)
  if (last) {
    frames.push({
      ...frames.findLast((f) => f.at <= recap),
      at: recap,
      graph: last.graph,
      view: { fit: true },
    })
    frames.sort((a, b) => a.at - b.at)
    for (let ms = recap; ms < recap + 1500; ms += 50) clock.add(ms)
  }
  const samples = []
  let cursor = 0,
    prev = -1,
    lastCapture = -999,
    zoomed = false,
    force = null
  try {
    for (const ms of [...clock].sort((a, b) => a - b)) {
      if (ms >= ends) break
      if (prev >= 0) await surface.advance(ms - prev)
      while (cursor < frames.length && frames[cursor].at <= ms) {
        const f = frames[cursor++]
        if (f.view) zoomed = true
        if (zoomed) f.info.action = '回看全图　·　录屏结束前手动拉远，保留同一张画布'
        await surface.event(f)
        if (f.graph) force = f.info.action
      }
      prev = ms
      if (ms % 1000 === 0 || force) {
        const { latestPlan, visible } = await surface.fieldStatus()
        samples.push({ ms, action: force, ...latestPlan, visible: visible?.visibleIds })
        force = null
      }
      if (
        quick &&
        ![
          10000, 37000, 68000, 92000, 116000, 181000, 251000, 265000, 298000, 376000, 404000, 421000, 440000,
          476000, 491000,
        ].includes(ms)
      )
        continue
      if (ms - lastCapture < 32) continue
      await surface.grab(ms / 1000, [], true)
      lastCapture = ms
      if (ms % 60000 === 0) console.log(ms / 1000, 's', surface.stats())
    }
  } finally {
    await surface.close()
  }
  writeFileSync(join(out, 'sampled.json'), JSON.stringify(samples))
}
if (!quick) {
  writeFileSync(
    join(folder, 'markers.meta'),
    ';FFMETADATA1\n' +
      chapter
        .map(
          ([a, name], i) =>
            '[CHAPTER]\nTIMEBASE=1/1000\nSTART=' +
            a +
            '\nEND=' +
            (chapter[i + 1]?.[0] || ends) +
            '\ntitle=' +
            name +
            '\n',
        )
        .join(''),
  )
  encodeRecording({
    folder,
    voice: join(dir, 'voice.m4a'),
    dest: join(out, '公式与画布.mp4'),
    cleanDest: clean ? join(out, '纯画布.mp4') : undefined,
    until: duration,
    rateArg: 20,
    crf: 17,
    title: '织语 · 口述公式 · 原声与实测时间回放',
  })
}
