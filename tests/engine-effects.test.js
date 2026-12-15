import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { fastMetric } from '../src/engine/metrics.js'
import { planField } from '../src/engine/plan.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { engineRehearsal } from '../src/topicRehearsal.js'
import { loadEvents } from '../scripts/field-preview/replay-events.mjs'

const final = { speaker: '甲', text: '手机使用时间从120分钟降至114分钟。' }
const correction = { speaker: '甲', text: '更正成116分钟。' }
const item = (graph, id) =>
  graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).find((p) => p.id === id)
const graph = (points, activeId, revision = 1, links = []) => ({
  engineVersion: 2,
  revision,
  activeId,
  links,
  branches: [{ id: 'main', label: '观察', groups: [{ id: 'body', items: points }] }],
})
const subject = {
  id: 'test',
  theme: 'ink',
  title: '现场',
  writer: 'excerpt',
  outline: [],
  records: [],
  sources: {},
}

test('T14 · the actual split utterance gets one verified chart, a later correction replaces it in place', () => {
  const rows = loadEvents().rows.filter((r) => r.event === 'final')
  const i = rows.findIndex((r) => r.text.includes('从120分钟减少了到114分钟'))
  assert.ok(i > 0)
  const metric = fastMetric(rows[i], rows[i - 1])
  assert.equal(metric.label, '平均每天使用手机的时间')
  assert.deepEqual(metric.mark, { kind: 'pair', a: 120, b: 114, unit: '分钟' })
  assert.equal(metric.deltaLabel, '减少6分钟')
  assert.equal(metric.usesPrevious, true)
  const talk = { ...subject, records: [final] }
  const journal = createShadow(talk.id, () => 0)
  journal.sync(talk.records)
  const earlier = projectStage(stageView(talk), journal)
  const plan = planField(earlier.graph)
  const old = item(plan.graph, plan.targetId)
  assert.equal(old.visual, 'pair')
  assert.equal(old.deltaLabel, '减少6分钟')
  talk.records.push(correction)
  journal.sync(talk.records)
  const latest = projectStage(stageView(talk), journal, {}, earlier)
  const next = planField(latest.graph, plan, null, {}, 150)
  assert.equal(next.targetId, old.id)
  assert.equal(next.action, 'update')
  assert.equal(next.nextAt, null)
  const n = item(next.graph, old.id)
  assert.deepEqual(n.mark, { kind: 'pair', a: 120, b: 116, unit: '分钟' })
  assert.equal(n.deltaLabel, '减少4分钟')
  assert.doesNotMatch(JSON.stringify(next.graph), /114|减少6分钟|pending|proof|reason/)
  const lateOutline = {
    ...talk,
    outline: [{ topicId: 't1', label: '旧解释', points: ['手机时长从120分钟降至114分钟'] }],
    sources: { 旧解释: [0] },
  }
  const late = projectStage(stageView(lateOutline), journal, {}, latest)
  assert.doesNotMatch(JSON.stringify(late.graph), /旧解释|114|减少6分钟/)
  assert.equal(item(late.graph, old.id).mark.b, 116)
  // A mark whose text has already changed cannot restore the old delta.
  const stale = graph([{ ...n, mark: old.mark, deltaLabel: old.deltaLabel }], old.id)
  const downgraded = item(planField(stale).graph, old.id)
  assert.equal(downgraded.mark, null)
  assert.equal(downgraded.deltaLabel, undefined)
})

