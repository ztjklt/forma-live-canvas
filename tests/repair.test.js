import { findCorrections, reviewFor } from '../src/playbook.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { repairTicket, freshRepair, repairPreview, currentSources } from '../src/repair.js'
import { correctionPatch } from '../src/corrections.js'
import { engineRehearsal } from '../src/topicRehearsal.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'

function edit(s, index, text) {
  return { ...s, ...correctionPatch(s, { index, text, speaker: '' }) }
}
test('夜市从观众焦点找第17段，原话和差值一起核对', () => {
  const s = { ...engineRehearsal(9), id: 'test' }
  const j = createShadow(s.id)
  j.sync(s.records, [])
  const projection = projectStage(s, j, {})
  assert.deepEqual(currentSources({ infinite: { graph: projection.graph } }, s, projection, j.rows), [16])
  const n = edit(s, 16, s.records[16].text.replace('三十', '四十'))
  assert.equal(repairPreview(repairTicket(n, 16), n).metric.deltaLabel, '减少80分钟')
  j.sync(n.records, [])
  assert.deepEqual(currentSources({ infinite: { graph: projection.graph } }, n, projection, j.rows), [])
})
test('模拟重提炼晚到、跨场次及改回相同文字均不能覆盖新版', async () => {
  let s = { ...engineRehearsal(9), id: 'test' }
  const change = (n) => (s = edit(s, 16, '甲馆有' + n + '个座位。'))
  change(40)
  const ticket = repairTicket(s, 16)
  const late = Promise.resolve(ticket).then((t) => repairPreview(t, s))
  change(45)
  assert.equal(await late, null)
  assert.equal(repairPreview(repairTicket(s, 16), s).text, '甲馆有45个座位。')
  change(40)
  assert.equal(freshRepair(ticket, s), false)
  assert.equal(freshRepair(repairTicket(s, 16), { ...s, id: 'other' }), false)
})
for (const writer of ['deepseek', 'qwen', 'excerpt'])
  test(writer + ' 待核对提纲不作为校对后的原话发布', () => {
    const s = {
      id: 'ex',
      writer,
      corrected: writer === 'excerpt',
      records: [{ text: '甲馆有三十个座位。' }],
      outline: [{ label: '座位安排', topicId: 't1', points: ['甲馆有三十个座位'], pointSources: [0] }],
      sources: { 座位安排: [0] },
    }
    const j = createShadow('ex')
    j.sync(s.records, [])
    const n = edit(s, 0, '甲馆有四十个座位。')
    j.sync(n.records, [])
    const p = projectStage(n, j, {})
    assert.equal(n.needsReview, true)
    assert.equal(p.fallback.outline.length, 0)
    assert.equal(repairPreview(repairTicket(n, 0), n, p).text, '甲馆有四十个座位。')
  })
test('私密、撤回、待核对署名、失效投影均禁止发布', () => {
  const s = engineRehearsal(9)
  for (const flag of ['private', 'withdrawn', 'speakerReview', 'partial']) {
    const n = { ...s, records: [{ text: '三十个座位', [flag]: true }] }
    assert.equal(repairPreview(repairTicket(n, 0), n), null)
  }
  assert.equal(repairPreview(repairTicket(s, 0), s, { failed: true }), null)
})

test('同文不同段按讲者私有引用定位，替换后不能沿用旧段号', () => {
  const scene = { kind: 'bars', label: '用时对比' }
  const s = { records: [{ text: '同一句' }, { text: '同一句' }] }
  const frame = { quote: { scene } }
  const origins = new WeakMap([[scene, [s.records[1]]]])
  assert.deepEqual(currentSources(frame, s, null, [], origins), [1])
  s.records[1] = { text: '另一句' }
  assert.deepEqual(currentSources(frame, s, null, [], origins), [])
  assert.equal(JSON.stringify(frame).includes('同一句'), false)
})

test('多来源候选逐条核对署名，不能用一般提纲复核代替，也不依赖本场收音模式', () => {
  const records = ['甲馆可用座位', '南门分批入场'].map((text) => ({ text, speakerReview: 'uncertain' }))
  const live = { records, speech: 'local', needsReview: true, sources: { 入场: [0, 1] } }
  const item = { source: '画布提纲', label: '入场' }
  const review = () => reviewFor(item, live, findCorrections(records))
  assert.equal(review().after, 0)
  delete records[0].speakerReview
  assert.equal(review().after, 1)
  delete records[1].speakerReview
  assert.match(review().reason, /提纲/)
})
