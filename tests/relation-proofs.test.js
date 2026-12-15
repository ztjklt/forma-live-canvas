import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordRoute } from '../src/engine/threads.js'
import { relationWindow, relationSchedule, bindRelationWindow } from '../src/engine/relationWindows.js'
import { proofRecord, evaluateProof } from '../src/engine/relationProofs.js'
import { snapshotFor } from '../src/engine/storage.js'
import { readArrangement } from '../src/engine/arrangementStorage.js'
import { canvasData } from '../src/sessions.js'
import { relationContext } from '../server/relationReview.js'
import { planField } from '../src/engine/plan.js'

function meeting() {
  const s = {
    id: 'audit',
    threadMode: true,
    title: '工厂周会',
    records: [],
    theme: 'ink',
    sources: {},
    outline: [],
    photos: {},
  }
  const shadow = createShadow(s.id)
  let prev
  function render() {
    shadow.sync(s.records)
    return (prev = projectStage(stageView(s), shadow, {}, prev))
  }
  for (const [label, text, owner] of [
    ['运输计划', '调整轮班可以降低等待时间。', 'new'],
    ['值班人员', '安排两位负责人轮流值班。', 't1'],
    ['仓库调配', '比如东部仓库改为轮班，车辆等待时间明显缩短。', 'new'],
  ]) {
    const i = s.records.length
    s.records.push({ text, recorded: true, begin: i * 10, end: i * 10 + 7 })
    shadow.sync(s.records)
    const change = {
      outline: [...s.outline, { topicId: 't' + (i + 1), label, points: [text], pointSources: [i] }],
      sources: { ...s.sources, [label]: [i] },
    }
    s.routeBook = recordRoute(
      s,
      change,
      {
        owner,
        kind: 'case',
        name: label,
        act: owner === 'new' ? 'open' : 'extend',
        pair: [],
      },
      [i],
      shadow,
    )
    Object.assign(s, change)
    render()
  }
  return { s, shadow, render, projection: prev }
}
const answer = {
  proposed: 1,
  candidates: [
    {
      index: 0,
      from: 'p3',
      to: 'p1',
      kind: 'example',
      strength: 'explicit',
      evidence: [
        { turn: 'u1', quote: '调整轮班可以降低等待时间' },
        { turn: 'u3', quote: '比如东部仓库改为轮班' },
      ],
    },
  ],
  rejected: [],
}
test('关系请求需授权，提供证据偏移，识别跨区举例，保存再打开，撤回后自动失效', () => {
  const { s, shadow, render, projection: p } = meeting()
  const lane = relationSchedule()
  assert.equal(lane.take(p, s.records, 0, false), undefined)
  const task = lane.take(p, s.records, 1, true)
  assert.ok(relationContext(task?.input))
  assert.equal(lane.take(p, s.records, 90000, true), undefined)
  s.relationReview = task.finish(answer, p)
  assert.equal(task.finish(answer, p), undefined)
  assert.ok(proofRecord(s.relationReview.checks[0].tuple))
  const v = render()
  assert.equal(v.relationAudit[0].status, 'cross')
  assert.equal(v.graph.connections.filter((e) => e.kind === 'example').length, 1)
  assert.equal(render().relationAudit.length, 0)
  assert.equal(lane.take(v, s.records, 120000, true), undefined)
  assert.doesNotMatch(
    JSON.stringify(v.graph),
    /relationReview|evidence|relationAudit|sourceId|quote|relationPoints/,
  )
  const manual = planField(v.graph, null, { manual: true })
  assert.equal(manual.graph.livePointId, v.graph.activeId)
  const snapshot = snapshotFor(s, shadow, [], [], v)
  assert.doesNotMatch(JSON.stringify(snapshot.bonds), /轮班|仓库/)
  const restored = canvasData(JSON.parse(JSON.stringify({ ...s, engineV2: snapshot, reviewRelations: true })))
  assert.ok(!restored.relationReview && !restored.reviewRelations)
  const adapter = createShadow(restored.id)
  adapter.sync(restored.records, [], {
    restoring: true,
    snapshot: restored.engineV2,
  })
  restored.routeBook = readArrangement(restored, restored.engineV2.sources, restored.engineV2.arrangement)
  assert.deepEqual(projectStage(stageView(restored), adapter).bonds, snapshot.bonds)
  s.records[2].withdrawn = true
  const end = render()
  assert.equal(end.bonds?.length || 0, 0)
  assert.ok(!end.graph.links.some((e) => e.kind === 'example'))
})
test('不发未授权原句，阻断过期、虚构与歧义引文，保留驳回原因', () => {
  const { s, render, projection: p } = meeting()
  const w = relationWindow(p, s.records)
  for (const k of ['imported', 'private', 'speakerReview', 'draft', 'withdrawn', 'partial']) {
    const data = structuredClone(s.records)
    data[1][k] = true
    assert.doesNotMatch(JSON.stringify(relationWindow(p, data)?.input), /负责人/)
  }
  const fake = structuredClone(answer)
  fake.candidates[0].evidence[1].quote = '没有说过的话'
  assert.equal(bindRelationWindow(w, fake, p).failures[0].reason, 'ambiguous-quote')
  s.records[0] = { ...s.records[0], text: '替换原发言。' }
  assert.equal(bindRelationWindow(w, answer, render()).failures[0].reason, 'stale-version')
})
function check(
  kind,
  first,
  last,
  { reverse = false, internal = false, strength = 'explicit', links = [] } = {},
) {
  const hub = { id: 'a' }
  const item = (s, i) => ({
    row: { text: s, sourceId: 'r' + i },
    p: { id: 'v' + i, text: s },
    label: '',
    hub: internal || i === 1 ? hub : { id: 'b' },
    pos: i,
  })
  const index = new Map([
    ['a-b', item(first, 1)],
    ['c-d', item(last, 2)],
  ])
  const pair = reverse ? ['c-d', 'a-b'] : ['a-b', 'c-d']
  return evaluateProof(
    [
      kind,
      ...pair,
      'a-b',
      strength,
      [
        ['a-b', 0, first.length],
        ['c-d', 0, last.length],
      ],
    ],
    index,
    links,
    [],
  )
}
test('区分方向、重复、推测和同区证据，叙述顺序不能升级为步骤', () => {
  const a = '第一步核对原料。',
    b = '第二步登记库存。'
  assert.equal(check('sequence', a, b).status, 'cross')
  assert.equal(check('sequence', a, b, { reverse: true }).status, 'rejected')
  assert.equal(check('sequence', '货车已经到站。', '接下来讲仓库调度。').status, 'pending')
  assert.equal(check('sequence', a, b, { strength: 'inferred' }).status, 'affinity')
  assert.equal(check('sequence', a, b, { internal: true }).status, 'internal')
  assert.equal(
    check('sequence', a, b, {
      links: [{ from: 'v1', to: 'v2', kind: 'sequence' }],
    }).status,
    'corroborates',
  )
  assert.equal(check('support', '延迟减少两小时。', '这说明错峰有效。').status, 'cross')
  assert.equal(check('cause', '路面积水。', '导致车辆延误。', { reverse: true }).reason, 'reversed-direction')
  assert.equal(check('cause', '路面积水。', '是否导致车辆延误？').reason, 'contested')
  assert.equal(check('contains', '集训项目包括体测。', '体测需要现场确认。').status, 'cross')
  assert.equal(check('compare', '纸质入库单分两联。', '电子单和纸质单的共同点是必须签名。').status, 'cross')
  assert.equal(check('application', '学会分类算法。', '将分类算法应用于运输调度。').status, 'cross')
})

