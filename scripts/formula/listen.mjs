// Real-time playback. The source clock starts only after the server is ready.
// Only audio frames, no transcript, word list, slide or future context.
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { connectFun } from '../../server/funAsr.js'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
const {
  values: { audio, out, perform, start, duration },
} = parseArgs({
  options: {
    audio: { type: 'string' },
    out: { type: 'string' },
    perform: { type: 'boolean' },
    start: { type: 'string', default: '0' },
    duration: { type: 'string' },
  },
})
if (!perform || !audio || !out || !(Number(start) >= 0) || !(duration > 0 && duration <= 1800))
  throw Error('需要 --perform --audio 文件 --out 新目录 --start 起点秒 --duration 时长秒')
process.umask(0o077)
const store = keyStore({}, await macEntries())
await store.load(savedProviders())
await store.unlock('aliyun')
if (!store.status().aliyun.enabled) throw Error('请配置百炼')
mkdirSync(out)
const voice = join(out, 'voice.m4a'),
  path = join(out, 'asr.ndjson')
execFileSync('ffmpeg', [
  '-nostdin',
  '-v',
  'error',
  '-ss',
  start,
  '-i',
  audio,
  '-t',
  duration,
  '-vn',
  '-ar',
  '24000',
  '-ac',
  '1',
  '-c:a',
  'aac',
  '-b:a',
  '96k',
  voice,
])
const pcm = execFileSync(
  'ffmpeg',
  ['-v', 'error', '-i', voice, '-ar', '24000', '-ac', '1', '-f', 's16le', '-'],
  { maxBuffer: 96e6 },
)
const info = {
  model: 'fun-asr-realtime',
  hz: 24000,
  sourceHash: createHash('sha256').update(readFileSync(audio)).digest('hex'),
  start: +start,
  duration: pcm.length / 48000,
  hints: false,
}
writeFileSync(join(out, 'input.json'), JSON.stringify(info))
let started,
  stopped = false,
  offset = 0
const elapsed = () => Math.round(performance.now() - started)
let client
try {
  await new Promise((resolve, reject) => {
    const fail = (msg) => reject(Error(msg))
    const log = (e) => appendFileSync(path, JSON.stringify({ at: elapsed(), ...e }) + '\n')
    client = connectFun(store.env, '', {
      ready: async () => {
        started = performance.now()
        try {
          log({ kind: 'start' })
          while (offset < pcm.length && !stopped) {
            const frame = pcm.subarray(offset, offset + 4800)
            await wait(Math.max(0, (offset + frame.length) / 48 - elapsed()))
            if (stopped) return
            client.frame(frame)
            offset += frame.length
          }
          client.finish()
        } catch {
          fail('流式发送失败')
        }
      },
      sentence({ final, id }, begin, end) {
        log({ kind: 'final', id, text: final, begin, end })
        console.log(elapsed() / 1000, final)
      },
      send({ partial, id }) {
        if (partial) log({ kind: 'partial', id, text: partial })
      },
      finish() {
        log({ kind: 'done', seconds: offset / 48000 })
        resolve()
      },
      fail,
    })
    const timer = setTimeout(() => fail('识别超时'), pcm.length / 48 + 30000)
    timer.unref()
  })
} finally {
  stopped = true
  client?.close()
  writeFileSync(join(out, 'input.json'), JSON.stringify({ ...info, submitted: offset / 48000 }))
}
