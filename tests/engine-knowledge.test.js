import test from 'node:test'
import assert from 'node:assert/strict'
import { loadEvents } from '../scripts/field-preview/replay-events.mjs'
import { engineRehearsal } from '../src/topicRehearsal.js'
import { createJournal } from '../src/engine/events.js'
import { buildKnowledge, knowledgeStats } from '../src/engine/graph.js'
import { validateProposals } from '../src/engine/proposals.js'
import { evidenceIndex, validRef, refFor } from '../src/engine/evidence.js'
import { rankTopic } from '../src/meetingGraph.js'

const row = (i, text, speaker = '主持人', revision = 1) => ({
  sourceId: 'r' + i,
  revision,
  speaker,
  text,
  beginMs: (i - 1) * 1000,
  endMs: i * 1000,
})
const topicsOf = (...names) => names.map((label, i) => ({ id: 't' + (i + 1), label, refs: [] }))
const node = (s, id) => s.nodes.find((n) => n.id === id)
const triples = (s) => s.edges.map((e) => [e.kind, e.from, e.to])
const stateOf = ({ changed, ...state }) => state

test('T03 · real staircase episode waits, updates the original ids, and loses its explanation on withdrawal', () => {
  const j = createJournal('talk')
  const topics = topicsOf('挑战周', '注意力成为商品')
  let state
  for (const r of loadEvents().rows.filter((r) => r.event === 'final')) {
    const sourceId = 'r' + r.id
    assert.equal(
      j.accept({
        sessionId: 'talk',
        sourceId,
        revision: 1,
        eventId: sourceId,
        kind: 'final',
        text: r.text,
        topics,
      }),
      'accepted',
    )
    if (r.id === 64 || r.id === 65) {
      topics[1].refs.push(sourceId)
      ;(topics[1].points ||= []).push({ id: 'p' + r.id, text: r.text, refs: [sourceId] })
    }
    state = buildKnowledge({ rows: j.rows, topics }, state)
    if (r.id < 64) assert.equal(node(state, 'p64'), undefined)
    else {
      const owner = node(state, 'p64').owner
      assert.equal(owner, 'case:r62')
      assert.equal(node(state, owner).label, r.id < 66 ? '案例待核' : '创造力')
      assert.equal(node(state, owner).status, r.id < 66 ? 'pending' : 'confirmed')
      assert.equal(node(state, 't2').refs.length, 0)
      if (r.id >= 66)
        assert.deepEqual(
          state.edges.map((e) => e.requires.map((r) => r.sourceId)),
          [
            ['r62', 'r66'],
            ['r62', 'r66'],
          ],
        )
    }
  }
  j.accept({ sessionId: 'talk', sourceId: 'r66', revision: 2, eventId: 'remove', kind: 'withdraw' })
  const undone = buildKnowledge({ rows: j.rows, topics }, state)
  assert.equal(node(undone, node(undone, 'p65').owner).label, '案例待核')
  assert.equal(undone.edges.length, 0)
})

function setup() {
  const { records, outline, sources } = engineRehearsal(5)
  const rows = records.map((r, i) => row(i + 1, r.text))
  const topics = outline.map(({ topicId: id, label, points }) => ({
    id,
    label,
    refs: sources[label].map((i) => 'r' + (i + 1)),
    points: points.map((text, i) => ({
      id: id + 'p' + i,
      text,
      refs: sources[label].map((i) => 'r' + (i + 1)),
    })),
  }))
  return { rows, topics }
}

