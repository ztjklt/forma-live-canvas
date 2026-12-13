import test from 'node:test'
import assert from 'node:assert/strict'
import { balancedMap, portraitMap } from '../src/model.js'
import { liveMap } from '../src/live.js'
import { stageView } from '../src/editorial.js'
import { textCanvas } from '../src/launch.js'

test('Repeated topics grow without shifting unrelated branches or overlapping their leaves', () => {
  const outline = ['照明', '末班车', '自行车', '音乐会'].map((label) => ({
    label,
    points: ['每一组都附有很长的一段备注供讲者选择', '这条也要能够容纳长句子', '第三条'],
  }))
  const photos = Object.fromEntries(outline.map(({ label }) => [label, { src: '/art/lake.png' }]))
  const session = { title: '夜市', outline, photos }
  const map = (level) =>
    liveMap({
      ...session,
      emphasis: Object.fromEntries(
        outline.map(({ label }) => [label, { term: label, level, count: level + 1 }]),
      ),
    })
  const basic = liveMap(session),
    medium = map(1),
    high = map(2)
  for (const [index, node] of basic.entries()) {
    assert.equal(node.x, high[index].x)
    assert.equal(node.y, high[index].y)
    if (node.kind === 'branch') {
      for (const d of ['w', 'h']) assert.ok(node[d] < medium[index][d] && medium[index][d] < high[index][d])
    }
  }
  for (const nodes of [high, balancedMap(high), portraitMap(high)]) {
    for (const [index, n] of nodes.entries()) {
      for (const m of nodes.slice(0, index)) {
        assert.ok(
          Math.abs(m.y - n.y) * 2 >= m.h + n.h || Math.abs(m.x - n.x) * 2 >= m.w + n.w,
          n.id + ' overlaps ' + m.id,
        )
      }
    }
  }
})

test('A real pasted transcript promotes an excerpt without changing its edit key', async () => {
  const input = await textCanvas({
    writer: 'excerpt',
    text: '末班车几点走？\n末班车过了十点就没了。\n我反对给末班车改时间。\n末班车可以下周再定。',
  })
  const view = stageView(input)
  const topic = liveMap(view).find((n) => n.emphasis)
  assert.equal(topic.label, '片段 1')
  assert.equal(topic.headline, '末班车')
  assert.equal(topic.emphasis.level, 2)
  assert.equal(topic.emphasis.count, 4)
  assert.equal(liveMap({ ...view, emphasis: {} }).find((n) => n.id === topic.id).headline, topic.label)
})
