import test from 'node:test'
import assert from 'node:assert/strict'
import { projectKnowledge } from '../src/engine/project.js'
import { evidenceIndex, refFor } from '../src/engine/evidence.js'
import { returnTarget } from '../src/engine/collections.js'
import { withholdRecordedOutline } from '../src/topicFlow.js'
import { dictatedDelta } from '../src/engine/dictated.js'
import { planField } from '../src/engine/plan.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { fieldFocus, insideFrame } from '../src/fieldCamera.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import { isPublicMap } from '../server/mapRoom.js'

const names = [
  '青石桥修缮',
  '参会安排',
  '青石桥历史',
  '出行服务',
  '河堤加固',
  '天气预报',
  '扫码入园',
  '安全出口',
  '青石桥保护',
  '青石桥限流',
]
function fixture(names) {
  const rows = names.map((label, i) => ({ sourceId: 's' + i, revision: 1, text: label + '的讨论记录。' }))
  const topics = rows.map(({ sourceId, text }, i) => ({
    id: 't' + i,
    label: names[i],
    refs: [sourceId],
    points: [{ id: 'p' + i, text, refs: [sourceId] }],
  }))
  return { rows, topics, base: { title: '城中步行' } }
}
const full = () => fixture(names.slice(0, 9))
const phase = () => projectKnowledge(fixture(names.slice(0, 8)))
const coll = (graph) => graph.branches.find((b) => b.collection)
const place = (g, p) => stabilizeField(planField(g).graph, p)
test('三份公开依据后才有同谈索引，话题和原声按钮保留原身份，不产生语义边', () => {
  const before = phase(),
    after = projectKnowledge(full(), before)
  assert.equal(coll(before.graph), undefined)
  const index = coll(after.graph)
  assert.equal(index?.label, '青石桥')
  assert.equal(index.groups.length, 3)
  assert.equal(index.groups[0].id, before.publicIds.get('t0'))
  assert.equal(index.groups[0].items[0].id, before.publicIds.get('p0'))
  assert.ok(!after.knowledge.nodes.some((n) => n.label === index.label))
  assert.ok(!after.knowledge.edges.some((e) => e.from === index.id || e.to === index.id))
  const bigger = projectKnowledge(fixture(names), after)
  assert.equal(coll(bigger.graph).id, index.id)
  assert.equal(coll(bigger.graph).groups.length, 4)
  assert.equal(projectKnowledge(fixture(names), bigger).graph, bigger.graph)
})
test('撤回、私密、待核、更正、同一证据重复使用不能凑成索引，不能覆盖讲者操作', () => {
  for (const patch of [
    { withdrawn: true },
    { private: true },
    { partial: true },
    { draft: true },
    { speakerReview: '人声不清' },
    { provisional: true },
    { text: '更正，青石桥保护与此无关。' },
    { text: '没有提到这座桥。' },
  ]) {
    const input = full()
    Object.assign(input.rows[8], patch)
    assert.equal(coll(projectKnowledge(input).graph), undefined, JSON.stringify(patch))
  }
  const same = full()
  same.topics[8].refs = same.topics[8].points[0].refs = ['s0']
  assert.equal(coll(projectKnowledge(same).graph), undefined)
  const before = phase()
  assert.equal(
    coll(projectKnowledge({ ...full(), protectedPublicIds: [before.publicIds.get('p0')] }, before).graph),
    undefined,
  )
  assert.equal(coll(projectKnowledge({ ...full(), actions: [{ op: 'pin', target: 't0' }] }).graph), undefined)
  assert.equal(
    coll(
      projectKnowledge({
        ...full(),
        actions: [{ op: 'reject', id: 'reference:t0:t2', refs: [refFor(full().rows[0])] }],
      }).graph,
    ),
    undefined,
  )
})
test('聚合后仍能看到全部组别，手机可回访每个标题和原节点，取消时恢复原定位', () => {
  const before = phase(),
    first = place(before.graph)
  const after = projectKnowledge(full(), before)
  const position = place(after.graph, first),
    world = layoutField(position)
  const index = coll(after.graph)
  const camera = fieldFocus(world, index.id, 1920, 1080)
  const map = audienceMap({ infinite: { graph: position } })
  assert.ok(isPublicMap(map))
  for (const group of index.groups) {
    assert.ok(insideFrame(world.byId.get(group.id), camera, 1920, 1080))
    assert.ok(map.links.some((e) => e.from === index.id && e.to === group.id && e.kind === 'reference'))
    assert.ok(map.links.some((e) => e.from === group.id && e.to === group.items[0].id))
  }
  const old = before.publicIds.get('t0')
  const input = full()
  input.rows[8].withdrawn = true
  const restored = place(projectKnowledge(input, after).graph, position)
  assert.deepEqual(restored.placements[old], first.placements[old])
  assert.ok(!layoutField(restored).byId.has(index.id))
})
test('明确回访可直接取景，问题、否定、含新信息、草稿和目标不唯一时不动', () => {
  const after = projectKnowledge(full()),
    index = coll(after.graph)
  for (const [text, yes] of [
    ['回到青石桥这个案。', true],
    ['再拿青石桥这个个案继续说一下。', true],
    ['不要回到青石桥这个案。', false],
    ['回到青石桥？', false],
    ['回到青石桥以后修了路。', false],
  ]) {
    const row = { text, sourceId: 'latest', revision: 1 }
    const evidence = evidenceIndex([row])
    assert.equal(returnTarget(row, evidence, [index]), yes ? index : undefined)
    assert.equal(returnTarget(row, evidence, [index, index]), undefined)
    assert.equal(returnTarget({ ...row, partial: true }, evidence, [index]), undefined)
    const input = full()
    input.rows.push(row)
    assert.equal(projectKnowledge(input, after).graph.activeId === index.id, yes)
  }
})
test('空摘录留在讲者端，旧上下文和节目过场不允许给当前发言添加无据内容', () => {
  const prior = [{ label: '市民守护广州', points: ['最了解广州珍贵之处的是市民街坊'] }]
  const outcome = [
    { label: prior[0].label, points: [...prior[0].points, 'Ted中文演讲', '可以进来了解一下，帮你搬行李'] },
  ]
  assert.deepEqual(dictatedDelta(outcome, prior, 'Ted 中文演讲。'), [])
  const valid = dictatedDelta(
    [{ label: '语音识别', points: ['语音识别可以生成字幕', '可以进来了解一下，帮你搬行李'] }],
    [],
    '语音识别可以在会场生成字幕。',
  )
  assert.deepEqual(valid[0].points, ['语音识别可以生成字幕'])
  const question = '有没有一个两全其美的方案？'
  assert.deepEqual(
    dictatedDelta([{ label: '两全方案', points: ['要求给出两全其美的方案'] }], [], question)[0].points,
    [question],
  )
  const excerpt = { label: '原文片段', points: ['开场白'] }
  assert.ok(withholdRecordedOutline([excerpt], [], [{ recorded: true }]))
  assert.ok(!withholdRecordedOutline([excerpt], [], [{}]))
  assert.ok(!withholdRecordedOutline([excerpt], [...prior, excerpt], [{ recorded: true }]))
})

