import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage, bindProposals } from '../src/engine/project.js'
import { publicationRights, revoked, publisher, subscriber, leaseMs } from '../src/engine/publication.js'
import { engineRehearsal } from '../src/topicRehearsal.js'
import { stageView } from '../src/editorial.js'
import { fieldProposals } from '../server/fieldProposals.js'
import { commonReferences } from '../src/engine/references.js'
import { fieldFrame } from '../scripts/realtime-speech/field.mjs'

test('T12/14 · recording and presenter both forget withdrawn and corrected facts, even with stale writer points', () => {
  const journal = createShadow('recording')
  const lines = [
    '观看时长从120分钟降到114分钟。',
    '更正成116分钟。',
    '撤回上一句。',
    '保留现场的入口说明。',
    '草稿不可见。',
  ]
  const state = { title: '114分钟', branches: [{ id: 'b1', label: '活动说明', points: [] }], sources: {} }
  let frame
  for (const [i, text] of lines.entries()) {
    const id = i + 1
    journal.record({ event: 'final', id, text, private: id === 5 })
    state.sources[id] = text
    state.branches[0].points.push({ key: id, id: 'p' + id, text })
    frame = fieldFrame(state, journal, frame)
    if (i === 1) {
      assert.doesNotMatch(JSON.stringify(frame.graph), /114/)
      assert.match(JSON.stringify(frame.graph), /116/)
    }
  }
  assert.doesNotMatch(JSON.stringify(frame.graph), /114|116|撤回|草稿不可见/)
  assert.match(JSON.stringify(frame.graph), /入口说明/)
})

