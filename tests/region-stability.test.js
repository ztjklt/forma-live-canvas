import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projectKnowledge } from '../src/engine/project.js'
import { reviewSchedule } from '../src/engine/threads.js'
import { matchRegions, stabilizeReview } from '../src/engine/regionStability.js'

test('复核吞并持续展开的独立案例时保留两块。单句、既有议题、固定点除外', () => {
  const labels = ['替代能源的选择', '比较运行费用', '晨星厂试点', '晨星厂能耗', '晨星厂结项']
  const rows = labels.map((label, i) => ({
    id: 't' + i,
    owner: 't0',
    routeOwner: i > 2 ? 't2' : 't0',
    at: i,
    label,
    sample: label + '。',
    claims: 2,
    kind: 'subject',
    routeKind: i < 2 ? 'question' : 'case',
  }))
  const check = (rows) =>
    stabilizeReview(
      rows,
      [{ anchor: 't0', label: labels[0], kind: 'case', members: rows.map((r) => r.id) }],
      new Set(rows.map((r) => r.id)),
      new Set(['case']),
    ).groups
  assert.deepEqual(
    check(rows).map((g) => g.members),
    [
      ['t0', 't1'],
      ['t2', 't3', 't4'],
    ],
  )
  assert.equal(check(rows.map((r) => ({ ...r, at: Math.min(2, r.at) }))).length, 1)
  assert.equal(check(rows.map((r, i) => ({ ...r, fixed: i === 4 }))).length, 1)
  assert.equal(check(rows.map((r, i) => (i ? r : { ...r, sample: '晨星厂如何选择能源' }))).length, 1)
})

function material(labels, owners) {
  const rows = labels.map((label, i) => ({
    sourceId: 's' + i,
    text: label + '。',
    revision: 1,
    beginMs: i * 9000,
    endMs: (i + 1) * 9000,
  }))
  const routeBook = {}
  const topics = rows.map(({ sourceId, text }, i) => {
    const id = 't' + i
    routeBook[id] = {
      id: sourceId,
      version: 1,
      label: labels[i],
      name: labels[i],
      owner: owners[i] === i ? 'new' : 't' + owners[i],
      act: owners[i] === i ? 'open' : 'extend',
      kind: 'case',
    }
    return { id, label: labels[i], refs: [sourceId], points: [{ id: 'p' + i, text, refs: [sourceId] }] }
  })
  return { rows, topics, routeBook, base: { title: '项目例会' } }
}
const exhibit = () =>
  material(['音响测试', '现场调音', '功放返修', '模型拼装', '模型着色', '模型样品入库'], [0, 0, 0, 3, 3, 3])