test('T14 · drafts, uncertain context, mixed units and inaccurate deltas downgrade to text', () => {
  const a = fastMetric(final)
  for (const patch of [
    { partial: true },
    { final: false },
    { private: true },
    { speakerReview: '甲' },
    { draft: true },
    { event: 'draft' },
    { kind: 'withdraw' },
  ])
    assert.equal(fastMetric({ ...final, ...patch }), null)
  for (const text of [
    '手机使用时间从120分钟降至1%',
    '手机使用时间从120分钟减少到130分钟',
    '手机使用时间从120分钟上升到114分钟',
    '平均用时从120分钟到114分钟',
    '手机使用时间从约120分钟降至114分钟',
    '假设用时从12分钟降到10分钟',
    '手机使用时间从120分钟降至114分钟了吗？',
    '手机使用时间没有从120分钟降至114分钟',
    '手机使用时间从120分钟降至114分钟。数字不对。',
    '手机使用时间从120分钟降至114分钟，仅仅减少了8分钟。',
    '手机使用时间从120分钟降至114分钟，更正为116分钟',
    '手机使用时间从120分钟降至114分钟左右',
    '手机使用时间从120分钟降至114分钟，尚未核实。',
    '手机使用时间从－120分钟降至114分钟',
    '手机使用时间从120分钟降至114分钟，下降了5%',
    '销量从3件降到2件、成交量从20件到10件',
    '我们并不认为用时从120分钟降到114分钟',
    '手机使用时间从120分钟降到114分钟。数据不属实。',
    '销售量和订单从20件降至10件',
    '从120分钟减少到114分钟',
    '更正为116分钟',
    '完成率102%',
  ])
    assert.equal(fastMetric({ text }), null, text)
  const split = { speaker: '甲', text: '从120分钟减少到114分钟' }
  assert.equal(fastMetric(split, { speaker: '乙', text: '手机使用时间' }), null)
  assert.equal(fastMetric(split, { speaker: '甲', text: '手机使用时间和通话时间' }), null)
  assert.equal(fastMetric(split, { speaker: '甲', text: '手机使用时间，上网时间' }), null)
  assert.equal(fastMetric(split, { speaker: '甲', text: '手机使用时间。' }), null)
  assert.equal(fastMetric({ ...correction, speaker: '乙' }, final, a), null)
  assert.equal(fastMetric(correction, { ...final, text: '补充另一件事' }, a), null)
  assert.equal(fastMetric({ ...correction, order: 4 }, { ...final, order: 1 }, a), null)
  assert.equal(fastMetric({ ...correction, text: '更正成116人' }, final, a), null)
  assert.equal(fastMetric({ ...correction, text: '更正为116' }, final, a).mark.b, 116)
})

test('T14 · reusable series, percentages and durations keep units and fractional precision', () => {
  for (const [text, kind, delta] of [
    ['营业额从3.7万元降到2.6万元', 'pair', '减少1.1万元'],
    ['完工率从68.5%提高到79%', 'pair', '增加10.5个百分点'],
    ['通勤用时以前40分钟，现在35分钟。', 'pair', '减少5分钟'],
    ['完成率65%。', 'percent'],
    ['参观人数：周一30人，周二40人，周三35人。', 'series'],
  ]) {
    const m = fastMetric({ text })
    assert.equal(m?.mark?.kind, kind, text)
    const g = graph([{ ...m, id: 'n' }], 'n')
    g.branches[0].label = m.label
    const p = item(planField(g).graph, 'n')
    assert.equal(p.visual, kind, text)
    assert.equal(p.deltaLabel, delta, text)
    if (kind === 'series')
      assert.deepEqual(
        p.mark.values.map((v) => v.count),
        [30, 40, 35],
      )
  }
})

test('T14 · the rehearsal keeps both spoken units and compares the two durations on one scale', () => {
  const talk = { ...engineRehearsal(9), id: 'rehearsal' }
  const journal = createShadow(talk.id, () => 0)
  journal.sync(talk.records)
  const plan = planField(projectStage(stageView(talk), journal).graph)
  const point = item(plan.graph, plan.targetId)
  assert.equal(point.text, '以前两小时，这次三十分钟')
  assert.deepEqual(point.mark, { kind: 'pair', a: 120, b: 30, unit: '分钟' })
  assert.equal(point.deltaLabel, '减少90分钟')
  assert.equal(fastMetric({ text: '出图时间从2小时减少到30分钟' }).deltaLabel, '减少90分钟')
  for (const text of [
    '以前出图两小时，这次上色三十分钟。',
    '以前光是出第一轮草图就要两小时。这次，三十元就够了。',
    '以前两小时，现在三十分钟。',
    '出图以前两小时，现在可能三十分钟。',
    '出图时间从30分钟减少到1小时',
    '出图时间从两小时减少到三十人。',
  ])
    assert.equal(fastMetric({ text }), null, text)
})

test('M4 · a chronological excerpt resolves its latest visible point before sending the lens', () => {
  const g = graph(
    [
      { id: 'old', text: '前半段' },
      { id: 'latest', text: '后半段' },
    ],
    'main',
  )
  g.branches[0].label = '片段 1'
  assert.equal(planField(g).targetId, 'latest')
})