test('T05 · live presenter forwards purposes first, regroups only after explicit instruction and can undo', () => {
  const journal = createShadow('market')
  let projection
  const display = (i) => {
    const live = { ...engineRehearsal(i), id: 'market' }
    const records = live.records
    journal.sync(records)
    projection = projectStage(stageView(live), journal, {}, projection)
    return projection.graph
  }
  const initial = display(2)
  assert.equal(initial.branches.length, 8)
  const first = new Map(initial.branches.map((b) => [b.label, b.id]))
  assert.equal(display(3).links.length, 0)
  const shared = display(4)
  assert.equal(shared.branches.length, 9)
  const exit = shared.branches.find((b) => b.label === '安全离场')
  assert.ok(exit.core)
  assert.equal(shared.links.filter((l) => l.kind === 'purpose' && l.to === exit.id).length, 3)
  const grouped = display(5)
  assert.equal(grouped.branches.length, 6)
  const moved = grouped.branches.find((b) => b.id === exit.id).groups.filter((g) => g.label)
  assert.equal(moved.length, 3)
  assert.ok(moved.every((g) => g.id === first.get(g.label)))
  const restored = display(4)
  assert.equal(restored.branches.length, 9)
  assert.equal(restored.links.length, 3)
  assert.doesNotMatch(JSON.stringify(restored), /sourceId|原话|speaker|requires|prompt|r10|topicId/)
})
test('T12 · replayed content, wrong lease, old view, view during black and stale heartbeat rejected', () => {
  let now = 1
  const send = publisher(),
    receiver = subscriber('audience1', () => now)
  send.connect('audience1')
  const show = () => send.issue({ type: 'show', data: { infinite: { graph: {} } } })
  const old = show()
  assert.ok(receiver.accept(old))
  const oldView = send.issue({ type: 'canvas-view', data: { focusId: 'v2' } })
  assert.ok(receiver.accept(show()))
  assert.equal(receiver.accept(oldView), false)
  assert.ok(receiver.accept(send.issue({ type: 'show', data: { blackout: true } })))
  assert.equal(receiver.accept(old), false)
  assert.equal(receiver.accept(send.issue({ type: 'canvas-view', data: { focusId: 'v3' } })), false)
  now += leaseMs + 1
  assert.ok(receiver.expired())
  assert.equal(receiver.accept(send.issue({ type: 'pulse' })), false)
  receiver.renew('audience2')
  assert.equal(receiver.accept(show()), false)
  send.connect('audience2')
  assert.ok(receiver.accept(show()))
})
test('T12/14 · withdrawal overrides held frames, private text and previous photos, no resurrection after a late draft', () => {
  const s = createShadow('test')
  const live = { id: 'test', title: '活动', records: [], outline: [], sources: {}, writer: 'deepseek' }
  const append = (text) => {
    live.records.push({ text })
    s.sync(live.records)
    return projectStage(live, s)
  }
  const read = (out) => publicationRights(live, out, s.rows, false)
  const original = append('观看时长从120分钟降到114分钟。')
  const before = read(original)
  const revised = append('更正成116分钟。')
  assert.ok(revoked(before, read(revised)))
  assert.equal(revised.graph.activeId, original.graph.activeId)
  assert.match(JSON.stringify(revised.graph), /减少4分钟/)
  live.outline = [{ topicId: 't1', label: '观看时长', points: ['114分钟'] }]
  live.sources = { 观看时长: [0] }
  live.photos = { 观看时长: { src: 'data:image/webp;base64,b2xk' } }
  assert.doesNotMatch(JSON.stringify(projectStage(live, s).graph), /114|b2xk/)
  assert.doesNotMatch(JSON.stringify(append('撤回上一句。').graph), /114|116|b2xk/)
  live.outline.push({ topicId: 't2', label: '隐去', points: ['未发布的结论'] })
  live.sources.隐去 = [3]
  const restricted = append('仅供内部，保密。')
  assert.doesNotMatch(JSON.stringify(restricted.graph), /保密|隐去|未发布/)
  assert.doesNotMatch(JSON.stringify(restricted.fallback.outline), /已撤回|观看时长|未发布/)
  assert.ok(revoked(read(restricted), publicationRights(live, restricted, s.rows, true)))
})
test('T04 · proposal uses only turns actually sent, drops invented ids and a late revision', () => {
  const s = createShadow('t'),
    records = [{ text: '开场。' }, { text: '散场时间是为了安全离场。' }]
  s.sync(records)
  const context = {
    turns: [{ ref: 1, text: records[1].text }],
    topicIndex: [
      { id: 't1', label: '散场时间' },
      { id: 't2', label: '安全离场' },
    ],
  }
  const proposal = { ref: 1, quote: records[1].text, op: 'purpose', from: 't1', to: 't2' }
  const accepted = fieldProposals([proposal, { ...proposal, ref: 0 }, { ...proposal, to: 't3' }], context)
  assert.deepEqual(accepted, [proposal])
  const ticket = s.batch([1])
  assert.equal(bindProposals(accepted, context, s, ticket)[0].ref, 'r2')
  s.sync([records[0], { text: '撤回。' }])
  assert.deepEqual(bindProposals(accepted, context, s, ticket), [])
})
test('Exact common references are navigation only and require two distinct literal sources', () => {
  const journal = createShadow('titles')
  journal.sync([{ text: '科学编辑的工作。' }, { text: '我也想聊聊科学编辑的成长。' }])
  const nodes = ['科学编辑工作', '科学编辑成长'].map((label, i) => ({
    label,
    role: 'topic',
    id: 't' + i,
    status: 'confirmed',
    refs: [{ sourceId: 'r' + (i + 1) }],
  }))
  const [link] = commonReferences(nodes, [], journal.rows)
  assert.equal(link.label, '同谈·科学编辑')
  assert.deepEqual(
    commonReferences(nodes, [], journal.rows, [{ op: 'reject', id: link.id, refs: link.refs }]),
    [],
  )
  assert.deepEqual(commonReferences(nodes, [], journal.rows.slice(0, 1)), [])
  assert.deepEqual(commonReferences(nodes, [{ from: 't0', to: 't1' }], journal.rows), [])
})
test('T18 · replaying with a cold cache keeps the same active point on an unchanged frame', () => {
  const s = createShadow('meeting')
  const live = {
    id: 'meeting',
    records: [{ text: '服务台设在入口。' }, { text: '更新了出口。' }],
    title: '场地',
    outline: [
      { topicId: 't1', label: '出口', points: ['更新了出口。'] },
      { topicId: 't2', label: '入口', points: ['服务台设在入口。'] },
    ],
    sources: { 出口: [1], 入口: [0] },
  }
  s.sync(live.records)
  const cold = projectStage(live, s)
  const warm = projectStage(live, s, {}, cold)
  assert.equal(cold.knowledge.activeId, 'p:r2:1')
  assert.equal(warm.knowledge.activeId, cold.knowledge.activeId)
  assert.equal(warm.graph, cold.graph)
})

test('不同标题下两条独立发言的共同词组只能作为导航，不能代替语义关系', () => {
  const a = createShadow('discourse')
  a.sync([{ text: '公众参与关乎城市的未来。' }, { text: '让公众参与规划。' }])
  const nodes = ['公众参与很重要', '鼓励公众参与'].map((label, i) => ({
    label,
    id: 'p' + i,
    owner: 'o' + i,
    status: 'confirmed',
    role: 'claim',
    refs: [{ sourceId: 'r' + (i + 1), revision: 1, start: 0, end: a.rows[i].text.length }],
  }))
  const [link] = commonReferences(nodes, [], a.rows)
  assert.equal(link.label, '同谈·公众参与')
  assert.equal(link.kind, 'reference')
  assert.deepEqual(commonReferences(nodes, [], a.rows, [{ op: 'reject', id: link.id, refs: link.refs }]), [])
  assert.deepEqual(commonReferences(nodes, [{ from: 'p0', to: 'p1' }], a.rows), [])
  for (const patch of [
    { private: true },
    { withdrawn: true },
    { revision: 3 },
    { draft: true },
    { text: '介绍别的公共服务。' },
  ])
    assert.deepEqual(commonReferences(nodes, [], [a.rows[0], { ...a.rows[1], ...patch }]), [])
})