test('T05 · explicit emphasis focuses, independent measures promote, grouping and rollback leave the other five untouched', () => {
  const { topics, rows } = setup()
  const state = buildKnowledge({ topics, rows: rows.slice(0, 8) })
  assert.equal(state.nodes.filter((n) => !n.owner).length, 8)
  assert.deepEqual(state.edges, [])
  const first = buildKnowledge({ topics, rows: rows.slice(0, 9) }, state)
  const goal = first.activeId
  assert.equal(node(first, goal).label, '安全离场')
  assert.equal(node(first, goal).core, false)
  assert.deepEqual(first.groups, [])
  const second = buildKnowledge({ topics, rows: rows.slice(0, 10) }, first)
  assert.equal(node(second, goal).core, true)
  assert.equal(
    node(second, goal).score,
    rankTopic({ explicit: true, links: 3, decision: false, count: 2, seconds: 2, age: 0 }),
  )
  assert.deepEqual(
    triples(second),
    ['t6', 't7', 't8'].map((id) => ['purpose', id, goal]),
  )
  assert.deepEqual(second.groups, [])
  for (const last of [rows[10], row(11, '把这三项统一归到安全离场。')]) {
    const input = [...rows.slice(0, 10), last]
    const grouped = buildKnowledge({ topics, rows: input }, second)
    assert.deepEqual(
      grouped.groups.map((g) => [g.parent, g.children]),
      [[goal, ['t6', 't7', 't8']]],
    )
    const undo = buildKnowledge({ topics, rows: [...input, row(12, '先不合并，只保留关联。')] }, grouped)
    assert.deepEqual(undo.groups, [])
    assert.deepEqual(triples(undo), triples(second))
    assert.deepEqual(
      undo.nodes.map((n) => n.id),
      second.nodes.map((n) => n.id),
    )
  }
})

test('T05 · ambiguous count, hidden break, new speaker attribution and corrections cannot regroup unrelated topics', () => {
  const { topics, rows } = setup()
  const before = rows.slice(0, 10)
  for (const last of [
    [row(11, '把这两项统一归到安全离场。')],
    [row(11, '他说：“把这三项统一归到安全离场。”')],
    [row(11, '把这三项统一归到安全离场吗？')],
    [row(11, '请保密。'), row(12, '把这三项统一归到安全离场。')],
    [row(11, '另外讲讲预算。'), row(12, '把这三项统一归到安全离场。')],
  ])
    assert.deepEqual(buildKnowledge({ topics, rows: before.concat(last) }).groups, [])
  const hiddenGap = before
    .map((r, i) => ({ ...r, order: i }))
    .concat({ ...row(12, '把这三项统一归到安全离场。'), order: 11 })
  assert.deepEqual(buildKnowledge({ topics, rows: hiddenGap }).groups, [])
  const withdraw = '刚才说错了，我收回安全离场这个目标。'
  const a = buildKnowledge({ topics, rows: [...rows, row(12, withdraw, '旁听者')] })
  assert.equal(a.edges.length, 3)
  const b = buildKnowledge({ topics, rows: [...rows, row(12, withdraw)] }, a)
  assert.ok(!b.nodes.some((n) => n.label === '安全离场'))
  assert.deepEqual([b.edges, b.groups], [[], []])
  const independent = buildKnowledge(
    { topics, rows: [...rows, row(12, rows[8].text, '乙'), row(13, withdraw)] },
    b,
  )
  assert.equal(independent.nodes.filter((n) => n.label === '安全离场').length, 1)
  assert.deepEqual(independent.edges, [])
})

test('T06 · independent support and rebuttal survive one speaker’s withdrawal without double counting', () => {
  const topics = topicsOf('测试数据', '延长营业', '访谈结果')
  const rows = [
    row(1, '测试数据支持延长营业。', '甲'),
    row(2, '测试数据支持延长营业。', '乙'),
    row(3, '访谈结果反驳延长营业。', '丙'),
  ]
  const full = buildKnowledge({ rows, topics })
  assert.deepEqual(triples(full), [
    ['support', 't1', 't2'],
    ['rebut', 't3', 't2'],
  ])
  assert.deepEqual(
    full.edges[0].refs.map((r) => r.sourceId),
    ['r1', 'r2'],
  )
  const second = buildKnowledge({ rows: rows.slice(1), topics }, full)
  assert.deepEqual(triples(second), triples(full))
  assert.deepEqual(
    second.edges[0].refs.map((r) => r.sourceId),
    ['r2'],
  )
  const third = buildKnowledge({ rows: rows.slice(2), topics }, second)
  assert.deepEqual(triples(third), [['rebut', 't3', 't2']])
  const partial = buildKnowledge({ rows: rows.concat(row(4, '我撤回刚才的支持。', '甲')), topics }, full)
  assert.deepEqual(partial.edges, second.edges)
  const personal = [
    row(1, '我支持延长营业。', '甲'),
    row(2, '我也支持延长营业。', '乙'),
    row(3, '我反对延长营业。', '丙'),
  ]
  const replies = buildKnowledge({ rows: personal, topics })
  assert.deepEqual(
    replies.edges.map((e) => e.kind),
    ['support', 'support', 'rebut'],
  )
  assert.equal(new Set(replies.edges.map((e) => e.from)).size, 3)
})