test('T14 · thirty rapid, independent local commits bypass the ordinary reading wait', () => {
  const rows = []
  let plan
  for (let i = 0; i < 30; i++) {
    const m = fastMetric({ text: '候车时间从120分钟降至' + (113 - i) + '分钟' })
    const id = 'n' + i
    rows.push({ id, text: m.text, mark: m.mark, deltaLabel: m.deltaLabel })
    plan = planField(graph(rows.slice(), id, i + 1), plan, null, {}, i * 40)
    assert.equal(plan.targetId, id)
    assert.equal(item(plan.graph, id).mark.b, 113 - i)
    assert.equal(plan.nextAt, null)
  }
})

test('M4 · the latest cue waits for reading, acknowledgements keep it, a manual crop cancels the queue', () => {
  const [a, b, c, d] = ['先说使用频率', '再说参与人数', '最后是活动成果', '嗯，是的'].map((text, i) => ({
    id: 'p' + i,
    text,
  }))
  const g = graph([a, b, c, d], a.id)
  let p = planField(g)
  const viewport = { focusId: a.id, visibleIds: [a.id, c.id], width: 900, graphRevision: 1, settledAt: 700 }
  p = planField(g, p, viewport, {}, 700)
  assert.equal(p.settledAt, 700)
  p = planField({ ...g, activeId: b.id }, p, viewport, {}, 1100)
  assert.equal(p.pending.id, b.id)
  p = planField({ ...g, activeId: c.id }, p, viewport, {}, 1200)
  assert.equal(p.pending.id, c.id)
  assert.equal(p.effects.art, null)
  assert.ok(p.nextAt >= 3300)
  const ack = { ...g, activeId: d.id }
  p = planField(ack, p, viewport, {}, 1300)
  assert.equal(p.pending.id, c.id)
  const shown = planField(ack, p, viewport, {}, p.nextAt)
  assert.equal(shown.action, 'highlight')
  assert.equal(shown.targetId, c.id)
  assert.equal(shown.pending, null)
  for (const key of ['manual', 'held', 'blackout', 'paused']) {
    const held = planField(g, p, viewport, { [key]: true }, 1700)
    assert.equal(held.pending, null)
    assert.equal(held.effects.art, null)
    const changed = planField({ ...g, activeId: b.id }, held, viewport, { [key]: true }, 1900)
    assert.equal(changed.targetId, a.id)
    const restored = planField({ ...g, activeId: c.id }, changed, viewport, {}, 2100)
    assert.equal(restored.targetId, c.id)
    assert.equal(restored.nextAt, null)
  }
  const retracted = planField(graph([b], b.id, 2), p, null, {}, 1800)
  assert.equal(retracted.targetId, b.id)
  assert.equal(retracted.pending, null)
  assert.doesNotMatch(JSON.stringify(retracted.graph), /活动成果|使用频率/)
})

test('M4 · verified relations change local HTML labels while retaining ids, edges and safe public fields', () => {
  const points = [
    { id: 'a', text: '样本检验', role: 'observation' },
    { id: 'b', text: '延长开放', role: 'claim' },
    { id: 'c', text: '走访居民' },
    { id: 'd', text: '拟定方案' },
    { id: 'e', text: '实施方案' },
    { id: 'f', text: '有其他证据吗？', role: 'question' },
  ]
  const edges = [
    ['a', 'b', 'support'],
    ['c', 'b', 'rebut'],
    ['d', 'e', 'progress'],
  ].map(([from, to, kind]) => ({ from, to, kind }))
  const input = graph(points, 'b', 4, edges)
  const p = planField(input)
  assert.deepEqual(p.companions, ['c', 'a'])
  assert.equal(item(p.graph, 'a').visual, 'evidence')
  assert.equal(item(p.graph, 'c').visual, 'compare')
  assert.equal(item(p.graph, 'd').visualLabel, '前一步')
  assert.equal(item(p.graph, 'e').visualLabel, '后一步')
  assert.equal(item(p.graph, 'f').visualLabel, '问题')
  assert.equal(p.graph.links, input.links)
  assert.equal(item(input, 'c').visual, undefined)
  assert.ok(p.ranked.some((c) => c.kind === 'hold'))
  assert.equal(planField({ ...input, engineVersion: 1 }).effects.art, undefined)
})
