import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drafts, microphoneLevel } from '../src/listen.js'
import { microphoneLink } from '../src/recording.js'
import { setTimeout as pause } from 'node:timers/promises'

function feed() {
  const sent = []
  const session = { records: [{ speaker: '许言' }], outline: [] }
  const merge = drafts(
    {
      text: (text, final, token) => sent.push({ text, final, token }),
      clear: () => sent.push(null),
    },
    () => session,
  )
  return { sent, merge }
}

test('PCM meter uses the actual input level, including silence and clipping', () => {
  const frame = (value) => new Int16Array(2400).fill(value).buffer
  assert.equal(microphoneLevel(frame(0)), 0)
  assert.equal(microphoneLevel(frame(-1700)), 0.5)
  assert.equal(microphoneLevel(frame(32767)), 1)
  assert.equal(microphoneLevel(new Float32Array(0)), 0)
  assert.equal(microphoneLevel(new Float32Array([1, -1])), 1)
  assert.ok(Math.abs(microphoneLevel(new Float32Array([-1700 / 32767])) - 0.5) < 1e-6)
})

test('the latest partial, rewrite and final share one opaque key while older drafts drain privately', () => {
  const { sent, merge } = feed()
  assert.equal(merge({ id: 0, partial: '书展' }), '书展')
  assert.equal(merge({ id: 1, partial: '甲' }), '书展 甲')
  assert.equal(merge({ id: 1, partial: '管' }), '书展 甲管')
  assert.equal(merge({ id: 0, final: '书展时间' }), '甲管')
  assert.equal(merge({ id: 1, partial: '甲馆', replace: true }), '甲馆')
  assert.equal(merge({ id: 1, partial: '甲馆', replace: true }), '甲馆')
  assert.equal(merge({ id: 1, final: '甲馆三百座' }), '')
  assert.equal(merge({ id: 2, final: '周六安排试展' }), '')
  assert.deepEqual(
    sent.map((s) => [s.text, s.final]),
    [
      ['书展', false],
      ['甲', false],
      ['甲管', false],
      ['甲馆', false],
      ['甲馆三百座', true],
      ['周六安排试展', true],
    ],
  )
  assert.deepEqual(sent[1].token, {})
  assert.notEqual(sent[0].token, sent[1].token)
  for (const item of sent.slice(1, 5)) assert.equal(item.token, sent[1].token)
  assert.notEqual(sent[4].token, sent[5].token)
})

test('an empty opening keeps the last final, a real retraction or a privacy flag clears it', () => {
  const { sent, merge } = feed()
  merge({ id: 1, final: '东山口' })
  merge({ id: 2, partial: '', replace: true })
  merge({ id: 2, final: '' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].text, '东山口')
  merge({ id: 3, partial: '轨道交通' })
  merge({ id: 3, partial: '', replace: true })
  assert.equal(sent.at(-1), null)
  merge({ id: 3, final: '轨道交通' })
  merge({ id: 4, partial: '', private: true })
  assert.equal(sent.at(-1), null)
  merge({ id: 4, final: '不对外' })
  assert.equal(sent.filter(Boolean).length, 3)
})

test('a private revision clears the live line and withholds the remaining turn, including its final', () => {
  const { sent, merge } = feed()
  merge({ partial: '这里' })
  merge({ partial: '不要上屏' })
  merge({ partial: '改写后也要保留在本机', replace: true })
  merge({ final: '保留在本机' })
  merge({ final: '许言在发言' })
  merge({ final: '手机 号' })
  merge({ final: '待核对' }, 'restart')
  for (const flag of [
    'private',
    'withdrawn',
    'speakerReview',
    'captionCheck',
    'imported',
    'replayed',
    'draft',
  ]) {
    merge({ final: '测试', [flag]: true })
  }
  merge({ partial: '下一句' })
  merge({ final: '' })
  assert.deepEqual(
    sent.filter(Boolean).map((s) => s.text),
    ['这里', '下一句'],
  )
  assert.equal(sent[1], null)
  assert.equal(sent.at(-1), null)
})

test('reconnect and stop drain the record but never replay buffered audio or late finals on stage', async (t) => {
  const { sent, merge } = feed()
  let ws
  const records = []
  const link = microphoneLink({
    service: 'whisper',
    delays: [0],
    start() {},
    finish() {},
    report: (item) => {
      if ('final' in item) records.push(item.final)
      merge(item)
    },
    connect() {
      ws = {
        readyState: 1,
        close() {},
        send() {},
        reply(item) {
          this.onmessage({ data: JSON.stringify(item) })
        },
      }
      return ws
    },
  })
  t.after(() => link.cancel())
  ws.reply({ ready: true })
  link.frame(0)
  ws.reply({ partial: '试展' })
  ws.onclose()
  assert.equal(sent.at(-1), null)
  link.frame(1)
  await pause(10)
  ws.reply({ ready: true })
  ws.reply({ partial: '旧句' })
  ws.reply({ final: '断线续录', ack: 2 })
  link.frame(2)
  ws.reply({ final: '新句', ack: 3 })
  merge({ stopping: true })
  ws.reply({ final: '收尾' })
  assert.deepEqual(records, ['断线续录', '新句', '收尾'])
  assert.deepEqual(
    sent.filter(Boolean).map((s) => s.text),
    ['试展', '新句'],
  )
  assert.equal(sent.at(-1), null)
})