test('T07 · separate same-name headings, heading and identical point, renaming, cross references, aliases and cycles', () => {
  const topics = topicsOf('甲区', '乙区', '丙区', '甲区')
  topics[0].points = [{ id: 'point', text: '甲区', refs: [] }]
  const rows = [row(1, '甲区包含乙区。'), row(2, '乙区包含丙区。'), row(3, '丙区包含甲区。')]
  const ambiguous = buildKnowledge({ rows, topics })
  assert.equal(ambiguous.nodes.length, 5)
  assert.deepEqual(triples(ambiguous), [['contains', 't2', 't3']])
  const actions = [
    { op: 'merge', from: 't4', to: 't1' },
    { op: 'rename', target: 't1', label: '展览区' },
  ]
  const grouping = buildKnowledge({ rows, topics, actions }, ambiguous)
  assert.deepEqual(grouping.aliases, { t4: 't1' })
  assert.equal(node(grouping, 't1').label, '展览区')
  assert.equal(node(grouping, 'point').owner, 't1')
  assert.deepEqual(triples(grouping), [
    ['contains', 't1', 't2'],
    ['contains', 't2', 't3'],
  ])
  assert.deepEqual(grouping.rejected, [{ reason: 'cycle' }])
  const related = buildKnowledge({ rows: [...rows, row(4, '展览区与丙区相关。')], topics, actions }, grouping)
  assert.equal(related.nodes.length, grouping.nodes.length)
  assert.deepEqual(triples(related).at(-1), ['related', 't1', 't3'])
})

test('T07 · input order and explicit connectives determine direction and valid parallel or feedback relationships', () => {
  const topics = topicsOf('散场', '拥堵', '降雨', '夜班')
  const examples = [
    ['散场导致拥堵。', 'cause'],
    ['拥堵是因为散场。', 'cause'],
    ['如果散场，那么拥堵。', 'condition'],
    ['拥堵取决于散场。', 'condition'],
    ['散场是拥堵的必要条件。', 'condition'],
    ['先散场，再拥堵。', 'progress'],
    ['散场和拥堵并列。', 'parallel'],
    ['与拥堵相比，散场更早。', 'compare'],
    ['散场是拥堵的一个例子。', 'example'],
    ['拥堵属于散场。', 'contains'],
    ['为了拥堵，我们要散场。', 'purpose'],
    ['散场与拥堵相关。', 'related'],
  ]
  for (const [text, kind] of examples) {
    const result = buildKnowledge({ rows: [row(1, text)], topics })
    assert.deepEqual(triples(result), [[kind, 't1', 't2']], text)
  }
  const feedback = buildKnowledge({ rows: [row(1, '散场导致拥堵。拥堵导致散场。')], topics })
  assert.equal(feedback.edges.length, 2)
  const many = buildKnowledge({ rows: [row(1, '散场和降雨都支持拥堵与夜班。')], topics })
  assert.deepEqual(triples(many), [
    ['support', 't1', 't2'],
    ['support', 't1', 't4'],
    ['support', 't3', 't2'],
    ['support', 't3', 't4'],
  ])
  for (const text of [
    '散场。拥堵。',
    '散场与拥堵。',
    '散场可能导致拥堵。',
    '散场没有导致拥堵。',
    '他建议散场导致拥堵。',
    '如果散场导致拥堵怎么办？',
    '散场和交通管制是为了拥堵。',
  ]) {
    assert.deepEqual(buildKnowledge({ rows: [row(1, text)], topics }).edges, [], text)
  }
})

test('T07 · a verbatim point cannot obscure the two names in the sentence it is quoting', () => {
  const topics = topicsOf('开灯', '耗电', '现场记录')
  const text = '开灯导致耗电'
  topics[2].points = [{ id: 'quote', text, refs: ['r1'] }]
  const s = buildKnowledge({ topics, rows: [row(1, text)] })
  assert.deepEqual(triples(s), [['cause', 't1', 't2']])
  assert.equal(node(s, 'quote').owner, 't3')
})

