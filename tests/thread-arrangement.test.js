import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { threadRequest, reviewSchedule, recordRoute } from '../src/engine/threads.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import { isPublicMap } from '../server/mapRoom.js'
import { planField } from '../src/engine/plan.js'
import { stabilizeField } from '../src/fieldLayout.js'
import { snapshotFor } from '../src/engine/storage.js'
import { readArrangement } from '../src/engine/arrangementStorage.js'
import { canvasData } from '../src/sessions.js'
const turns = [
  ['剧场排练', '剧场排练改在周末。', 'new'],
  ['乐队入场', '随后乐队需要提前入场。', 't1'],
  ['舞台布景', '道具师周五完成舞台布景。', 't1'],
  ['科学展览', '另一个项目是科学展览的筹办。', 'new'],
  ['观众路线', '这个项目需要规划观众路线。', 't4'],
  ['新增志愿者', '会场还要新增志愿者。', 't4'],
  ['两项筹备工作', '剧场排练和科学展览的共同点是要提前确认工作人员。', 't4'],
]
function meeting() {
  const s = {
    id: 'other',
    threadMode: true,
    title: '例会',
    records: [],
    theme: 'ink',
    sources: {},
    outline: [],
    photos: {},
  }
  const shadow = createShadow('other')
  let prev
  function render() {
    shadow.sync(s.records)
    return (prev = projectStage(stageView(s), shadow, {}, prev))
  }
  function add([label, text, owner], kind = 'case') {
    const i = s.records.length
    s.records.push({ text, recorded: true, begin: 10 * i, end: 10 * i + 9 })
    shadow.sync(s.records)
    const change = {
      outline: [...s.outline, { topicId: 't' + (i + 1), label, points: [text], pointSources: [i] }],
      sources: { ...s.sources, [label]: [i] },
    }
    const route = {
      owner,
      kind,
      name: label,
      act: owner === 'new' ? 'open' : 'extend',
      pair: text.includes('共同点') ? ['t1', 't4'] : [],
    }
    s.routeBook = recordRoute(s, change, route, [i], shadow)
    Object.assign(s, change)
    return render()
  }
  return { s, render, add, shadow }
}
test('归并收起跨区线，再拆分时仍指向原两条证据，保存、改名与撤回不留下孤线', () => {
  const { s, shadow, add, render } = meeting()
  let prev = turns.map((t) => add(t)).at(-1)
  const pair = (g) => g.connections.filter((c) => c.kind === 'compare').map((c) => [c.fromPoint, c.toPoint])
  const ids = pair(prev.graph)
  assert.equal(ids.length, 1)
  const group = (label, members) => ({ anchor: members[0], label, members, kind: 'case' })
  function regroup(groups) {
    const task = reviewSchedule().take(prev, 1000, true)
    s.structureReview = task.finish({ groups }, prev)
    return (prev = render())
  }
  const left = ['t1', 't2', 't3'],
    right = ['t4', 't5', 't6', 't7']
  const merged = regroup([group('两项筹备工作', [...left, ...right])])
  assert.equal(merged.graph.branches.length, 1)
  assert.deepEqual(pair(merged.graph), [])
  assert.ok(
    merged.graph.links.some((e) => e.kind === 'compare' && e.from === ids[0][0] && e.to === ids[0][1]),
  )
  const reopened = regroup([group('周末排练', left), group('展览筹办', right)])
  assert.deepEqual(pair(reopened.graph), ids)
  const snapshot = snapshotFor(s, shadow, [], [], reopened)
  assert.equal(snapshot.bonds.length, 1)
  assert.doesNotMatch(JSON.stringify(snapshot.bonds), /科学|排练|展览/)
  const restored = canvasData(JSON.parse(JSON.stringify({ ...s, engineV2: snapshot })))
  const tape = createShadow(restored.id)
  tape.sync(restored.records, [], { restoring: true, snapshot: restored.engineV2 })
  restored.routeBook = readArrangement(restored, restored.engineV2.sources, restored.engineV2.arrangement)
  // A new viewer allocates its own public v-numbers. Compare the underlying
  // evidence fingerprints and the content resolved by those local numbers.
  const reconstructed = projectStage(stageView(restored), tape)
  const texts = (g) => {
    const points = new Map(
      g.branches.flatMap((b) => b.groups.flatMap((k) => k.items.map((q) => [q.id, q.text]))),
    )
    return pair(g).map((endpoints) => endpoints.map((id) => points.get(id)))
  }
  assert.deepEqual(reconstructed.bonds, snapshot.bonds)
  assert.deepEqual(texts(reconstructed.graph), texts(reopened.graph))
  const corrupted = structuredClone(snapshot)
  corrupted.bonds[0][1] = corrupted.bonds[0][2]
  assert.equal(canvasData({ ...s, engineV2: corrupted }).engineV2, undefined)
  s.records[6].withdrawn = true
  const after = render()
  assert.deepEqual(pair(after.graph), [])
  assert.equal(after.bonds?.length || 0, 0)
})
test('否定、疑问或假设中的比较不触发双区取景，即使整理给出了两端编号', () => {
  for (const clue of [
    '两者并没有共同点。',
    '如果剧场排练和科学展览有共同点。',
    '剧场排练和科学展览是否有共同点？',
  ]) {
    const { add } = meeting()
    turns.slice(0, 6).forEach((t) => add(t))
    const p = add(['两项工作', clue, 't4'])
    assert.ok(!p.graph.bridge)
    assert.ok(!p.graph.connections.some((c) => c.kind === 'compare'))
  }
})
test('同名背景分区按各自的存档成员恢复，不因同名而误合并', () => {
  const { add, s, shadow, render } = meeting()
  const before = turns
    .slice(0, 6)
    .map((t) => add(t))
    .at(-1)
  const groups = [
    { anchor: 't1', label: '剧场排练', kind: 'case', members: ['t1', 't2'] },
    { anchor: 't3', label: '舞台布景', kind: 'aside', members: ['t3'] },
    { anchor: 't4', label: '科学展览', kind: 'case', members: ['t4', 't5'] },
    { anchor: 't6', label: '新增志愿者', kind: 'aside', members: ['t6'] },
  ]
  s.structureReview = reviewSchedule().take(before, 800, true).finish({ groups }, before)
  const reviewed = render()
  const snapshot = snapshotFor(s, shadow, [], [], reviewed)
  const restored = canvasData(JSON.parse(JSON.stringify({ ...s, engineV2: snapshot })))
  const tape = createShadow(restored.id)
  tape.sync(restored.records, [], { restoring: true, snapshot: restored.engineV2 })
  restored.routeBook = readArrangement(restored, restored.engineV2.sources, restored.engineV2.arrangement)
  const shape = (p) => p.graph.branches.map((b) => b.groups.map((g) => g.label))
  assert.equal(shape(reviewed).length, 4)
  assert.deepEqual(shape(projectStage(stageView(restored), tape)), shape(reviewed))
})
test('归组与复核后的分区可从本地版本恢复，无需重复保存文字、权限或联网复核', () => {
  const { add, s, render, shadow } = meeting()
  const before = turns.map((t) => add(t)).at(-1)
  const task = reviewSchedule().take(before, 500, true)
  const groups = [
    { anchor: 't2', label: '剧场排练', members: ['t1', 't2'], kind: 'case' },
    { anchor: 't3', label: '舞台布景', members: ['t3'], kind: 'subject' },
    { anchor: 't4', label: '科学展览', members: ['t4', 't5', 't6', 't7'], kind: 'case' },
  ]
  s.structureReview = task.finish({ groups }, before)
  const live = render()
  const snapshot = snapshotFor(s, shadow, [], [], live)
  assert.equal(snapshot.arrangement.length, 3)
  assert.doesNotMatch(JSON.stringify(snapshot), /剧场|布景|展览|志愿者/)
  const restored = canvasData(JSON.parse(JSON.stringify({ ...s, reviewStructure: true, engineV2: snapshot })))
  assert.equal(restored.reviewStructure, undefined)
  assert.equal(restored.structureReview, undefined)
  const tape = createShadow(restored.id)
  tape.sync(restored.records, [], { restoring: true, snapshot: restored.engineV2 })
  restored.routeBook = readArrangement(restored, restored.engineV2.sources, restored.engineV2.arrangement)
  const shape = (p) => p.graph.branches.map((b) => [b.label, b.core, b.groups.map((g) => g.label)])
  assert.deepEqual(shape(projectStage(stageView(restored), tape)), shape(live))
  const tampered = structuredClone(snapshot)
  tampered.arrangement[0][2][0] = 't5'
  assert.equal(canvasData({ ...s, engineV2: tampered }).engineV2, undefined)
  restored.records[0].private = true
  assert.equal(canvasData(restored).engineV2, undefined)
})
test('对照配文优先点明各自的对象，不能只按一个重复的背景词选两边', () => {
  const { add } = meeting()
  const g = [
    ['剧场排练', '剧场排练定于下周。', 'new'],
    ['策划安排', '确定筹备工作的日程。', 't1'],
    ['筹备时段', '安排筹备工作。', 't1'],
    ['科学展览', '科学展览需要志愿者。', 'new'],
    ['布展安排', '安排筹备工作。', 't4'],
    ['布展时段', '确定筹备工作的日程。', 't4'],
    ['两项筹备工作', '剧场排练和科学展览的共同点是筹备工作需要提前启动。', 't4'],
  ]
    .map((r) => add(r))
    .at(-1).graph
  const points = g.branches.flatMap((b) => b.groups.flatMap((k) => k.items))
  const read = (id) => points.find((p) => p.id === id)?.text
  assert.match(read(g.bridge?.fromPoint), /剧场排练/u)
  assert.match(read(g.bridge?.toPoint), /科学展览/u)
})
test('不同案例中省略主题的连续细节不会抢占全局分区，比较同时保留两个核心', () => {
  const { add, render, s } = meeting()
  const frames = turns.map((t) => add(t))
  assert.equal(frames[0].graph.branches[0].level, 'candidate')
  const g = frames.at(-1).graph
  assert.deepEqual(
    g.branches.map((b) => [b.label, b.groups.length, b.core]),
    [
      ['剧场排练', 3, true],
      ['科学展览', 4, true],
    ],
  )
  assert.equal(g.branches[0].id, frames[0].graph.branches[0].id)
  assert.equal(g.bridge?.focus, g.activeId)
  assert.equal(g.bridge?.label, '共同点')
  assert.equal(threadRequest(frames.at(-1)).last, 't4')
  const map = audienceMap({ infinite: { graph: stabilizeField(planField(g).graph) } })
  assert.ok(isPublicMap(map))
  assert.doesNotMatch(JSON.stringify(map), /sourceId|routeBook|versions|diagnostics/u)
  s.records[6] = { ...s.records[6], withdrawn: true }
  const after = render().graph
  assert(!after.bridge)
  assert.doesNotMatch(JSON.stringify(after), /共同点/)
})
test('只复核部分分区不会让未提到的小节退回旧归属，单点拆出需再次确认', () => {
  const { add, s, render } = meeting()
  let prev = turns
    .slice(0, 6)
    .map((t) => add(t))
    .at(-1)
  const group = (anchor, label, members) => ({ anchor, label, members, kind: 'case' })
  const first = group('t1', '剧场排练', ['t1', 't2'])
  const second = group('t4', '科学展览', ['t3', 't4', 't5', 't6'])
  function vote(groups) {
    const approved = reviewSchedule().take(prev, 1000, true).finish({ groups }, prev)
    s.structureReview = approved
    prev = render()
    return prev.architecture.rows.find((r) => r.id === 't3').owner
  }
  assert.equal(vote([first, second]), 't4')
  assert.equal(vote([first]), 't4')
  const split = [first, group('t3', '舞台布景', ['t3']), group('t4', '科学展览', ['t4', 't5', 't6'])]
  assert.equal(vote(split), 't4')
  assert.equal(vote(split), 't3')
  assert.equal(split[2].members.length, 3)
  assert.doesNotMatch(JSON.stringify(prev.graph), /pendingSplit|confirmedGroup|areaTitle|ownTopic/)
})

