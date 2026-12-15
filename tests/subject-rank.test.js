import test from 'node:test'
import assert from 'node:assert/strict'
import { projectKnowledge } from '../src/engine/project.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import { stabilizeField } from '../src/fieldLayout.js'
import { planField } from '../src/engine/plan.js'
import { isPublicMap } from '../server/mapRoom.js'

const row = (text, i) => ({
  text,
  sourceId: 's' + i,
  speaker: '同一位讲者',
  revision: 1,
  beginMs: i * 12500,
  endMs: i * 12500 + 12000,
  order: i,
})
function build(data) {
  const rows = data.map(([, text], i) => row(text, i))
  const topics = data.flatMap(([label, text, ...items], i) => {
    if (!label) return []
    const refs = ['s' + i]
    return [
      {
        id: 't' + i,
        label,
        refs,
        points: (items.length ? items : [text]).map((value, k) => ({
          id: 'p' + i + '-' + k,
          text: value,
          refs,
        })),
      },
    ]
  })
  return { topics, rows, base: { title: '讨论素材' }, now: rows.at(-1).endMs }
}
const cores = (result) => result.graph.branches.filter((b) => b.core)
const dual = [
  ['青石桥评估', '青石桥石材存在裂缝。'],
  ['夜间照明', '夜间照明成本上升。'],
  ['参观安排', '参观线路绕行原有石阶。'],
  ['青石桥限流', '青石桥每日将限制客流。'],
  ['植被调查', '沿岸植被调查已启动。'],
  ['展板设计', '展板使用当地花卉图案。'],
  ['青石桥施工', '青石桥西侧栈道需要维修。'],
  ['票务系统', '入园先到票务系统申请。'],
  ['ASR上线', 'ASR引擎上线后的首批数据。'],
  ['ASR词表', 'ASR更新工厂专用词表。'],
  ['ASR转写', 'ASR转写增加断句能力。'],
  ['ASR设备', 'ASR设备开放远程测试。'],
]
test('八个议题后同图产生第二核心，保留原始 ID 与手机显示状态', () => {
  const early = projectKnowledge(build(dual.slice(0, 8)))
  assert.deepEqual(
    cores(early).map((b) => b.label),
    ['青石桥'],
  )
  const result = projectKnowledge(build(dual), early)
  assert.deepEqual(
    cores(result).map((b) => b.label),
    ['青石桥', 'ASR'],
  )
  assert.equal(cores(result)[0].id, cores(early)[0].id)
  assert.deepEqual(result.diagnostics.promoted, [cores(result)[1].id])
  assert.equal(result.publicIds.get('p0-0'), early.publicIds.get('p0-0'))
  const map = audienceMap({ infinite: { graph: stabilizeField(planField(result.graph).graph) } })
  assert.ok(isPublicMap(map))
  assert.deepEqual(
    map.nodes
      .filter((n) => n.core)
      .map((n) => n.label)
      .sort(),
    ['ASR', '青石桥'],
  )
  assert.doesNotMatch(JSON.stringify(map), /sourceId|diagnostics|同一位讲者/u)
})
test('多次采集同一声段、隐私、撤回、临时语音和复用原话均不增加独立依据', () => {
  const prior = projectKnowledge(build(dual))
  for (const patch of [
    { private: true },
    { withdrawn: true },
    { provisional: true },
    { draft: true },
    { revision: 0 },
    { beginMs: 100000, endMs: 112000 },
    { text: dual[8][1] },
  ]) {
    const x = build(dual)
    Object.assign(x.rows[11], patch)
    const result = projectKnowledge(x, prior)
    assert.deepEqual(
      cores(result).map((b) => b.label),
      ['青石桥'],
      JSON.stringify(patch),
    )
  }
})
test('不相干的短词不引发跨领域归类', () => {
  const input = build([
    ['平台生态', '平台生态增加会员积分。'],
    ['池塘生态', '池塘生态依靠芦苇防护。'],
    ['生态承载', '生态承载限度取决于水土。'],
    ['生态农业', '生态农业种植无公害蔬菜。'],
    ['生涯规划', '生涯规划需要拿到学历。'],
    ['空间规划', '空间规划要留出公园。'],
    ['算法规划', '算法规划用动态方程。'],
    ['采购规划', '采购规划要满足库存量。'],
  ])
  const out = projectKnowledge(input)
  assert.ok(!out.graph.branches.some((b) => b.collection))
  assert.equal(cores(out).length, 0)
})
test('明确简称与新旧称的对应关系随冲突和撤回更新，保留具体事实', () => {
  const data = [['自动语音识别', '自动语音识别，简称ASR。'], ...dual.slice(8)]
  const first = projectKnowledge(build(data))
  const full = cores(first)[0]
  assert.equal(full?.label, '自动语音识别')
  assert.equal(full.groups.length, 5)
  const updated = build([...data, [null, '自动销售报告，简称ASR。']])
  const blocked = projectKnowledge(updated, first)
  assert.equal(cores(blocked).length, 0)
  assert.equal(blocked.graph.branches.length, 5)
  updated.rows.at(-1).private = true
  assert.equal(cores(projectKnowledge(updated, blocked))[0]?.label, '自动语音识别')
})
test('持续话题在三个独立议题后降低优先级，跨章节回访保留低权重核心', () => {
  const before = projectKnowledge(build(dual))
  const changed = projectKnowledge(
    build([
      ...dual,
      ['绘制海报', '绘制海报使用白色纸张。'],
      ['舞台搭建', '舞台搭建适当调整高低。'],
      ['现场调音', '现场调音持续半个小时。'],
    ]),
    before,
  )
  assert.deepEqual(
    cores(changed).map((b) => b.label),
    ['青石桥'],
  )
  assert.deepEqual(changed.diagnostics.retired, [cores(before)[1].id])
  assert.equal(changed.diagnostics.subjects.find((s) => s.term === 'ASR').reason, 'retired')
})
test('以两侧独立证据核对转述和反驳，排除伪因果及不明假设', () => {
  const pair = (text, a, b) => projectKnowledge(build([['客流变化', text, a, b]])).graph.links
  const source = '有人说冬季客流已经减少。可是我们不赞同，年票访客仍在增加。'
  assert.deepEqual(
    pair(source, '有人说冬季客流减少', '我们不赞同，年票访客仍增加').map((e) => e.kind),
    ['rebut'],
  )
  assert.deepEqual(pair(source, '冬季客流减少', '年票访客增加'), [])
  assert.deepEqual(pair('如果冬季客流减少，而且年票访客增加。', '冬季客流减少', '年票访客增加'), [])
  assert.deepEqual(pair('冬季客流减少，所以年票访客增加。', '冬季客流减少', '年票访客增加'), [])
  assert.deepEqual(
    pair('冬季客流减少，而且年票访客增加。', '冬季客流减少', '年票访客增加').map((e) => e.kind),
    ['parallel'],
  )
})

