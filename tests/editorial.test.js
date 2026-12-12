import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView, matchPhotos, tagsFor } from '../src/editorial.js'
import { liveMap } from '../src/live.js'
import { balancedMap, connector, coverFor, lakeAsset, rootAsset } from '../src/model.js'
import { qwenOutline } from '../server/providers.js'

function sample() {
  return {
    title: '设计讨论',
    outline: [
      { label: '看见风景', points: ['先画一幅湖面', '再试试水彩'] },
      { label: '时间对比', points: ['以前 两小时', '这次 三十分钟', '打磨细节', '尝试多种组合'] },
      { label: '设计取舍', points: ['不同的人各有选择'] },
      { label: '人的判断', points: ['机器能列出选项，人来决定下一步', '审美各有不同'] },
    ],
    sources: { 看见风景: [0], 人的判断: [1] },
    records: [
      { text: '湖面上有一叶小舟，远处是群山。' },
      { text: '机器能列出选项,人来决定下一步。', at: '03:02', speaker: '嘉宾' },
    ],
  }
}
test('Quote metadata requires an exact, unique and complete utterance in the relevant batch', () => {
  const s = sample()
  const expected = { name: '嘉宾', time: '03:02', point: 0 }
  assert.deepEqual(stageView(s).citations.人的判断, expected)
  assert.deepEqual(liveMap(stageView(s)).find((n) => n.kind === 'quote').citation, expected)
  s.records[1].text = '我不认为' + s.records[1].text
  assert.deepEqual(stageView(s).citations, {})
  s.records[1].text = s.outline[3].points[0]
  s.records.push({ ...s.records[1], speaker: '主持人' })
  s.sources.人的判断.push(2)
  assert.deepEqual(stageView(s).citations, {})
})
test('Automatic matching uses local sources, preserves manual choices, and can be disabled', () => {
  const s = sample()
  assert.equal(matchPhotos(s).看见风景.src, lakeAsset)
  assert.equal(s.photos, undefined)
  s.library = [{ src: 'user-image', caption: '参考图', tags: tagsFor('湖面，观景、湖面') }]
  assert.deepEqual(s.library[0].tags, ['湖面', '观景'])
  assert.equal(matchPhotos(s).看见风景.src, 'user-image')
  s.photos = { 看见风景: null }
  assert.deepEqual(matchPhotos(s), s.photos)
  s.photos = { 看见风景: { src: 'manual' } }
  assert.equal(matchPhotos(s).看见风景.src, 'manual')
  s.autoArt = false
  assert.equal(matchPhotos(s).看见风景.src, 'manual')
  s.photos = {}
  assert.deepEqual(matchPhotos(s), {})
})
test('The cover respects the subject and an explicit presenter choice', () => {
  assert.equal(coverFor({ title: '本季销售' }), null)
  assert.equal(coverFor({ title: 'AI 与创造力' }), rootAsset)
  assert.equal(coverFor({ title: 'AI 与创造力', cover: 'custom' }), 'custom')
})
test('On a split screen each media group keeps two points in the adjacent column', () => {
  const items = balancedMap(liveMap(stageView(sample())))
  const stacked = items.filter((n) => n.rail)
  assert.equal(stacked.length, 4)
  for (const [i, n] of items.entries()) {
    if (n.rail) {
      const link = connector(
        items.find((b) => b.id === n.group),
        n,
      )
      assert.equal(link.y2, n.y)
      assert.doesNotMatch(link.d, /undefined|NaN/)
    }
    for (const m of items.slice(0, i)) {
      assert.ok(
        Math.abs(m.y - n.y) * 2 >= m.h + n.h || Math.abs(m.x - n.x) * 2 >= m.w + n.w,
        n.id + '/' + m.id,
      )
    }
  }
})
test('A second editing pass cannot replace an approximate number with a precise claim', async (t) => {
  let chats = 0
  const original = { label: '创作过程', points: ['反复尝试', '试了十几次'] }
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('tags'))
      return Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] })
    chats++
    const content =
      chats === 1
        ? { branches: [original] }
        : { label: '创作过程', points: ['小船的位置反复试了十次', '我还要再试几种构图'] }
    return Response.json({ message: { content: JSON.stringify(content) } })
  })
  const actual = await qwenOutline({
    title: '尝试',
    text: '为了找到合适的构图，我在湖面上反复调整小船的位置，前后试了十几次，才终于选中了这一张。',
  })
  assert.equal(chats, 2)
  assert.deepEqual(actual, [original])
})