function vote(input, previous, groups, pending = previous) {
  const review = reviewSchedule()
    .take(previous, 1000, true)
    .finish(
      {
        groups: groups.map(([first, ...rest]) => ({
          anchor: 't' + first,
          label: input.topics[first].label,
          kind: 'case',
          members: [first, ...rest].map((i) => 't' + i),
        })),
      },
      pending,
    )
  return projectKnowledge({ ...input, review }, pending)
}
const ids = (p) => p.graph.branches.map((b) => b.id)
const owners = (p) => p.architecture.rows.map((r) => r.owner)
test('明确对照能使被合并的案例重新独立，问句或缺证据时保留原分区', () => {
  const build = (end) => {
    const data = material(
      ['夜班排班', '夜班核对', '夜班经费', '物料盘点', '物料支出', '物料申报', end],
      [0, 0, 0, 0, 3, 3, 0],
    )
    Object.assign(data.routeBook.t6, {
      act: 'bridge',
      pair: ['t0', 't3'],
      comparison: { left: '夜班排班', right: '物料盘点', basis: '共同点' },
    })
    return data
  }
  const data = build('夜班排班和物料盘点的共同点是需要提前核对')
  const result = projectKnowledge(data)
  assert.equal(result.graph.branches.length, 2)
  assert.equal(result.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).length, 7)
  assert.equal(projectKnowledge(build('夜班排班和物料盘点是否有共同点？')).graph.branches.length, 1)
  data.routeBook.t6.comparison.basis = '不同之处'
  assert.equal(projectKnowledge(data).graph.branches.length, 1)
})
const original = [
  [0, 1, 2],
  [3, 4, 5],
]
test('全局匹配选择换区要点总数最少的方案，冲突时给没有其他去处的区域留出身份', () => {
  const matched = matchRegions(
    new Map([
      [
        'x',
        new Map([
          ['a', 4],
          ['b', 3],
        ]),
      ],
      ['y', new Map([['a', 3]])],
      ['z', new Map([['c', 9]])],
      ['new', new Map()],
    ]),
  )
  assert.deepEqual(Object.fromEntries(matched), { x: 'b', y: 'a', z: 'c' })
})
test('第一次复核不会把成组的开场逐节打散，也不会因为同一个大标题吞掉独立案例', () => {
  const input = exhibit()
  const initial = projectKnowledge(input)
  for (const groups of [[[0], [1], [2], [3], [4], [5]], [[0, 1, 2, 3, 4, 5]]]) {
    const after = vote(input, initial, groups)
    assert.deepEqual(owners(after), owners(initial))
    assert.deepEqual(ids(after), ids(initial))
    assert.equal(after.graph.branches.filter((b) => b.core).length, 2)
  }
})
test('反复共用同类标题不能抹去独立项目，新案例不必等待下一轮复核', () => {
  const input = material(
    ['甲组方案评审', '甲组预算', '甲组材料', '乙组方案评审', '乙组人选', '乙组日程'],
    [0, 0, 0, 3, 3, 3],
  )
  const first = projectKnowledge(input)
  const joined = [[0, 1, 2, 3, 4, 5]]
  const repeated = vote(input, vote(input, first, joined), joined)
  assert.deepEqual(owners(repeated), owners(first))
  assert.deepEqual(ids(repeated), ids(first))
  const opening = { ...input, rows: input.rows.slice(0, 3), topics: input.topics.slice(0, 3) }
  const start = vote(opening, projectKnowledge(opening), [[0, 1, 2]])
  const next = { ...input, rows: input.rows.slice(0, 4), topics: input.topics.slice(0, 4) }
  const preserve = vote(next, projectKnowledge(next, start), [[0, 1, 2, 3]])
  assert.equal(owners(preserve).at(-1), 't3')
  const developed = projectKnowledge(input, preserve)
  assert.deepEqual(ids(developed), ids(preserve))
  assert.equal(developed.graph.branches.filter((b) => b.core).length, 2)
})
test('没有归属增益的交叉建议不动，确有依据的误归立即更正，主区身份不变', () => {
  const input = exhibit()
  const p = vote(input, projectKnowledge(input), original)
  const after = vote(input, p, [
    [1, 0, 5],
    [4, 3, 2],
  ])
  assert.deepEqual(owners(after), owners(p))
  assert.deepEqual(ids(after), ids(p))
  assert.deepEqual(
    after.graph.branches.map((b) => b.label),
    p.graph.branches.map((b) => b.label),
  )
  const wrong = material(
    ['漫游行程', '交通换乘', '馆藏借阅时间', '馆藏借阅规则', '文献查询', '书架编号'],
    [0, 0, 0, 3, 3, 3],
  )
  const mixed = vote(wrong, projectKnowledge(wrong), original)
  const corrected = vote(wrong, mixed, [
    [0, 1],
    [3, 4, 5, 2],
  ])
  assert.deepEqual(owners(corrected), ['t0', 't0', 't3', 't3', 't3', 't3'])
  assert.deepEqual(ids(corrected), ids(mixed))
})
test('新证据足够时直接拆成两个核心，保留原声入口', () => {
  const input = exhibit()
  input.routeBook.t3.act = 'extend'
  input.routeBook.t3.owner = 't0'
  const first = projectKnowledge(input)
  const single = vote(input, first, [[0, 1, 2, 3, 4, 5]])
  assert.equal(single.graph.branches.length, 1)
  const split = vote(input, single, original)
  assert.equal(split.graph.branches.filter((b) => b.core).length, 2)
  for (const p of input.topics) {
    const id = p.points[0].id
    assert.equal(split.publicIds.get(id), first.publicIds.get(id))
  }
})
test('复核在途固定要点或分区，旧建议不能搬动它，解除固定后可以纠错', () => {
  const input = exhibit()
  const before = projectKnowledge(input)
  const change = [
    [0, 1],
    [3, 4, 5, 2],
  ]
  for (const patch of [
    { actions: [{ op: 'pin', target: 'p2' }] },
    { protectedPublicIds: [before.publicIds.get('p2')] },
    { protectedPublicIds: [ids(before)[0]] },
  ]) {
    const pinned = projectKnowledge({ ...input, ...patch }, before)
    assert.equal(pinned.architecture.rows[2].fixed, true)
    const result = vote({ ...input, ...patch }, before, change, pinned)
    assert.deepEqual(owners(result), owners(before))
    assert.deepEqual(ids(result), ids(before))
  }
  const unpinned = projectKnowledge(
    {
      ...input,
      actions: [
        { op: 'pin', target: 'p2' },
        { op: 'unpin', target: 'p2' },
      ],
    },
    before,
  )
  assert.equal(owners(vote(input, before, change, unpinned))[2], 't3')
})
test('归并后撤回旧锚点只删除该节，幸存小节不按失效建议重新散开', () => {
  const input = material(
    ['音响测试', '现场调音', '模型拼装标准', '模型拼装', '模型着色', '现场调音计划'],
    [0, 0, 0, 3, 3, 3],
  )
  const initial = projectKnowledge(input)
  const request = reviewSchedule().take(initial, 1000, true)
  const review = request.finish(
    {
      groups: [
        { anchor: 't0', label: '音响测试', kind: 'case', members: ['t0', 't1', 't5'] },
        { anchor: 't3', label: '模型拼装', kind: 'case', members: ['t2', 't3', 't4'] },
      ],
    },
    initial,
  )
  const after = projectKnowledge({ ...input, review }, initial)
  input.rows[0].withdrawn = true
  const withdrawn = projectKnowledge({ ...input, review }, after)
  assert.deepEqual(owners(withdrawn), ['t1', 't3', 't3', 't3', 't1'])
  assert.deepEqual(ids(withdrawn), ids(after))
  assert.doesNotMatch(JSON.stringify(withdrawn.graph), /音响测试|pendingTarget|routeOwner|confirmedGroup/)
})