test('话题转折和演示指令不构成对比，相同维度或可比单位保留对照', () => {
  const pairs = (a, b, word = '可是') =>
    projectKnowledge(build([['观察', a + '。' + word + b + '。', a, b]])).graph.links.map((e) => e.kind)
  assert.deepEqual(pairs('生产线升级用了四个月', '请看右侧表格的标注'), [])
  assert.deepEqual(pairs('大家已经看完短片', '大家已经拿到问卷', '但是'), [])
  assert.deepEqual(pairs('主楼夏季能耗上升', '副楼夏季能耗下降', '然而'), ['compare'])
  assert.deepEqual(pairs('人工核对花了48分钟', '机器只用了3分钟'), ['compare'])
})

test('后句明确说步骤时允许前句省略量词，但不能把列举、跳号或跨说话人当步骤', () => {
  const kinds = (before, after, change = {}) => {
    const sample = build([
      ['选材', before + '，检查木料含水率。', '检查木料含水率'],
      ['制作', after + '，裁切桌面板材。', '裁切桌面板材'],
    ])
    Object.assign(sample.rows[1], change)
    return projectKnowledge(sample).graph.links.map((e) => e.kind)
  }
  assert.deepEqual(kinds('第一', '第二步'), ['progress'])
  assert.deepEqual(kinds('第一点', '第二点'), ['parallel'])
  assert.deepEqual(kinds('第一', '第二'), ['parallel'])
  assert.deepEqual(kinds('第一项', '第二步'), ['parallel'])
  assert.deepEqual(kinds('第一', '第三步'), [])
  assert.deepEqual(kinds('第一', '第二步', { speaker: '主持人' }), [])
  assert.deepEqual(kinds('第一', '第二步', { private: true }), [])
})

