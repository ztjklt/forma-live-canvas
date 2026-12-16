import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import WebSocket from 'ws'
import { attachRemote } from '../server/remote.js'
import { segmenter } from '../server/speech.js'
import { supportedNumbers, qwenOutline } from '../server/providers.js'
import { balancedMap, boardLayout, createMap } from '../src/model.js'
import { collect, liveMap, liveMarkdown, parseNotes } from '../src/live.js'

test('Tablet overview and a full page with media do not overlap', () => {
  assert.equal(boardLayout(713, 826), 'balanced')
  const outline = Array.from({ length: 4 }, (_, i) => ({
    label: '演讲主题之' + i,
    points: Array.from({ length: 6 }, (_, j) => '一条用于测试长度和自动换行的观点' + j),
  }))
  const photos = Object.fromEntries(outline.map((b) => [b.label, { src: 'data:image/jpeg;...' }]))
  for (const map of [createMap(), liveMap({ title: '测试', outline, photos })]) {
    const nodes = balancedMap(map)
    assert.equal(nodes.length, map.length)
    for (const [i, n] of nodes.entries())
      for (const m of nodes.slice(0, i)) {
        assert.ok(
          Math.abs(m.y - n.y) * 2 >= m.h + n.h || Math.abs(m.x - n.x) * 2 >= m.w + n.w,
          n.id + '/' + m.id,
        )
      }
  }
})

test('Page two shows its own topics and exports all pages with times and sources', () => {
  const outline = parseNotes('甲：一\n乙：二\n丙：三\n丁：四\n第五话题：五')
  const session = {
    title: '测试',
    outline,
    page: 1,
    records: [{ speaker: '甲', at: '02:14', text: '原文' }],
    photos: { 第五话题: { title: '配图', license: 'CC0', source: 'https://example.com/' } },
  }
  assert.deepEqual(
    liveMap(session)
      .filter((n) => n.kind === 'branch')
      .map((n) => n.label),
    ['第五话题'],
  )
  assert.match(liveMarkdown(session), /## 甲.*## 第五话题.*02:14.*原文.*CC0/s)
  const notes = collect([], { text: '你好，今天我们讨论设计。', speaker: '嘉宾' })
  assert.equal(notes[0].points[0], '今天我们讨论设计')
})

test('File timestamps start at speech, independent of processing speed and pre-roll', () => {
  const times = []
  const s = segmenter(
    () => {},
    (at) => times.push(at),
    4,
  )
  for (const byte of [0, 0, 0, 12, 12, 0, 0, 0, 0, 0, 0, 12]) s.frame(Buffer.alloc(4800, byte))
  s.finish()
  assert.deepEqual(times, [0.3, 1.1])
})

test('Local writing preserves the previous page and rejects invented quantities', async (t) => {
  assert.equal(supportedNumbers('试了十次', '试了十几次'), false)
  assert.equal(supportedNumbers('花费30元', '花费30分钟'), false)
  assert.equal(supportedNumbers('试了十几次', '试了十几次'), true)
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(url.startsWith('http://127.0.0.1:11434/api/'))
    return Response.json(
      url.endsWith('tags')
        ? { models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] }
        : {
            message: {
              content: JSON.stringify({
                branches: [{ label: '尝试次数', points: ['试了十次', '试了十几次'] }],
              }),
            },
          },
    )
  })
  const previous = parseNotes('甲：一\n乙：二\n丙：三\n丁：四')
  const outline = await qwenOutline({ previous, title: '原文', text: '试了十几次' })
  assert.deepEqual(outline, [...previous, { label: '尝试次数', points: ['试了十几次'] }])
})

