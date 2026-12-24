import test from 'node:test'
import assert from 'node:assert/strict'
import {
  captionChannel,
  captionTail,
  previousLine,
  voiceLines,
  voicePosition,
  voiceOverlap,
} from '../src/fieldVoice.js'
import { publisher, subscriber } from '../src/engine/publication.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { resolveFieldView } from '../src/fieldCamera.js'
import { continuousScale } from '../src/continuousCanvas.js'
import { planField } from '../src/engine/plan.js'

test('长句的字幕窗口分段前进，优先从标点后开始，保留完整的 Unicode 字符', () => {
  const clause = '很久以前，' + '山'.repeat(92)
  assert.equal(captionTail(clause), '山'.repeat(92))
  const chars = Array.from({ length: 224 }, (_, i) => String.fromCodePoint(0x20000 + i))
  const receiver = captionChannel(
    () => {},
    () => 0,
  )
  let projected
  receiver.subscribe((e) => {
    projected = e.text
  })
  for (let n = 96; n <= chars.length; n++) {
    const tail = captionTail(chars.slice(0, n).join(''))
    const size = Array.from(tail).length
    assert.ok(size >= 64 && size <= 96)
    assert.equal(tail, chars.slice(n - size, n).join(''))
    receiver.receive({ text: tail, expires: 1000 })
    assert.equal(projected, tail)
    if (n > 96 && n % 32 !== 1) assert.equal(tail, captionTail(chars.slice(0, n - 1).join('')) + chars[n - 1])
  }
})

test('两句同帧时第二行留给新话，上一句更正从结尾回排一行', () => {
  assert.equal(previousLine('东郊一个小小的区域。可是传教士先把那个。', 18), '可是传教士先把那个。')
  assert.equal(previousLine('甲馆不是三百座。', 18), '甲馆不是三百座。')
  assert.equal(previousLine('请注意这个时间已经改到周六上午。', 9).endsWith('周六上午。'), true)
})

test('字幕仅在本场开启，禁播时已开始的句子、重连前的稿子不补播', () => {
  const sent = [],
    seen = []
  const input = captionChannel((e) => sent.push(e))
  input.subscribe((e) => seen.push(e))
  const a = {},
    b = {},
    c = {},
    d = {}
  input.text('不公开', false, a)
  input.configure('A', true)
  input.text('不公开的结尾', true, a)
  assert.equal(seen.length, 0)
  input.connect(true)
  input.text('一', false, b)
  input.configure('A', false)
  input.configure('A', true)
  input.text('一号', true, b)
  assert.deepEqual(
    sent.map((e) => e.text || e.clear),
    ['一', true],
  )
  input.text('二', false, c)
  input.connect(false)
  input.connect(true)
  input.text('二号', true, c)
  assert.equal(sent.at(-1).text, '二')
  assert.equal(seen.at(-1).text, '二号')
  input.text('新的一句', false, d)
  input.configure('B', true)
  input.text('前一场的定稿', true, d)
  assert.deepEqual(
    sent.slice(-2).map((e) => e.text || e.clear),
    ['新的一句', true],
  )
  input.configure('B', true, false)
  input.text('讲者预览', true, {})
  assert.equal(seen.at(-1).text, '讲者预览')
  assert.ok(sent.at(-1).clear)
})

test('电平随发言限频，过期或定稿后不发送。跨窗不暴露识别编号', () => {
  let now = 1
  const sent = [],
    token = { secret: 'id' }
  const c = captionChannel(
    (e) => sent.push(e),
    () => now,
  )
  c.configure('a', true)
  c.connect(true)
  c.level(0.7)
  c.text('开场', false, token)
  c.level(3)
  c.level(0.8)
  now += 100
  c.level(0.6)
  now += 4300
  c.level(0.4)
  assert.deepEqual(
    sent.map((e) => e.level),
    [undefined, 1, 0.59375],
  )
  assert.ok(!JSON.stringify(sent).includes('secret'))
  c.text('说完了', true, token)
  c.level(0.5)
  assert.equal(sent.length, 4)
  let count = 0
  const off = c.subscribe(() => count++)
  c.receive(sent[0])
  assert.equal(count, 0)
  c.receive(sent.at(-1))
  assert.equal(count, 1)
  off()
})

test('字幕只能跟随当前授权画布的顺序传送，黑屏拒绝后续字幕', () => {
  const w = publisher(),
    r = subscriber('random-challenge')
  w.connect(r.challenge)
  const text = () => w.issue({ type: 'caption', data: { text: '早上好' } })
  const show = (data) => r.accept(w.issue({ type: 'show', data }))
  assert.ok(!r.accept(text()))
  assert.ok(show({ live: {} }))
  assert.ok(!r.accept(text()))
  assert.ok(show({ infinite: { graph: {} } }))
  const item = text()
  assert.ok(r.accept(item))
  assert.ok(!r.accept(item))
  assert.ok(show({ blackout: true }))
  assert.ok(!r.accept(text()))
  assert.ok(show({ infinite: { graph: {} } }))
  assert.ok(!r.accept(item))
})