test('明确步骤和并列项有不同关系，跨段序号必须保留全部版本依赖', () => {
  const data = [
    ['调研', '第一步，收集设备样本。', '收集设备样本'],
    [null, '第二步。'],
    ['跟踪', '详细记录运行温度。', '详细记录运行温度'],
    ['建议', '第三点，延长售后服务。', '延长售后服务'],
  ]
  const first = projectKnowledge(build(data))
  assert.deepEqual(
    first.graph.links.map((e) => e.kind),
    ['progress', 'parallel'],
  )
  const progress = first.knowledge.edges[0]
  assert.deepEqual(
    progress.requires.map((r) => r.sourceId),
    ['s0', 's1'],
  )
  for (const change of [
    { private: true },
    { speaker: '其他发言者' },
    { order: 3 },
    { text: '第二步是不是先预约？' },
    { draft: true },
    { text: '第二步。', withdrawn: true },
    { text: '第四步。', revision: 2 },
  ]) {
    const changed = build(data)
    Object.assign(changed.rows[1], change)
    assert.ok(
      !projectKnowledge(changed, first).graph.links.some((e) => e.kind === 'progress'),
      JSON.stringify(change),
    )
  }
})
test('同一事实在不同音频窗复述或交错返回不会重复升格，同一时间只计一次', () => {
  const data = [
    ['访客登记', '访客登记开放自助办理，新增电子凭证。', '访客登记开放自助办理', '新增电子凭证'],
    ['访客登记', '访客登记增加英文指引，后台改为分区储存。', '访客登记增加英文指引', '后台改为分区储存'],
    ['访客登记', '访客登记延长开放时间。', '访客登记延长开放时间'],
  ]
  const input = build(data)
  const first = input.topics[0]
  first.refs = input.topics.flatMap((t) => t.refs)
  first.points = input.topics.flatMap((t) => t.points)
  input.topics = [first]
  input.rows.forEach((r, i) => Object.assign(r, { beginMs: 15000 * i, endMs: 15000 * (i + 1) }))
  input.now = 45000
  const enabled = projectKnowledge(input)
  assert.deepEqual(
    cores(enabled).map((b) => b.label),
    ['访客登记'],
  )
  assert.equal(enabled.diagnostics.topics[0].coverage.ms, 45000)
  assert.equal(enabled.diagnostics.topics[0].coverage.points, 5)
  const retry = projectKnowledge(input, enabled)
  assert.equal(retry.graph, enabled.graph)
  assert.deepEqual(retry.diagnostics.promoted, [])
  input.rows[2].beginMs = 0
  input.rows[2].endMs = 15000
  assert.deepEqual(cores(projectKnowledge(input, retry)), [])
})
test('拒绝有证据的连接后不能借主题聚合复活它，旧版本的拒绝不会篡改新证据', () => {
  const input = build([
    ['预算安排', '成本审查通过，而且财务人员已经签字。', '成本审查通过', '财务人员已经签字'],
  ])
  const first = projectKnowledge(input)
  const edge = first.knowledge.edges[0]
  assert.equal(edge.kind, 'parallel')
  input.actions = [{ op: 'reject', id: edge.id, refs: edge.refs }]
  const rejected = projectKnowledge(input, first)
  assert.deepEqual(rejected.graph.links, [])
  input.rows[0].revision = 2
  const later = projectKnowledge(input, rejected)
  assert.equal(later.graph.links[0].kind, 'parallel')
  assert.ok(later.diagnostics.relations.rejected.includes('stale_decision'))
})
test('无序或插入语不自动推断先后或因果，含问号和不确定立场不进入语义图', () => {
  const initial = ['展厅容量', '展厅预约已经开放。参观名额增加一倍。', '展厅预约已经开放', '参观名额增加一倍']
  for (const source of [
    initial[1],
    '展厅预约已经开放，然后参观名额增加一倍？',
    '有人说展厅预约已经开放，然后参观名额增加一倍。',
    '展厅预约已经开放，然后参观名额可能增加一倍。',
  ]) {
    const input = build([[initial[0], source, ...initial.slice(2)]])
    assert.ok(!projectKnowledge(input).graph.links.length, source)
  }
})
test('ASR 缩写不能匹配另一个单词内部，即使摘要沿用了旧缩写', () => {
  const input = build(dual)
  input.rows.at(-1).text = 'BASR设备开放远程测试。'
  const result = projectKnowledge(input)
  assert.deepEqual(
    cores(result).map((b) => b.label),
    ['青石桥'],
  )
  assert.ok(!result.graph.branches.some((b) => b.collection && b.groups.some((g) => g.label === 'ASR设备')))
})
