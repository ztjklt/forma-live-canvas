import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { connectSpeech } from '../server/speech.js'

const speech = Buffer.alloc(4800, 9)
const quiet = Buffer.alloc(4800)

class Socket extends EventEmitter {
  readyState = 1
  messages = []
  send(msg) {
    this.messages.push(JSON.parse(msg))
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
  frame(voice = 2, silence = 4) {
    for (let i = 0; i < voice; i++) this.emit('message', speech, true)
    for (let i = 0; i < silence; i++) this.emit('message', quiet, true)
  }
  preRoll() {
    for (let i = 0; i < 3; i++) this.emit('message', quiet, true)
  }
}

test('local worker merges queued segments instead of failing on backlog', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  const calls = []
  let n = 0
  // Local segments keep 4 voiced frames + 3 pre-roll frames and trim trailing silence.
  const segmentBytes = 7 * 4800
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    worker: (hints, group, ready) => {
      ready()
      return {
        setContext() {},
        stop() {},
        run(pcm) {
          calls.push(pcm.length)
          return new Promise((resolve) => setTimeout(() => resolve({ text: `第${++n}句` }), 80))
        },
      }
    },
  })
  client.preRoll()
  for (let i = 0; i < 12; i++) client.frame(4, 8)
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.equal(
    calls.reduce((a, b) => a + b, 0),
    12 * segmentBytes,
    'merged segments must preserve every voiced audio byte',
  )
  assert.ok(calls.some((size) => size > segmentBytes), 'expected adjacent segments to merge')
  assert.ok(calls.every((size) => size <= 125 * 4800), 'merged audio must stay under 12.5s')
  assert.ok(!client.messages.some((m) => m.error), 'local backlog must not cut the session')
  assert.ok(client.messages.some((m) => m.backpressure === true))
  assert.ok(client.messages.some((m) => m.backpressure === false))
  const finals = client.messages.filter((m) => m.final)
  assert.equal(finals.length, calls.length)
  for (let i = 1; i < finals.length; i++) assert.ok(finals[i].at > finals[i - 1].at)
  assert.equal(finals.at(-1).final, `第${calls.length}句`)
  assert.equal(client.messages.at(-1).end, true)
})

test('merged audio stays under the 12.5s decoder window without dropping bytes', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  const calls = []
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    worker: (hints, group, ready) => {
      ready()
      return {
        setContext() {},
        stop() {},
        run(pcm) {
          calls.push(pcm.length)
          return new Promise((resolve) => setTimeout(() => resolve({ text: 'ok' }), 60))
        },
      }
    },
  })
  const total = 30 * 7 * 4800
  client.preRoll()
  for (let i = 0; i < 30; i++) client.frame(4, 8)
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.equal(calls.reduce((a, b) => a + b, 0), total)
  assert.ok(calls.every((size) => size <= 125 * 4800))
  assert.ok(calls.length > 1, 'must start a new task once the merge window is full')
  assert.ok(!client.messages.some((m) => m.error))
  assert.equal(client.messages.at(-1).end, true)
})

test('cloud path still fails with backpressure code when queue exceeds 8', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  connectSpeech(client, {}, 'gemini', '', undefined, {
    recognize: () => new Promise(() => {}),
  })
  for (let i = 0; i < 10; i++) client.frame(2, 6)
  await closed
  const err = client.messages.find((m) => m.error)
  assert.equal(err.error, '转写积压，请检查网络后重试')
  assert.equal(err.code, 'asr_backpressure')
})
