import { createWorker, localSupport } from '../server/local.js'
import { execFileSync } from 'node:child_process'
import audio from '../src/interview.json' with { type: 'json' }
import { segmenter } from '../server/speech.js'
import assert from 'node:assert/strict'
const pcm = execFileSync(
  'ffmpeg',
  [
    '-loglevel',
    'error',
    '-i',
    'public/art/interview.mp3',
    '-ac',
    '1',
    '-ar',
    '24000',
    '-f',
    's16le',
    'pipe:1',
  ],
  { maxBuffer: 10e6 },
)
const norm = (t) => Array.from(t.toLowerCase().replace(/[\p{P}\s]/gu, ''))
function distance(a, b) {
  let last = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (const [i, c] of a.entries()) {
    const row = [i + 1]
    for (const [j, d] of b.entries()) row.push(Math.min(row[j] + 1, last[j + 1] + 1, last[j] + (c !== d)))
    last = row
  }
  return last[b.length]
}
assert.ok(localSupport().whisper)
let worker
const start = Date.now()
await new Promise((resolve, reject) => {
  worker = createWorker('', localSupport().speakers, resolve, reject)
})
console.log('Startup ms', Date.now() - start)
let buffers = [],
  parts = [],
  outputs = []
const s = segmenter(
  (buf) => buffers.push(buf),
  () => {
    parts.push(Buffer.concat(buffers))
    buffers = []
  },
  4,
)
for (let i = 0; i < pcm.length; i += 4800) s.frame(pcm.subarray(i, i + 4800))
s.finish()
try {
  for (const part of parts) {
    const t = Date.now(),
      msg = await worker.run(part)
    console.log(Date.now() - t, Math.round(part.length / 48), msg.speaker, msg.text)
    outputs.push(msg.text)
  }
  const ref = norm(audio.transcript.map((l) => l.text).join(''))
  const error = distance(ref, norm(outputs.join('')))
  console.log({
    time: (Date.now() - start) / 1000,
    segments: parts.length,
    errors: error,
    chars: ref.length,
    CER: error / ref.length,
  })
} finally {
  worker.stop()
}