test('T07 · a suggestion remains pending, approval and veto are tied to the cited evidence, never to retry count', () => {
  const topics = topicsOf('步道', '人流')
  const rows = [row(1, '步道，人流。')]
  const p = { op: 'cause', from: 't1', to: 't2', ref: 'r1', rev: 1, quote: rows[0].text }
  const proposals = [p, p]
  const candidate = buildKnowledge({ rows, topics, proposals })
  assert.equal(candidate.edges.length, 0)
  assert.equal(candidate.pending.length, 1)
  const { id, refs } = candidate.pending[0]
  const actions = [{ op: 'confirm', id, refs }]
  const manual = buildKnowledge({ rows, topics, actions, proposals }, candidate)
  assert.equal(manual.edges[0].method, 'manual')
  actions.push({ op: 'reject', id, refs })
  const veto = buildKnowledge(
    { rows, topics, actions, proposals: proposals.concat({ ...p, quote: '步道，人流' }) },
    manual,
  )
  assert.deepEqual([veto.edges, veto.pending], [[], []])
  const addition = buildKnowledge(
    { rows: rows.concat(row(2, '步道导致人流。')), topics, actions, proposals },
    veto,
  )
  assert.deepEqual(
    addition.edges[0].refs.map((r) => r.sourceId),
    ['r2'],
  )
  const corrected = buildKnowledge(
    { rows: [row(1, '步道并不导致人流。', '主持人', 2)], topics, actions, proposals },
    addition,
  )
  assert.deepEqual([corrected.edges, corrected.pending], [[], []])
  assert.ok(corrected.rejected.some((r) => r.reason === 'version'))
})

test('T07 · validate exact UTF-16 quotes, request membership, fresh dependencies and forbidden fields before interpretation', () => {
  const topics = topicsOf('雨水', '拥堵')
  const rows = [row(1, '雨水。'), row(2, '🎤雨水导致拥堵。'), row(3, '拥堵，拥堵。')]
  const context = { rows, ids: topics.map((t) => t.id), baseVersion: 1, expectedVersion: 1 }
  const valid = {
    op: 'cause',
    from: 't1',
    to: 't2',
    ref: 'r2',
    rev: 1,
    quote: '雨水导致拥堵',
    start: 2,
    end: 8,
    requires: ['r1@1'],
  }
  assert.deepEqual(validateProposals([valid, valid], context), { accepted: [valid], rejected: [] })
  const illegal = [
    { ...valid, quote: '导致' },
    { ...valid, start: 3 },
    { ...valid, rev: 2 },
    { ...valid, from: 't3' },
    { ...valid, to: 't1' },
    { ...valid, requires: ['r1@2'] },
    { ...valid, x: 5 },
    { ...valid, html: '<b>' },
    { ...valid, url: 'https://example.org' },
    { ...valid, op: 'transfer' },
    { op: 'resume', target: 't2', ref: 'r3', rev: 1, quote: '拥堵' },
    null,
    'bad',
  ]
  assert.equal(validateProposals(illegal, context).accepted.length, 0)
  assert.equal(validateProposals([valid], { ...context, baseVersion: 2 }).accepted.length, 0)
  const index = evidenceIndex(rows)
  assert.ok(!validRef(refFor(rows[1], 1, 8), index))
  assert.ok(!validRef(refFor(rows[1], 0, 1), index))
  const refused = buildKnowledge({
    topics,
    rows,
    proposals: [
      { ...valid, from: 't2', to: 't1' },
      { ...valid, op: 'progress' },
    ],
  })
  assert.deepEqual(triples(refused), [['cause', 't1', 't2']])
  assert.ok(refused.rejected.every((r) => r.reason === 'direction_or_kind'))
  const unasserted = buildKnowledge({
    topics,
    rows: [row(2, '雨水可能导致拥堵。')],
    proposals: [{ ...valid, quote: '雨水可能导致拥堵', start: 0, end: 8, requires: [] }],
  })
  assert.equal(unasserted.rejected[0].reason, 'unasserted')
})

