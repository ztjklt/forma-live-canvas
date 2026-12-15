import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { analysisInput } from '../src/meetingGraph.js'
import { judgeTurn, liveWait, splitLiveTurn, repairPool } from '../src/engine/liveTurns.js'
import { clauseScope } from '../server/shortClauses.js'
import { prepareFocus } from '../src/engine/shortFocus.js'
import { dictatedDelta } from '../src/engine/dictated.js'
import { projectStage } from '../src/engine/project.js'

function fixture(text = '签名已经核实，随后同事已领取材料。') {
  const live = {
    id: 'm',
    title: '复盘',
    theme: 'ink',
    writer: 'deepseek',
    outline: [{ label: '资料清单', topicId: 't1', points: ['准备会议资料'] }],
    sources: {},
    records: [{ recorded: true, text, begin: 1, end: 8 }],
  }
  const shadow = createShadow(live.id),
    refs = [0]
  shadow.sync(live.records, [{ label: '资料清单', id: 't1' }])
  const context = analysisInput(live, refs)
  const result = {
    outline: [{ label: '签名', points: ['签名已经核实'] }],
    events: [],
    proposals: [],
    audit: {
      accepted: [{ ref: 0, start: 0, end: 6 }],
      coverage: [
        { ref: 0, start: 0, end: 6, status: 'covered' },
        { ref: 0, start: 7, end: text.length - 1, status: 'missing' },
      ],
    },
  }
  return { live, context, shadow, ticket: shadow.batch(refs), refs, result, previous: [] }
}
test('口述的标准与规定注明发言归属，保留词形与原声，不把书面或问题改成断言', () => {
  const view = (text, recorded = true) => {
    const { live, shadow } = fixture(text)
    if (!recorded) live.records = [{ text }]
    live.outline = [{ label: '文件效力', topicId: 't1', points: [text], pointSources: [0] }]
    live.sources = { 文件效力: [0] }
    shadow.sync(live.records, live.outline)
    const { graph } = projectStage(live, shadow)
    assert.equal(live.outline[0].points[0], text)
    return graph.branches[0].groups[0].items[0]
  }
  const line = '该文件是国家标准但没有法律强制性要求'
  assert.equal(view(line).text, '讲者称，' + line)
  assert.equal(view(line).cue, 1)
  assert.equal(view(line, false).text, line)
  assert.equal(view('这个国家标准是否适用？').text, '这个国家标准是否适用？')
  assert.equal(view('讲者称，' + line).text, '讲者称，' + line)
})
test('实时窗口随说话人、句子闭合、队列和撤回变化', () => {
  assert.equal(liveWait('这批样品已发出。'), 100)
  assert.equal(liveWait('这批样品已发出。', true), 240)
  assert.equal(liveWait('这次实验如果'), 500)
  assert.equal(liveWait('请撤回上一句'), 0)
  const first = { text: '我支持这个建议', speaker: '甲' }
  assert.equal(splitLiveTurn(first, { ...first, speaker: '乙' }), true)
  assert.equal(splitLiveTurn(first, { ...first, text: '不过还有一个前提' }), true)
  assert.equal(splitLiveTurn(first, { ...first, text: '先查数据' }), false)
})
test('即使短窗逐字一致也继承长前缀的引述和条件，任何分类都不将草稿变成新观点', () => {
  for (const [prefix, scope] of [
    ['有人说，', 'reported'],
    ['只有先验收，', 'qualified'],
    ['这个内容保密，', 'restricted'],
    ['大学方面，', 'sensitive'],
    ['', 'closed'],
  ]) {
    const text = '项目预算已经公布'
    const phrase = { text, start: prefix.length, end: prefix.length + text.length, key: 3 }
    const kind = clauseScope(prefix + text + '。随后', phrase)
    assert.equal(kind, scope)
    const graph = { revision: 1, branches: [{ id: 'v1', label: '项目预算', groups: [] }] }
    const hit = prepareFocus(graph, { outline: [] }, { ...phrase, scope: kind })
    if (kind === 'closed') assert.equal(hit.nodeId, 'v1')
    else assert.equal(hit, null)
    assert.equal(graph.branches.length, 1)
  }
})
test('空提纲能处理独立回访，改动引用或撤回后旧建议不复活', () => {
  const args = fixture('回到资料清单。')
  args.result = {
    outline: [],
    proposals: [{ op: 'resume', ref: 0, target: 't1', quote: '回到资料清单。' }],
    audit: { coverage: [{ ref: 0, status: 'revisit' }] },
  }
  const first = judgeTurn(args)
  assert.ok(first.relationOnly)
  assert.equal(first.change, null)
  assert.equal(first.extras.suggestions[0].target, 't1')
  assert.equal(first.notices.size, 0)
  args.shadow.sync([{ text: '刚才的发言撤回。' }])
  assert.equal(judgeTurn(args).stale, true)
})
test('模型把回访复述成新观点时，不再加分。包含新信息的后续句正常整理', () => {
  const base = '再拿虹桥这个个案继续说一下'
  for (const tail of ['。', '。虹桥的单价已降低。']) {
    const args = fixture(base + tail)
    args.result = {
      outline: [
        { label: '虹桥', points: [tail.length === 1 ? '发言者提出继续讨论虹桥个案' : '虹桥的单价已降低'] },
      ],
      audit: { accepted: [{ ref: 0, start: 0, end: base.length + tail.length }] },
    }
    const result = judgeTurn(args)
    assert.equal(result.relationOnly, tail.length === 1)
    assert.equal(!!result.change, tail.length > 1)
  }
})
test('部分漏报即使有摘要也会留下提示，补提只绑定缺口且不更换其他关系', () => {
  const pool = repairPool(),
    args = fixture()
  const result = judgeTurn(args)
  assert.match(result.notices.get(0), /部分已整理/u)
  Object.assign(args.live, result.change)
  for (let i = 0; i < 9; i++) pool.count()
  assert.equal(pool.take(result, args.live, args.shadow), undefined)
  pool.count()
  const request = pool.take(result, args.live, args.shadow)
  assert.ok(request)
  assert.deepEqual(request.input.topicIndex, [])
  assert.deepEqual(request.input.previous, [])
  assert.equal(request.input.repair.start, 7)
  assert.equal(judgeTurn({ ...args, ...request }).change, null)
  const response = {
    outline: [{ label: '材料领取', points: ['同事已领取材料'] }],
    audit: { accepted: [request.focus] },
    proposals: [{ op: 'resume', target: 't1', ref: 0, quote: args.live.records[0].text }],
  }
  const second = judgeTurn({ ...args, ...request, result: response })
  assert.ok(second.change)
  assert.deepEqual(second.extras, {})
  assert.deepEqual(second.outline[0].pointSources, [0])
  assert.equal(pool.take(result, args.live, args.shadow), undefined)
})
test('涉及隐私、撤回、待核和未定稿的内容不能参加后台补提', () => {
  for (const flag of ['private', 'withdrawn', 'speakerReview', 'partial']) {
    const args = fixture()
    const turn = judgeTurn(args)
    const pool = repairPool()
    for (let i = 0; i < 10; i++) pool.count()
    args.live.records[0][flag] = true
    assert.equal(judgeTurn(args).stale, true)
    assert.equal(pool.take(turn, args.live, args.shadow), undefined)
  }
})
test('旧主题不成立时让两条独立证据共同命名新话题，不能强行挂回旧分支', () => {
  const points = ['海棠湾位于城区东部', '地铁线路经过海棠湾']
  const branches = dictatedDelta(
    [{ label: '建筑施工评估', points }],
    [],
    points.join('。'),
    { accepted: [{ ref: 4 }, { ref: 4 }] },
    [{ label: '建筑施工评估', points: ['讨论施工方案'] }],
  )
  assert.deepEqual(branches, [{ label: '海棠湾', points, pointSources: [4, 4] }])
})
