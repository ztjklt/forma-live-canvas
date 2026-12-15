// Replay the supplied *public* recording at real time into the same server as
// the desktop client. No transcript, answer, slide, project terms or hints.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { localSupport } from '../../server/local.js'
import { connectSpeech } from '../../server/speech.js'
import { liveTurnSilenceMs } from '../../server/funAsr.js'
const [flag, audio, out] = process.argv.slice(2)
if (flag !== '--perform' || !audio || !out || !localSupport().whisper)
  throw Error('需要 --perform 公开音频 新目录，及本机 Whisper')
process.umask(0o077)
const s = keyStore({}, await macEntries())
await s.load(savedProviders())
await s.unlock('aliyun')
if (!s.status().aliyun.enabled) throw Error('未启用百炼')
const pcm = execFileSync(
  'ffmpeg',
  ['-nostdin', '-v', 'error', '-i', audio, '-ar', '24000', '-ac', '1', '-f', 's16le', '-'],
  { maxBuffer: 96e6 },
)
if (pcm.length / 48000 > 1800) throw Error('仅限三十分钟以内的公开片段')
mkdirSync(out)
const meta = {
  model: 'fun-asr-realtime',
  maxSilenceMs: liveTurnSilenceMs,
  hz: 24000,
  hash: createHash('sha256').update(readFileSync(audio)).digest('hex'),
  duration: pcm.length / 48000,
  attempts: [],
  submitted: 0,
  finals: 0,
  verified: 0,
}
const save = () => writeFileSync(join(out, 'input.json'), JSON.stringify(meta, null, 2))
const wall = performance.now()
const log = (e) =>
  appendFileSync(
    join(out, 'events.ndjson'),
    JSON.stringify({ ...e, wall: Math.round(performance.now() - wall) }) + '\n',
  )
let last = 0,
  finished = false
for (let i = 0; i < 4 && !finished; i++) {
  const start = last,
    attempt = { start, frames: 0 }
  let started,
    active = true
  meta.attempts.push(attempt)
  save()
  const socket = new EventEmitter()
  socket.readyState = 1
  const done = new Promise((resolve) => {
    socket.close = () => {
      if (active) {
        active = false
        socket.readyState = 3
        socket.emit('close')
        resolve()
      }
    }
  })
  socket.send = (msg) => {
    const e = JSON.parse(msg)
    const at = start + (started ? Math.round(performance.now() - started) : 0)
    if (e.ready) {
      started = performance.now()
      ;(async () => {
        const offset = start * 48
        for (let j = offset; j < pcm.length && active; j += 4800) {
          await wait(Math.max(0, (j - offset + 4800) / 48 - (performance.now() - started)))
          if (!active) return
          const frame = Buffer.alloc(4800)
          pcm.copy(frame, 0, j, j + 4800)
          socket.emit('message', frame, true)
          attempt.frames++
          meta.submitted = meta.attempts.reduce((a, c) => a + c.frames, 0) / 10
          if (attempt.frames % 100 === 0) save()
        }
        if (active) socket.emit('message', Buffer.from('stop'), false)
      })().catch(() => socket.close())
    }
    if (e.id) e.id = 's' + i + '-' + e.id
    if (e.phrase?.action === 'verified') meta.verified++
    if (e.phrase?.throughMs != null) {
      e.phrase.throughMs += start
      e.phrase.beginMs += start
    }
    for (const k of ['at', 'to', 'elapsed']) if (Number.isFinite(e[k])) e[k] += start / 1000
    if (e.final) {
      meta.finals++
      last = Math.round((e.to ?? e.at) * 100) * 10
      save()
      console.log('定稿', meta.finals, at, 'ms，复听匹配', meta.verified)
    }
    if (e.end) finished = attempt.ok = true
    if (e.error) {
      attempt.error = e.error
      console.log(e.error)
    }
    log({ at, event: e })
    if (process.connected) process.send({ at, event: e, clock: Date.now() })
  }
  const timer = setTimeout(() => socket.close(), meta.duration * 1000 - start + 85000)
  connectSpeech(socket, s.env, 'aliyun', '', undefined, { preview: true, review: true, clauses: true })
  await done
  clearTimeout(timer)
  save()
  if (!finished && (last <= start || meta.submitted > meta.duration + 150)) break
  if (!finished) await wait(600)
}
meta.finished = finished
save()
if (!finished) throw Error('试跑未完成，已保留中间结果')
console.log('完成', meta.finals, meta.verified, meta.submitted)