test('超出复核窗口的旧分区仍可本地恢复，模型不能重写窗口外的编号', () => {
  const rows = Array.from({ length: 80 }, (_, i) => ({
    id: 't' + (i + 1),
    owner: 't' + (i < 8 ? 1 : 9),
    kind: 'case',
    label: '演示主题',
    sample: '演示内容',
    version: 'r' + i,
    areaTitle: '演示主题',
    confirmedGroup: true,
    claims: 2,
  }))
  const projection = { architecture: { rows } }
  const task = reviewSchedule().take(projection, 500, true)
  assert.equal(task.input.topics.length, 72)
  assert.ok(!task.input.topics.some((r) => r.id === 't1'))
  const result = task.finish(
    {
      groups: [
        { anchor: 't9', members: ['t9', 't1'], kind: 'case', label: '越界' },
        { anchor: 't9', members: rows.slice(8).map((r) => r.id), kind: 'case', label: '演示主题' },
      ],
    },
    projection,
  )
  assert.equal(result.groups.find((g) => g.anchor === 't1').members.length, 8)
  assert.equal(result.groups.find((g) => g.anchor === 't9').members.length, 72)
  assert.equal(result.groups.length, 2)
})
test('异步复核只传已发布的文字，撤回或改动之后拒绝过时的结果', () => {
  const { s, render, add } = meeting()
  const frames = turns.slice(0, 4).map((t) => add(t))
  const queue = reviewSchedule()
  assert(!queue.take(frames.at(-1), 0, false))
  const task = queue.take(frames.at(-1), 0, true)
  assert.equal(task.input.topics.length, 4)
  assert.deepEqual(Object.keys(task.input.topics[0]), ['id', 'label', 'sample', 'owner'])
  assert(!queue.take(frames.at(-1), 55000, true))
  s.records[0] = { ...s.records[0], private: true }
  const after = render()
  assert(
    !task.finish(
      { groups: [{ kind: 'case', anchor: 't1', label: '剧场排练', members: ['t1', 't2'] }] },
      after,
    ),
  )
  assert.doesNotMatch(JSON.stringify(after.graph), /剧场排练/)
})
test('八项后再开另一个专题，复核只移动小节且保留原始证据与入口', () => {
  const { add, render, s } = meeting()
  for (let i = 0; i < 8; i++)
    add(['实验装置' + i, '实验装置' + i + '已检修完成。', i ? 't1' : 'new'], 'subject')
  for (let i = 0; i < 4; i++)
    add(['财务安排' + i, '财务安排' + i + '还有预算待定。', i ? 't9' : 'new'], 'method')
  const before = render(),
    task = reviewSchedule().take(before, 500, true)
  assert.equal(before.graph.branches.length, 2)
  assert.equal(before.graph.branches.filter((b) => b.core).length, 2)
  const ids = (g) =>
    g.branches.flatMap((b) => b.groups.flatMap((group) => group.items.map((p) => p.id))).sort()
  const groups = [
    {
      anchor: 't2',
      label: '实验装置',
      kind: 'subject',
      members: task.input.topics.slice(0, 8).map((t) => t.id),
    },
    { anchor: 't9', kind: 'method', label: '财务安排', members: task.input.topics.slice(8).map((t) => t.id) },
  ]
  s.structureReview = task.finish({ groups }, before)
  const after = render()
  assert.deepEqual(ids(after.graph), ids(before.graph))
  assert.equal(after.graph.branches[0].label, '实验装置')
  assert.equal(after.graph.branches[0].id, before.graph.branches[0].id)
})