test('句号结束证据不吞下一句问号，反向表因要与两侧事实对应', () => {
  const hub = { id: 'h' }
  const text = '列车延误，因为轨道积水。需要改签吗？'
  const row = { text, sourceId: 'r1' }
  const item = (id, text) => ({ row, p: { id, text }, hub, pos: 1, label: '' })
  const index = new Map([
    ['a-1', item('a', '轨道积水')],
    ['b-2', item('b', '列车延误')],
  ])
  const refs = [['a-1', 0, text.indexOf('。') + 1]]
  const result = (a, b) => evaluateProof(['cause', a, b, 'a-1', 'explicit', refs], index, [], [])
  assert.equal(result('a-1', 'b-2').status, 'internal')
  assert.equal(result('b-2', 'a-1').status, 'rejected')
  row.text = '列车延误，真是因为轨道积水吗？'
  refs[0][2] = row.text.length
  assert.equal(result('a-1', 'b-2').reason, 'contested')
})

test('前后对照必须有同一对象、直接数值和时间变化，不能将两个独立数字硬连起来', () => {
  const first = '最初库房有80辆货车。'
  assert.equal(check('compare', first, '后来货车只剩30辆。').label, '前后对照')
  assert.equal(check('compare', first, '后来电车只剩30辆。').status, 'pending')
  assert.equal(check('compare', first, '后来货车基本没有增加。').status, 'pending')
  assert.equal(check('compare', first, '货车有30辆。').status, 'pending')
})