test('T18 · replay and incremental cache agree on new speech, rename, correction and removal across a long meeting', () => {
  const rows = Array.from({ length: 320 }, (_, i) => row(i + 1, '议程' + (1000 + i) + '。'))
  const topics = topicsOf(...rows.map((r) => r.text.slice(0, -1)))
  const first = buildKnowledge({ topics, rows })
  rows.push(row(321, '议程1302导致议程1307。'))
  const second = buildKnowledge({ topics, rows }, first)
  assert.equal(knowledgeStats(second).reparsed, 1)
  assert.ok(knowledgeStats(second).affected < 15)
  assert.equal(triples(second).length, 1)
  assert.strictEqual(node(second, 't1'), node(first, 't1'))
  assert.deepEqual(stateOf(second), stateOf(buildKnowledge({ topics, rows })))
  rows[320] = row(321, '议程1302不导致议程1307。', '主持人', 2)
  const corrected = buildKnowledge({ topics, rows }, second)
  assert.equal(knowledgeStats(corrected).reparsed, 1)
  assert.deepEqual(corrected.edges, [])
  const prior = buildKnowledge({ topics, rows }, corrected)
  assert.equal(knowledgeStats(prior).reparsed, 0)
  assert.deepEqual(prior.changed, [])
  topics[0] = { ...topics[0], label: '议程1013' }
  rows.splice(5, 1)
  const last = buildKnowledge({ topics, rows }, prior)
  assert.deepEqual(stateOf(last), stateOf(buildKnowledge({ topics, rows })))
  assert.ok(knowledgeStats(last).reparsed <= 5)
})

test('T05 · temporary emphasis alone expires, persistent goals and a selected subject survive', () => {
  const { topics, rows } = setup()
  const early = rows.slice(0, 10)
  const opening = buildKnowledge({ topics, rows: early })
  const target = opening.activeId
  const later = early.concat(Array.from({ length: 10 }, (_, i) => row(11 + i, '另外讨论换场。')))
  const before = buildKnowledge({ topics, rows: later, now: 24999 }, opening)
  assert.ok(node(before, target).core)
  assert.equal(node(buildKnowledge({ topics, rows: later, now: 25000 }, before), target).core, false)
  for (const opts of [
    { activeId: target },
    { protectedIds: [target] },
    { actions: [{ op: 'pin', target }] },
  ]) {
    const retained = buildKnowledge({ topics, rows: later, now: 50000, ...opts })
    assert.equal(node(retained, target).core, true)
  }
  assert.equal(node(buildKnowledge({ topics, rows: later.slice(0, -2), now: 60000 }), target).core, true)
  const revisit = buildKnowledge({ topics, rows: later.concat(row(21, '再次讨论安全离场。')), now: 21000 })
  assert.ok(node(revisit, target).score > node(before, target).score)
})

test('T07 · withdrawal of one source cannot cancel a veto attached to a different source', () => {
  const topics = topicsOf('交通', '延误')
  const rows = [row(1, '交通导致延误。'), row(2, '交通导致延误。')]
  const { id, refs } = buildKnowledge({ topics, rows }).edges[0]
  const out = buildKnowledge({ topics, rows: rows.slice(1), actions: [{ op: 'reject', id, refs }] })
  assert.deepEqual(out.edges, [])
  assert.equal(out.rejected[0].reason, 'stale_decision')
})

test('T07 · skip a masked origin and redact its explanation without restoring the contradicted attachment', () => {
  const topics = topicsOf('观众', '交通')
  const journal = createJournal('h')
  const lines = ['回到观众，我们谈阅读体验。', '举个例子。', '看不清字。', '所以阅读体验和光线有关。']
  for (const [i, text] of lines.entries())
    journal.accept({ ...row(i + 1, text), eventId: 'e' + i, sessionId: 'h', topics, kind: 'final' })
  topics[1].points = [{ id: 'p3', text: '看不清字', refs: ['r3'] }]
  const out = buildKnowledge({ topics, rows: journal.rows.slice(1) })
  assert.equal(node(out, node(out, 'p3').owner).label, '案例待核')
  assert.deepEqual(out.edges, [])
  assert.ok(out.nodes.every((n) => n.refs.every((r) => r.sourceId !== 'r1')))
})

test('T06 · a speaker retracts only the support in a multi-assertion utterance, even on a provider retry', () => {
  const topics = topicsOf('测评', '分流', '排队', '扩容')
  const rows = [row(1, '测评支持分流。排队反驳扩容。', '甲'), row(2, '我撤回对分流的支持。', '甲')]
  const proposals = [{ op: 'support', from: 't1', to: 't2', ref: 'r1', rev: 1, quote: '测评支持分流。' }]
  const graph = buildKnowledge({ rows, topics, proposals })
  assert.deepEqual(triples(graph), [['rebut', 't3', 't4']])
  assert.deepEqual(graph.pending, [])
  assert.equal(graph.rejected[0].reason, 'withdrawn')
})