test('讲者明确回访不必等上一条的阅读时间，手动锁定优先，远看也保留完整的内容', async () => {
  const { readingPlan } = await import('../src/fieldReading.js')
  const after = projectKnowledge(full())
  const id = coll(after.graph).id
  const first = planField(after.graph)
  const graph = { ...after.graph, activeId: id, revision: after.graph.revision + 1 }
  const hold = planField(graph, first, null, { manual: true }, 200)
  assert.equal(hold.targetId, first.targetId)
  const instant = planField(graph, first, null, {}, 200)
  assert.equal(instant.targetId, id)
  assert.equal(instant.pending, null)
  const world = layoutField(place(graph))
  const view = fieldFocus(world, id, 390, 655, true)
  const resolution = readingPlan(world, view, 0.2, 390, 655)
  assert.equal(resolution.states.get(id), 'detail')
  assert.ok([...resolution.states.values()].every((state) => state === 'detail'))
})

test('已有话题能直接回访，部分标题须两份独立证据且目标唯一', () => {
  const first = { sourceId: 'a', revision: 1, text: '青石桥修缮要保留原貌。' }
  const second = { sourceId: 'b', revision: 1, text: '青石桥通行时间提前。' }
  const back = { sourceId: 'c', revision: 1, text: '回到青石桥这个案。' }
  const list = [first, second, back]
  const branch = { id: 'x', label: '青石桥修缮', role: 'topic' }
  const select = (refs, other = []) =>
    returnTarget(
      back,
      evidenceIndex(list),
      [branch, ...other],
      new Map(['x', 'y'].map((id) => [id, { refs: refs.map((ref) => refFor(ref)) }])),
    )
  assert.equal(select([first]), undefined)
  assert.equal(select([first, first]), undefined)
  assert.equal(select([first, back]), undefined)
  assert.equal(select([first, second]), branch)
  assert.equal(select([first, second], [{ ...branch, id: 'y' }]), undefined)
  second.withdrawn = true
  assert.equal(select([first, second]), undefined)
})