test('逐项核实已有点对，原文无直接标志时仅登记相同关系，不凭相同的两个点增加新关系', () => {
  const a = '运营方承诺加开班车。',
    b = '此外运营方答应减免票款。'
  const links = [{ kind: 'parallel', from: 'v2', to: 'v1' }]
  assert.equal(check('parallel', a, b).status, 'pending')
  assert.equal(check('parallel', a, b, { links }).status, 'corroborates')
  assert.equal(check('contains', a, b, { links }).status, 'pending')
  assert.equal(check('parallel', a, '能否加开班车？', { links }).status, 'rejected')
})

test('量化子集须来自相邻证据、明确总数与同量词的较小分组，不能颠倒或凭空补单位', () => {
  const first = '车队共有十二辆货车。',
    last = '其中三辆需要返厂。'
  assert.equal(check('contains', first, last).status, 'cross')
  assert.equal(check('contains', first, last, { reverse: true }).reason, 'reversed-direction')
  assert.equal(check('contains', '工人共有120人。', '其中有20人去出差。').status, 'cross')
  for (const bad of [
    '其中三台需要返厂。',
    '三辆需要返厂。',
    '其中十二辆需要返厂。',
    '其中三十辆需要返厂。',
    '其中三辆是否需要返厂？',
    '其中三辆并不需要返厂。',
    '另一车队其中三辆返厂。',
    '其中大约三辆需要返厂。',
  ]) {
    assert.notEqual(check('contains', first, bad).status, 'cross', bad)
  }
  assert.equal(check('contains', '车队大约有十二辆货车。', last).status, 'pending')
  assert.equal(check('contains', '车队共有十二辆货车和八辆客车。', last).status, 'pending')
})
test('相邻的收益与代价在同一次发言中可对照，只有转折词或话题变化不足以发布', () => {
  const first = '集中配送节省了运输费用。'
  const evaluate = (second, gap = '') => {
    const row = { sourceId: 'r', text: first + gap + second }
    const hub = { id: 'h' }
    const item = (id, text) => ({ row, hub, p: { id, text }, pos: 1, label: '' })
    const index = new Map([
      ['a-1', item('a', first)],
      ['b-2', item('b', second)],
    ])
    return evaluateProof(
      [
        'compare',
        'a-1',
        'b-2',
        'a-1',
        'explicit',
        [
          ['a-1', 0, first.length],
          ['b-2', first.length + gap.length, second.length],
        ],
      ],
      index,
      [],
      [],
    )
  }
  assert.equal(evaluate('但是配送延误风险上升。').status, 'internal')
  assert.equal(evaluate('但各个站点仍需登记。').status, 'pending')
  assert.equal(evaluate('但是配送延误风险上升。', '其他产品已经停售。').status, 'pending')
  assert.equal(check('compare', first, '但是配送延误风险上升。').status, 'pending')
})