test('T07 · a secondary quote, a conditional premise and a word fragment cannot imply an assertion', () => {
  const topics = topicsOf('排队', '拥堵', 'AI')
  for (const text of [
    '他说：“请听我解释。排队导致拥堵。你明白了吗？”',
    '如果排队支持拥堵，则重新调查。',
    'AIGC导致拥堵。',
  ]) {
    assert.deepEqual(buildKnowledge({ rows: [row(1, text)], topics }).edges, [], text)
  }
  const context = { rows: [row(1, '等待缩短到 114 分钟，降低 1.6%。')], ids: ['t1', 't2'] }
  const testQuote = (quote) =>
    validateProposals([{ ref: 'r1', rev: 1, op: 'support', from: 't1', to: 't2', quote }], context)
  for (const quote of ['14 分钟', '114', '1.6', '6%'])
    assert.equal(testQuote(quote).rejected[0].reason, 'quantity')
  assert.equal(testQuote('114 分钟').accepted.length, 1)
})

test('T05 · extended discussion promotes independent themes, keeps ownership and forgets retracted duration', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ...row(i + 1, (i % 2 ? '灯光调试' : '公交换乘') + '的第' + (i + 1) + '种办法。'),
    beginMs: i * 12000,
    endMs: i * 12000 + 12000,
  }))
  const topics = ['公交换乘', '灯光调试'].map((label, n) => ({
    id: 't' + n,
    label,
    points: rows
      .filter((_, i) => i % 2 === n)
      .map((r, i) => ({ id: n + 'p' + i, text: r.text, refs: [r.sourceId] })),
  }))
  const run = (input, previous) => buildKnowledge({ topics, now: 120000, rows, ...input }, previous)
  const before = run({ rows: rows.slice(0, -1) })
  assert.equal(node(before, 't1').core, false)
  const full = run({}, before)
  for (const id of ['t0', 't1']) {
    assert.equal(node(full, id).core, true)
    assert.equal(node(full, id).coverage.ms, 60000)
  }
  assert.deepEqual(full.edges, [])
  assert.deepEqual(full.groups, [])
  for (const change of [
    { withdrawn: true },
    { draft: true },
    { private: true },
    { text: rows[0].text },
    { beginMs: 0, endMs: 12000 },
  ]) {
    const edited = rows.map((r, i) => (i === 8 ? { ...r, ...change } : r))
    const after = run({ rows: edited }, full)
    assert.equal(node(after, 't0').core, false)
    assert.equal(node(after, 't1').core, true)
    assert.deepEqual(stateOf(after), stateOf(run({ rows: edited })))
  }
  const uncited = topics.map((t) => ({ ...t, label: '另一个内容' }))
  assert.equal(node(run({ topics: uncited }), 't0').core, false)
  const many = topics.map((t) => ({ ...t, points: t.points.map((p) => ({ ...p, refs: ['r1'] })) }))
  assert.equal(node(run({ topics: many }), 't0').core, false)
  const later = run(
    { rows: rows.concat(Array.from({ length: 6 }, (_, i) => row(11 + i, '介绍新议程。'))), now: 200000 },
    full,
  )
  assert.equal(node(later, 't1').core, false)
  assert.ok(node(later, 't1').coverage)
})
test('T05 · a return across other turns can promote a shorter topic, without counting duplicate rows', () => {
  const rows = Array.from({ length: 7 }, (_, i) => ({
    ...row(i + 1, [2, 3].includes(i) ? '临时休息。' : '设备维护的第' + i + '项准备。'),
    beginMs: i * 8000,
    endMs: i * 8000 + 8000,
  }))
  const topic = {
    id: 't',
    label: '设备维护',
    points: rows
      .filter((_, i) => ![2, 3].includes(i))
      .map((r) => ({ id: 'p' + r.sourceId, text: r.text, refs: [r.sourceId] })),
  }
  const result = buildKnowledge({ rows, topics: [topic], now: 56000 })
  assert.equal(node(result, 't').coverage.returns, 1)
  assert.equal(node(result, 't').core, true)
  const continuous = buildKnowledge({
    rows: rows.filter((_, i) => ![2, 3].includes(i)),
    topics: [topic],
    now: 56000,
  })
  assert.equal(node(continuous, 't').core, false)
})