test('保留否定、数值和单位，仅强调一个词，控制最长可见行数', () => {
  const a = voiceLines('这场试展没有取消。', 8)
  assert.equal(a.accent.word, '没有取消')
  assert.equal(a.accent, a.tail)
  assert.equal(voiceLines('甲馆能容纳 300 人。', 9).accent.word, '300 人')
  assert.equal(voiceLines('我们先来看数字，这次预约需要等 30 分钟。', 11, 1).visible.length, 1)
  assert.equal(voiceLines('周六，我们会办一场试展。', 16).accent.word, '周六')
  assert.equal(voiceLines('开场。'.repeat(40), 18).visible.length, 2)
})

function pair(extra = false, qualifier = '') {
  const detail = '对比一下，' + qualifier + '甲馆总容量 300 人，乙馆总容量 200 人。'
  const items = [
    { id: 'a', text: '甲馆总容量 300 人', detail },
    { id: 'b', text: '乙馆总容量 200 人', detail },
  ]
  if (extra) items.push({ id: 'c', text: '甲馆可用座位 260 个' })
  return planField({
    engineVersion: 2,
    revision: extra ? 2 : 1,
    activeId: extra ? 'c' : 'b',
    branches: [{ id: 'venue', label: '场馆选择', groups: [{ items }] }],
    links: [{ from: 'a', to: 'b', kind: 'compare', label: '对比' }],
  }).graph
}

test('回访时保留已比较的两个数字，不重复原话，原话有限定词时留存', () => {
  const old = stabilizeField(pair())
  const before = layoutField(old)
  const after = layoutField(stabilizeField(pair(true), old))
  for (const id of ['a', 'b']) {
    const point = after.byId.get(id)
    assert.equal(point.x, before.byId.get(id).x)
    assert.ok(Math.abs(point.y - before.byId.get(id).y) < 20)
    assert.equal(point.detail, '')
    assert.ok(layoutField(pair(true, '预计')).byId.get(id).detail.includes('预计'))
  }
  assert.ok(after.wires.find((w) => w.kind === 'compare').caption)
})

test('窄间隙先尝试保留两行，迟到的更正仍和新短句一起可见', () => {
  const world = {
    activeId: 'top',
    nodes: [
      { id: 'top', x: 0, y: -250, w: 1440, h: 400 },
      { id: 'bottom', x: 0, y: 250, w: 1440, h: 400 },
    ],
    wires: [],
  }
  const info = { world, view: { x: 0, y: 0 }, width: 1440, height: 900, scale: 1 }
  const b = voicePosition(info)
  assert.equal(b.lines, 2)
  assert.ok(b.font >= 16 && !voiceOverlap(info, b))
  const text = '有五条河冲基本给填埋，上面有大概'
  assert.equal(
    voiceLines(text, b.columns, b.lines)
      .visible.flat()
      .map((p) => p.word)
      .join(''),
    text,
  )
})

test('不同投影尺寸下避让标题、卡片、关系说明与二维码，极限手动特写不盖内容', () => {
  for (const world of [
    layoutField(pair()),
    layoutField(pair(true)),
    layoutField({ engineVersion: 2, title: '开场', branches: [] }),
  ]) {
    for (const [width, height] of [
      [1920, 1080],
      [1024, 680],
      [390, 735],
      [360, 290],
    ]) {
      const view = resolveFieldView(world, null, width, height)
      const info = { world, view, width, height, scale: continuousScale(view, width, height) }
      const badge = { x: width - 66, y: height - 68, w: 120, h: 124 }
      const b = voicePosition(info, [badge])
      assert.ok(b)
      assert.ok(!voiceOverlap(info, b))
      assert.ok(
        b.font >= 16 && b.x >= b.w / 2 && b.x + b.w / 2 <= width && b.y >= b.h / 2 && b.y + b.h / 2 <= height,
      )
      assert.ok(Math.abs(b.x - badge.x) * 2 >= b.w + badge.w || Math.abs(b.y - badge.y) * 2 >= b.h + badge.h)
    }
  }
  const world = layoutField(pair())
  assert.equal(voicePosition({ world, view: world.byId.get('b'), width: 400, height: 300, scale: 5 }), null)
})

test('字幕在连续缩放后保留边距，宽拉丁字母按实际占位换行', () => {
  const world = { nodes: [], wires: [] }
  for (const [width, height] of [
    [1920, 1080],
    [1280, 720],
    [800, 533],
    [375, 320],
    [320, 210],
  ]) {
    const box = voicePosition({ world, width, height, view: { x: 0, y: 0 }, scale: 1 })
    assert.ok(box && box.x - box.w / 2 >= 8 && box.y - box.h / 2 >= 8)
    assert.ok(box.x + box.w / 2 <= width - 8 && box.y + box.h / 2 <= height - 8)
    const { visible } = voiceLines('W'.repeat(60), box.columns, box.lines)
    assert.ok(visible.every((line) => line.map((p) => p.word).join('').length <= box.columns))
  }
})
