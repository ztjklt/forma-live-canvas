import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import WebSocket from 'ws'
import { arrange, publishScene } from '../src/composition.js'
import { attachRemote } from '../server/remote.js'
const rows = (...lines) => lines.map((text) => ({ text }))

test('Scene selection uses the original durations, scales equally, and excludes private context', () => {
  const [item] = arrange(rows('00:22 小舟：以前光是出第一轮草图就要两小时。这次，三十分钟就够了。'))
  assert.equal(item.kind, 'bars')
  assert.deepEqual(
    item.bars.map((m) => m.width),
    [100, 25],
  )
  assert.equal(item.bars[1].count, '三十')
  const publicFrame = publishScene({ ...item, notes: '我的备注', contact: 'private' }, 'night', false)
  assert.equal(publicFrame.theme, 'night')
  assert.doesNotMatch(JSON.stringify(publicFrame), /草图|我的备注|小舟|private/)
})
test('No charts inferred from uncertain amounts, questions or incomplete units', () => {
  const lines = [
    '以前两小时，这次可能三十分钟。',
    '时长：试验 30分钟；开发 99元。',
    '进度：第一组 10%，第二组 99人。',
    '以前一小时，这次三十分钟吗？',
    '人数：本周 20人，昨天 30人，预计还有一百人。',
  ]
  assert.ok(arrange(rows(...lines)).every((c) => c.kind !== 'bars'))
})
test('Consecutive prompts, art, explicit no-art requests and summary lists choose separate views', () => {
  const list = arrange(
    rows('主持人：你的想法？', '嘉宾：先看天空。', '夕阳映照着湖面。', '不要放图，夕阳映照着湖面。', '嗯。'),
    [{ label: '未来', points: ['建议一', '建议二', '建议三', '建议四'] }],
  )
  assert.deepEqual(
    list.map((item) => item.kind),
    ['question', 'pair', 'illustration', 'quote', 'points', 'points'],
  )
  const card = publishScene(list[1], 'studio', false)
  assert.equal(card.question, '你的想法？')
  assert.equal(card.host, undefined)
  assert.equal(card.speaker, undefined)
  assert.equal(arrange(rows('夕阳映照着湖面。'), [], false)[0].kind, 'quote')
})
test(
  'Contributors can submit concurrently, never receive the control feed, and cannot advance the stage',
  { timeout: 5000 },
  async (t) => {
    const messages = []
    const host = Object.assign(new EventEmitter(), {
      readyState: 1,
      send(str) {
        const data = JSON.parse(str)
        messages.push(data)
        this.emit('sent', data)
      },
      ping() {},
    })
    const pending = once(host, 'sent')
    attachRemote(host, '127.0.0.1', true)
    t.after(() => host.emit('close'))
    const url = new URL((await pending)[0].link)
    const connect = async () => {
      const phone = new WebSocket('ws://' + url.host + '/submit', { origin: url.origin })
      t.after(() => phone.terminate())
      await once(phone, 'open')
      const accepted = once(phone, 'message')
      phone.send(url.hash.slice(1))
      assert.equal(JSON.parse((await accepted)[0]).ready, true)
      return phone
    }
    const a = await connect(),
      b = await connect()
    assert.equal(messages.at(-1).members, 2)
    const received = once(b, 'message')
    host.emit('message', JSON.stringify({ type: 'view', items: [{ id: 'private', label: '不要公开' }] }))
    a.send(JSON.stringify({ type: 'idea', text: '   ' }))
    a.send(JSON.stringify({ command: 'next' }))
    b.send(JSON.stringify({ type: 'idea', text: '我的问题', command: 'next' }))
    assert.deepEqual(JSON.parse((await received)[0]), { accepted: true })
    assert.deepEqual(messages.at(-1), { idea: { id: 1, text: '我的问题' } })
    assert.ok(!messages.some((m) => m.command))
    const left = once(a, 'close')
    host.emit('close')
    await left
  },
)
