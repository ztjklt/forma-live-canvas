import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { setImmediate as step, setTimeout as wait } from 'node:timers/promises'
import { microphoneLink } from '../src/recording.js'
import { speakerSession } from '../src/listen.js'
import { connectSpeech } from '../server/speech.js'

function mock(service = 'whisper-speakers') {
  const sockets = [],
    events = [],
    ended = []
  const link = microphoneLink({
    service,
    delays: [0, 0],
    start() {},
    connect() {
      const ws = {
        sent: [],
        readyState: 1,
        close() {
          this.readyState = 3
        },
        send(data) {
          this.sent.push(data)
        },
        reply(data) {
          this.onmessage({ data: JSON.stringify(data) })
        },
      }
      sockets.push(ws)
      return ws
    },
    report: (m) => events.push(m),
    finish: (error) => ended.push(error),
  })
  sockets[0].reply({ ready: true })
  return { link, sockets, events, ended }
}

test('a local reconnect replays only the unconfirmed suffix and drains on stop, ignoring stale replies', async () => {
  const { link, sockets, events, ended } = mock()
  for (let i = 0; i < 50; i++) link.frame(i)
  sockets[0].reply({ final: '前一句', ack: 19 })
  sockets[0].onclose()
  sockets[0].reply({ error: 'stale' })
  link.frame(50)
  link.stop()
  await wait(10)
  const ws = sockets[1]
  ws.reply({ ready: true })
  assert.deepEqual(ws.sent, [...Array.from({ length: 30 }, (_, i) => i + 19), 'pace'])
  ws.reply({ more: true })
  assert.deepEqual(ws.sent.slice(-3), [49, 50, 'stop'])
  ws.reply({ final: '后一段', at: 0.1, to: 3.2, ack: 32 })
  ws.reply({ end: true })
  assert.deepEqual(
    events.filter((e) => e.final).map((e) => e.final),
    ['前一句', '后一段'],
  )
  assert.equal(events.at(-1).at, 2)
  assert.equal(events.at(-1).to, 5.1)
  assert.equal(events.filter((e) => e.restart).length, 1)
  assert.deepEqual(ended, [undefined])
})

test('cloud audio is never retried and the replay buffer is bounded', async () => {
  const cloud = mock('openai')
  cloud.link.frame(1)
  cloud.sockets[0].onclose()
  await wait(10)
  assert.equal(cloud.sockets.length, 1)
  assert.equal(cloud.ended.length, 1)
  const local = mock()
  for (let i = 0; i < 600; i++) local.link.frame(i)
  assert.deepEqual(local.ended, [])
  local.link.frame(600)
  assert.equal(local.sockets[0].sent.length, 601)
  assert.equal(local.sockets[0].sent.at(-1), 'stop')
  local.sockets[0].reply({ final: '末句', ack: 600 })
  local.sockets[0].reply({ end: true })
  assert.equal(local.events.at(-1).final, '末句')
  assert.match(local.ended[0], /60 秒/)
})

test('one synthetic hour of speech, pauses and a mid-sentence disconnect survives real segmentation', async () => {
  const speech = Buffer.alloc(4800, 6),
    silence = Buffer.alloc(4800)
  let ws,
    last,
    count = 0,
    starts = 0,
    duration = 0,
    restarts = 0
  const errors = []
  const link = microphoneLink({
    service: 'whisper-speakers',
    delays: [0],
    connect() {
      const client = new EventEmitter()
      client.readyState = 1
      client.close = () => {
        client.readyState = 3
        client.emit('close')
      }
      ws = {
        readyState: 1,
        send: (data) => client.emit('message', data, typeof data !== 'string'),
        close: client.close,
      }
      const current = ws
      client.send = (data) => queueMicrotask(() => current.onmessage({ data }))
      connectSpeech(client, {}, 'whisper-speakers', '', undefined, {
        preview: true,
        worker: (h, g, ready) => {
          ready()
          return {
            stop() {},
            async run(pcm, mode = 'final') {
              return { text: mode, speaker: 1 }
            },
          }
        },
      })
      return ws
    },
    start() {
      starts++
    },
    report(m) {
      if (m.restart) restarts++
      if (m.final) {
        count++
        if (last != null && m.at !== last + 5) errors.push(m.at)
        last = m.at
      }
      if (m.elapsed != null) duration = m.elapsed
    },
    finish(error) {
      if (error) errors.push(error)
      else errors.push('done')
    },
  })
  await step()
  for (let i = 0; i < 36000; i++) {
    if (i === 18016) ws.onclose()
    if (i === 18043) await wait(10)
    link.frame(i % 50 < 22 ? speech : silence)
    if (i % 10 === 9) await step()
  }
  link.stop()
  await step()
  assert.deepEqual(errors, ['done'])
  assert.equal(starts, 1)
  assert.equal(restarts, 1)
  assert.equal(count, 720)
  assert.equal(duration, 3600)
  assert.equal(last, 3595)
})

test('new local speaker engines cannot inherit old voices, even after a manual rename', () => {
  const speakers = speakerSession([{ speaker: '发言人2' }, { speaker: '嘉宾' }], 3)
  assert.deepEqual(speakers.identify(1), { speaker: '发言人4', highWater: 4, review: 'restart' })
  assert.equal(speakers.identify(1).review, undefined)
  assert.equal(speakers.identify(2, 'uncertain').review, 'uncertain')
  speakers.restart()
  assert.equal(speakers.identify(1).speaker, '发言人6')
  assert.equal(speakers.identify(null, 'short').speaker, '')
})

test('silence only acknowledges past the pre-roll once earlier finals have arrived', async () => {
  const client = new EventEmitter()
  const packets = []
  client.readyState = 1
  client.send = (data) => packets.push(JSON.parse(data))
  client.close = () => client.emit('close')
  let release
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    worker: (_, __, ready) => {
      ready()
      return {
        stop() {},
        async run() {
          await new Promise((resolve) => (release = resolve))
          return { text: '等候确认' }
        },
      }
    },
  })
  const frame = (value) => client.emit('message', Buffer.alloc(4800, value), true)
  for (let i = 0; i < 10; i++) frame(0)
  assert.equal(packets.at(-1).ack, 7)
  for (let i = 0; i < 30; i++) frame(i < 5 ? 6 : 0)
  await step()
  assert.equal(packets.at(-1).elapsed, 4)
  assert.equal(packets.at(-1).ack, undefined)
  release()
  await step()
  // Trailing pause is trimmed, so the ack tracks the real speech end (1.5s).
  assert.equal(packets.at(-1).ack, 15)
  for (let i = 0; i < 10; i++) frame(0)
  assert.equal(packets.at(-1).ack, 47)
  client.emit('message', 'stop', false)
})

test('leaving during reconnect cancels retries without delivering further callbacks', async () => {
  const { link, sockets, ended } = mock()
  sockets[0].onclose()
  link.cancel()
  await wait(10)
  assert.equal(sockets.length, 1)
  assert.deepEqual(ended, [])
})