test(
  'Phone pairing on loopback only, with no transcript or local API access',
  { timeout: 5000 },
  async (t) => {
    const host = Object.assign(new EventEmitter(), {
      readyState: 1,
      send(data) {
        this.emit('sent', JSON.parse(data))
      },
    })
    const pending = once(host, 'sent')
    attachRemote(host, '127.0.0.1')
    t.after(() => host.emit('close'))
    const url = new URL((await pending)[0].link)
    const origin = url.origin
    assert.equal((await fetch(origin)).status, 200)
    assert.equal((await fetch(origin + '/api/forma/status')).status, 404)
    const connect = async () => {
      const c = new WebSocket('ws://' + url.host + '/control', { origin })
      t.after(() => c.terminate())
      await once(c, 'open')
      return c
    }
    const other = await connect()
    const bad = once(other, 'close')
    other.send('incorrect')
    assert.equal((await bad)[0], 4001)
    host.emit(
      'message',
      JSON.stringify({
        type: 'view',
        items: [{ id: 'idea', label: '灵感', notes: '不公开' }],
        focus: 'root',
        title: '访谈',
        records: '不公开',
      }),
    )
    const phone = await connect()
    const ready = once(phone, 'message')
    phone.send(url.hash.slice(1))
    const raw = (await ready)[0].toString()
    assert.doesNotMatch(raw, /不公开/)
    assert.equal(JSON.parse(raw).items[0].label, '灵感')
    const action = once(host, 'sent')
    for (const cmd of [{ command: 'play' }, { command: 'focus', id: 'no' }, { command: 'focus', id: 'idea' }])
      phone.send(JSON.stringify(cmd))
    assert.deepEqual((await action)[0], { command: 'focus', id: 'idea' })
    const closed = once(phone, 'close')
    host.emit('close')
    await closed
  },
)

import { timeComparison, metricsFor, startsTurn } from '../src/live.js'
test('Explicit spoken durations keep original units and use a common scale', () => {
  const pair = timeComparison('以前光是出第一轮草图就要两小时,这次,三十分钟就够了。')
  assert.deepEqual(pair, ['以前 两小时', '这次 三十分钟'])
  assert.deepEqual(timeComparison('以前要两小时。这次，三十分钟就够了。'), pair)
  const chart = metricsFor(pair)
  assert.deepEqual(
    chart.map((m) => m.width),
    [100, 25],
  )
  for (const text of [
    '以前两小时，这次半小时',
    '以前两小时，这次三十几分钟',
    '以前两小时，这次不是三十分钟',
    '以前两小时，现在约三十分钟',
    '两小时后再等三十分钟',
  ])
    assert.equal(timeComparison(text), null)
  const nodes = liveMap({ title: '访谈', outline: [{ label: '用时对比', points: [...pair, '细节更重要'] }] })
  assert.equal(nodes.filter((n) => n.kind === 'chart').length, 1)
  assert.equal(nodes.at(-1).label, '细节更重要')
  assert.ok(
    startsTurn(
      [
        { text: '提问', speaker: '甲' },
        { text: '回答'.repeat(40), speaker: '乙' },
      ],
      { speaker: '甲' },
    ),
  )
})

test('Invalid local JSON retries once, then keeps labeled source text', async (t) => {
  let chats = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('tags'))
      return Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] })
    chats++
    return Response.json({ message: { content: '{"branches":[{"label":"截断' } })
  })
  assert.deepEqual(await qwenOutline({ title: '讨论', text: '谁来判断？', previous: [] }), [
    { label: '原文片段', points: ['谁来判断？'] },
  ])
  assert.equal(chats, 2)
})

test('local excerpts never shorten a quantity into a misleading smaller number', () => {
  const label = (text) => collect([], { text })[0].points[0]
  assert.equal(label('再说说甲馆、扣掉设备区可用座位只有260个'), '甲馆、扣掉设备区可用座位只有260个')
  assert.equal(label('这次预算总计1,300元，明日上报。'), '这次预算总计1,300元')
  for (const value of ['260个', '２６０人', '26.9%', '2,600元']) {
    const head = '本次书展扣除所有的设备区域后预计共计'.slice(0, 17)
    assert.equal(label(head + value + '需要另行确认'), head + '…')
  }
})
