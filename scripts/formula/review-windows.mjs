// Diagnostic only. Four hand-selected event times in the archived 494 s recording.
// The worker receives only the preceding eight seconds and no custom terminology.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createWorker, localSupport } from '../../server/local.js'

const directory = process.argv[2] ?? 'output/口述公式实测'
const events = readFileSync(join(directory, 'asr.ndjson'), 'utf8').trim().split(/\r?\n/).map(JSON.parse)
const windows = [57034, 248837, 265934, 399177].map((at) => {
  const sample = events.find((e) => e.at === at && e.kind === 'partial')
  if (!sample) throw Error('请使用 494 秒口述公式实测的原始事件和音频')
  const end = Math.floor(at / 100) * 100
  return { id: sample.id, at, start: end - 8000, end }
})
if (!localSupport().whisper) throw Error('本机没有安装 Whisper')
const pcm = execFileSync(
  'ffmpeg',
  [
    '-nostdin',
    '-v',
    'error',
    '-i',
    join(directory, 'voice.m4a'),
    '-ac',
    '1',
    '-ar',
    '24000',
    '-f',
    's16le',
    'pipe:1',
  ],
  { maxBuffer: 32 * 1024 * 1024 },
)
let worker
const init = performance.now()
try {
  await new Promise((ready, fail) => {
    worker = createWorker('', false, ready, fail)
  })
  const startupMs = Math.round(performance.now() - init)
  const reviews = []
  for (const sample of windows) {
    const clip = pcm.subarray(sample.start * 48, sample.end * 48)
    if (clip.length !== 8 * 48000) throw Error('录音与日志长度不符')
    const before = performance.now()
    const result = await worker.run(clip, 'review')
    const elapsedMs = Math.round(performance.now() - before)
    reviews.push({ ...sample, elapsedMs, text: result.heard ?? result.text })
  }
  console.log(JSON.stringify({ startupMs, reviews }, null, 2))
} finally {
  worker?.stop()
}
