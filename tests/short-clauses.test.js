import test from 'node:test'
import assert from 'node:assert/strict'
import { createClauseStream, stableClause } from '../server/shortClauses.js'
import { prepareFocus, focusForScreen } from '../src/engine/shortFocus.js'
import { connectSpeech } from '../server/speech.js'
import { EventEmitter } from 'node:events'
import { setImmediate as flush } from 'node:timers/promises'
const text = '下面我们来看实时字幕'
const updates = [text, text + '，这', text + '。这方面']
const graph = { revision: 3, branches: [{ id: 'v3', label: '实时字幕', groups: [] }] }
test('三轮含中文停顿的一致前缀，复听仅允许突出已有对象', async () => {
  const a = stableClause(updates)
  assert.equal(a.text, text)
  assert.equal(stableClause(['下面我们来看字幕', ...updates.slice(1)]), undefined)
  const events = []
  const stream = createClauseStream({
    send: (e) => events.push(e.phrase),
    audio: { slice: (a, b) => Buffer.alloc((b - a) * 48) },
    decode: async (pcm) => {
      assert.equal(pcm.length, 384000)
      return { text }
    },
  })
  for (const partial of updates) stream.partial({ id: 'a', partial }, 12000)
  await flush()
  const prep = prepareFocus(graph, { outline: [] }, events[0])
  assert.equal(focusForScreen(prep, events[0], graph), null)
  assert.equal(focusForScreen(prep, events[1], graph), 'v3')
  assert.equal(focusForScreen(prep, events[1], { ...graph, revision: 4 }), null)
  for (const tail of ['可能', '保密', '100秒', '不是', '除以R', '的名字', '说错'])
    assert.equal(prepareFocus(graph, { outline: [] }, { text: text + tail }), null)
  stream.partial({ id: 'a', partial: '讲别的话题了' }, 13000)
  assert.equal(events[2].action, 'cancel')
})
test('定稿先到、断开或本地空结果不复活旧高亮', async () => {
  for (const kind of ['reset', 'stop', 'miss']) {
    const seen = []
    let resolve
    const client = createClauseStream({
      audio: { slice: () => Buffer.alloc(48000) },
      send: (e) => seen.push(e.phrase.action),
      decode: () => new Promise((r) => (resolve = r)),
    })
    for (const partial of updates) client.partial({ id: 'ali', partial }, 7200)
    if (kind !== 'miss') client[kind]()
    resolve({ text: kind === 'miss' ? '' : text })
    await flush()
    assert.deepEqual(seen, kind === 'stop' ? ['prepare'] : ['prepare', 'cancel'])
  }
})
test('百炼短句复听占用时，整段定稿立即发送且只写入一次，重听公式另走独立证据', async () => {
  let remote, resolve
  class Peer extends EventEmitter {
    readyState = 1
    data = []
    send(s) {
      if (typeof s === 'string') this.data.push(JSON.parse(s))
    }
    close() {
      if (this.readyState === 1) {
        this.readyState = 3
        this.emit('close')
      }
    }
  }
  const s = new Peer()
  const input = {
    preview: true,
    review: true,
    clauses: true,
    worker: () => ({
      run() {
        return resolve ? Promise.resolve({ text: '公式原音' }) : new Promise((r) => (resolve = r))
      },
      stop() {},
    }),
  }
  connectSpeech(
    s,
    { DASHSCOPE_WORKSPACE: 'test-only' },
    'aliyun',
    '',
    class extends Peer {
      constructor() {
        super()
        remote = this
      }
    },
    input,
  )
  try {
    remote.emit('open')
    assert.equal(remote.data[0].payload.parameters.max_sentence_silence, 420)
    const emit = (event, sentence) =>
      remote.emit(
        'message',
        JSON.stringify({
          header: { event, task_id: remote.data[0].header.task_id },
          payload: { output: { sentence } },
        }),
      )
    emit('task-started')
    for (let i = 0; i < 50; i++) s.emit('message', Buffer.alloc(4800, 1), true)
    for (const partial of updates) emit('result-generated', { sentence_id: 1, begin_time: 0, text: partial })
    await flush()
    emit('result-generated', {
      sentence_id: 1,
      begin_time: 0,
      end_time: 4520,
      text: '这个公式等于三。',
      sentence_end: true,
    })
    assert.equal(s.data.filter((v) => v.final).length, 1)
    resolve({ text })
    await flush()
    assert.equal(s.data.find((v) => v.independent)?.independent, '公式原音')
    assert.ok(!s.data.some((v) => v.phrase?.action === 'verified'))
  } finally {
    s.close()
  }
})

test('只能提示当前图里唯一且完整的公开词组，歧义、风险和数字不触发', () => {
  const point = { id: 'v2', text: '讲者谈到公众参与的意义。' }
  const g = { revision: 12, branches: [{ id: 'v1', label: '话题', groups: [{ items: [point] }] }] }
  const pick = (text) => prepareFocus(g, { outline: [] }, { text, key: 6 })
  assert.deepEqual(pick('公众参与的时间点'), { nodeId: 'v2', key: 6, term: '公众参与', revision: 12 })
  for (const s of [
    '公众参与可能减少',
    '公众参与的时间是11点',
    '我的名字叫公众参与',
    '不是公众参与的议题',
    '公众参与是个公式',
    '这些问题的时间点',
  ])
    assert.equal(pick(s), null)
  g.branches[0].groups[0].items.push({ id: 'v3', text: '普及公众参与的理念。' })
  assert.equal(pick('公众参与的时间点'), null)
})
