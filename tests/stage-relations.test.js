import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { publicStageGraph } from '../src/stageGraph.js'
import { attachEvents, eventKey } from '../src/meetingGraph.js'
import { engineRehearsal } from '../src/topicRehearsal.js'

const topic = (i, label, ...points) => ({ topicId: 't' + i, label, points })
const outline = [
  topic(1, '需求分析', '梳理约束', '用户访谈'),
  topic(2, '方案设计', '制作样稿'),
  topic(3, '验收评审', '核对结果'),
  topic(4, '交付上线', '回访用户'),
  topic(5, '投入成本', '核算预算'),
  topic(6, '服务质量', '体验反馈'),
]
const rows = (...lines) => lines.map((text) => (typeof text === 'string' ? { text } : text))
const session = (...lines) => ({ title: '项目例会', outline, records: rows(...lines), autoArt: false })
const show = (s, previous) => publicStageGraph(stageView(s), true, previous)
const run = (...lines) => show(session(...lines))
const edges = (g) => g.links.map(({ from, to, kind }) => [from, to, kind])
function check(g) {
  const visible = new Set()
  for (const b of g.branches) {
    visible.add(b.id)
    for (const group of b.groups) {
      if (group.label) visible.add(group.id)
      for (const point of group.items) visible.add(point.id)
    }
  }
  for (const link of g.links) {
    assert.deepEqual(Object.keys(link).sort(), ['from', 'kind', 'label', 'to'])
    assert.ok(visible.has(link.from) && visible.has(link.to))
    assert.notEqual(link.from, link.to)
    assert.match(link.label, /^[\p{Script=Han}]{2,8}$/u)
  }
  assert.deepEqual(Object.keys(g.weights).sort(), g.branches.map((b) => b.id).sort())
  for (const n of Object.values(g.weights)) assert.ok(n >= 0 && n <= 1)
  if (visible.size) assert.ok(visible.has(g.activeId))
}

test('Literal public endpoints express six different relationships, never a guessed causal order', () => {
  const g = run(
    '需求分析和方案设计是并列关系。',
    '先方案设计，再验收评审，最后交付上线。',
    '投入成本包含需求分析。',
    '方案设计和服务质量密切相关。',
    '对比投入成本与服务质量。',
    '验收评审服务于服务质量。',
  )
  check(g)
  assert.deepEqual(edges(g), [
    ['topic-t1', 'topic-t2', 'parallel'],
    ['topic-t2', 'topic-t3', 'progress'],
    ['topic-t3', 'topic-t4', 'progress'],
    ['topic-t5', 'topic-t1', 'contains'],
    ['topic-t2', 'topic-t6', 'related'],
    ['topic-t5', 'topic-t6', 'compare'],
    ['topic-t3', 'topic-t6', 'purpose'],
  ])
  assert.deepEqual(edges(run('需求分析属于投入成本。')), [['topic-t5', 'topic-t1', 'contains']])
  assert.deepEqual(edges(run('在需求分析的基础上，进一步方案设计。')), [['topic-t1', 'topic-t2', 'progress']])
  assert.deepEqual(
    edges(
      run(
        { text: '今天说需求分析。', at: '10:00' },
        { text: '接着谈方案设计。', at: '10:30' },
        '周一需求分析，周三方案设计。',
        '我提到需求分析和方案设计。',
        '第一步需求分析，第三步交付上线。',
        '先需求分析，再未知事项，最后交付上线。',
        '需求分析和交付上线这三项并列。',
        '需求分析是方案设计。',
      ),
    ),
    [],
  )
})

test('Named groups keep their topic ids. Cross-group steps use point ids even after reordering', () => {
  const base = session(
    '需求分析和方案设计归到前期准备。',
    '验收评审和交付上线归到项目交付。',
    '需求分析和验收评审并行推进。',
    '先用户访谈，再制作样稿，最后核对结果。',
    '方案设计属于前期准备。',
    '需求分析包含用户访谈。',
  )
  const g = show(base)
  check(g)
  assert.equal(g.branches.length, 4)
  assert.deepEqual(edges(g), [
    ['topic-t1', 'topic-t3', 'parallel'],
    ['topic-t1-p2', 'topic-t2-p1', 'progress'],
    ['topic-t2-p1', 'topic-t3-p1', 'progress'],
  ])
  const reordered = show(
    { ...base, outline: [topic(1, '需求分析', '用户访谈', '梳理约束'), ...outline.slice(1)] },
    g,
  )
  assert.deepEqual(edges(reordered), edges(g))
  const restored = show({ ...base, records: base.records.slice(2, 4) }, reordered)
  assert.equal(restored.branches.length, 6)
  assert.deepEqual(edges(restored), edges(g))
  const deleted = show({ ...base, outline: [topic(1, '需求分析', '梳理约束'), ...outline.slice(1)] }, g)
  check(deleted)
  assert.equal(deleted.links.length, 1)
})

test('A verified common purpose persists outside the spotlight and is counted once after regrouping', () => {
  const s = engineRehearsal(4)
  const now = show(s)
  const later = show(
    {
      ...s,
      records: s.records.concat(rows('我们继续讨论别的事项。', '补充一点。', '稍后再谈。', '先看下一项。')),
    },
    now,
  )
  for (const g of [now, later]) {
    check(g)
    assert.equal(g.branches.length, 9)
    assert.deepEqual(
      edges(g),
      [6, 7, 8].map((n) => ['topic-t' + n, 'subject-安全离场', 'purpose']),
    )
    assert.ok(g.weights['subject-安全离场'] > g.weights['topic-t6'])
  }
  const grouped = show(engineRehearsal(5), later)
  const revisit = show(engineRehearsal(6), grouped)
  for (const g of [grouped, revisit]) {
    check(g)
    assert.equal(g.branches.filter((b) => b.id === 'subject-安全离场').length, 1)
    assert.equal(g.links.length, 0)
  }
  assert.equal(revisit.activeId, 'topic-t3-p2')
  const existing = run('需求分析、方案设计和验收评审都是为了服务质量。')
  assert.equal(existing.branches.length, outline.length)
  assert.deepEqual(
    existing.links.map((f) => f.to),
    ['topic-t6', 'topic-t6', 'topic-t6'],
  )
  const undone = show({ ...s, records: s.records.concat(rows('刚才说错了，我收回安全离场这个目标。')) }, now)
  assert.deepEqual(undone.links, [])
  assert.equal(
    undone.branches.some((b) => b.label === '安全离场'),
    false,
  )
})

test('The presenter can reject a specific grouping without losing other explicit memberships', () => {
  const s = session('服务质量包含验收评审和交付上线。', '投入成本包含方案设计。')
  const accepted = stageView(s)
  const [group] = accepted.structure.groups
  const g = show({ ...s, rejectedGroups: [group.signature] })
  check(g)
  assert.equal(g.branches.length, 6)
  assert.deepEqual(edges(g), [['topic-t5', 'topic-t2', 'contains']])
})

test('Approved step order follows the actual utterance, comparison never implies a causal edge', () => {
  const quote = '准备环节的顺序是先需求分析再方案设计。'
  const other = '我们来对比验收评审和交付上线的费用。'
  const s = session(quote, other)
  const events = [
    { intent: 'associate', concept: '准备环节', relation: '先后', topicIds: ['t2', 't1'], ref: 0, quote },
    { intent: 'compare', concept: '费用', relation: '对比', topicIds: ['t3', 't4'], ref: 1, quote: other },
  ]
  const semanticEvents = attachEvents(s, events, [0, 1], 'test')
  const auto = show({ ...s, semanticEvents })
  assert.deepEqual(edges(auto), [['topic-t3', 'topic-t4', 'compare']])
  const accepted = show({ ...s, semanticEvents, acceptedEvents: [eventKey(semanticEvents[0])] })
  assert.deepEqual(edges(accepted), [
    ['topic-t1', 'topic-t2', 'progress'],
    ['topic-t3', 'topic-t4', 'compare'],
  ])
  assert.doesNotMatch(JSON.stringify(accepted.links), /准备环节|费用|因果|证据/u)
})

test('Only confirmed implicit claims are shown. Changes to evidence invalidate their exact endpoints', () => {
  const quote = '这两项都是为了节约成本。'
  const s = session(quote)
  const event = {
    intent: 'associate',
    concept: '节约成本',
    topicIds: ['t1', 't2'],
    relation: '共同目的',
    ref: 0,
    quote,
  }
  const semanticEvents = attachEvents(s, [event], [0], 'test')
  const key = eventKey(semanticEvents[0])
  const base = { ...s, semanticEvents }
  assert.deepEqual(show(base).links, [])
  const accepted = { ...base, acceptedEvents: [key] }
  const g = show(accepted)
  check(g)
  assert.equal(g.links.length, 2)
  assert.doesNotMatch(
    JSON.stringify(g),
    /这两项|quote|evidence|topicIds|speaker|origin|approved|priority|结构化/u,
  )
  for (const patch of [
    { dismissedEvents: [key] },
    { records: rows('我说错了。') },
    { needsReview: true },
    { summaryReview: '待核对' },
  ]) {
    const result = show({ ...accepted, ...patch }, g)
    assert.deepEqual(result.links, [])
    assert.doesNotMatch(JSON.stringify(result), /节约成本/u)
  }
  const stale = publicStageGraph({ ...stageView(accepted), records: rows('证据已替换。') }, true, g)
  assert.deepEqual(stale.links, [])
  assert.doesNotMatch(JSON.stringify(stale), /节约成本/u)
})

test('Repetitions, reverse mentions, negations and corrections are replayed in the appropriate scope', () => {
  const base = ['需求分析与方案设计并列。', '方案设计和需求分析并列。', '验收评审与交付上线相关。']
  assert.equal(run(...base).links.length, 2)
  assert.deepEqual(edges(run(...base, '刚才我收回。')), [['topic-t1', 'topic-t2', 'parallel']])
  assert.deepEqual(edges(run(...base, '需求分析与方案设计不是并列的。')), [
    ['topic-t3', 'topic-t4', 'related'],
  ])
  assert.deepEqual(edges(run('先需求分析，再方案设计。', '更正，先方案设计再需求分析。')), [
    ['topic-t2', 'topic-t1', 'progress'],
  ])
  assert.deepEqual(edges(run('需求分析和方案设计并列。', '需求分析和方案设计不是并列，而是相互关联。')), [
    ['topic-t1', 'topic-t2', 'related'],
  ])
  assert.deepEqual(edges(run('先需求分析，再方案设计。', '撤销需求分析和方案设计的先后关系。')), [])
  assert.deepEqual(edges(run('需求分析与方案设计相关。', '需求分析与方案设计无关。')), [])
})

test('Uncertain, withheld, ambiguous or not-yet-introduced statements never create public endpoints', () => {
  const text = '需求分析和方案设计并列。'
  const result = run(
    { text, partial: true },
    { text, final: false },
    { text, speakerReview: true },
    '如果' + text,
    '可能' + text,
    '建议' + text,
    '需求分析和方案设计并列吗？',
    '保密，' + text,
    '仅供内部。' + text,
    '请勿展示。' + text,
    { text: '需求分析和方案设计都是为了小孟的账户。', speaker: '小孟' },
    '需求分析和方案设计都是为了手机号13800000000。',
  )
  assert.deepEqual(result.links, [])
  assert.doesNotMatch(JSON.stringify(result), /小孟|账户|手机号|13800000000|保密|请勿|仅供内部/u)
  const duplicate = show({
    ...session('先用户访谈，再制作样稿。'),
    outline: [...outline, topic(7, '研究', '用户访谈')],
  })
  assert.deepEqual(duplicate.links, [])
  const late = show({ ...session(text, '方案设计以后再说。'), sources: { 方案设计: [1] } })
  assert.deepEqual(late.links, [])
  const before = show({ ...session(text), outline: [...outline, topic(7, '需求分析')] })
  assert.deepEqual(before.links, [])
})

test('A long meeting stays sparse and keeps each weight and each edge bound to visible ids', () => {
  const all = Array.from({ length: 80 }, (_, i) =>
    topic(i + 1, '议题' + (i + 1), ...Array.from({ length: 6 }, (_, j) => '要点' + (i + 1) + '-' + (j + 1))),
  )
  const records = Array.from({ length: 1000 }, () => ({ text: '议题1与议题80并列。' }))
  records.push({ text: '先要点77-6，再要点1-1。' })
  const g = publicStageGraph({ title: '长会议', outline: all, records, page: 16 }, true)
  check(g)
  assert.equal(g.branches.length, 80)
  assert.deepEqual(edges(g), [
    ['topic-t1', 'topic-t80', 'parallel'],
    ['topic-t77-p6', 'topic-t1-p1', 'progress'],
  ])
  assert.ok(g.weights['topic-t1'] > g.weights['topic-t3'])
  const empty = publicStageGraph({ title: '空会', outline: [], records: [] }, true, g)
  assert.deepEqual(empty.links, [])
  assert.deepEqual(empty.weights, {})
  assert.equal(empty.activeId, 'root')
})

test('Numbered steps can span utterances but require an uninterrupted ordered run by the same speaker', () => {
  const first = { text: '第一步，用户访谈。', speaker: '小王' }
  const second = { text: '第二步，制作样稿。', speaker: '小王' }
  const third = { text: '第三步，核对结果。', speaker: '小王' }
  const start = run(first)
  const middle = show(session(first, second), start)
  assert.equal(middle.activeId, 'topic-t2-p1')
  const end = show(session(first, second, third), middle)
  assert.equal(end.activeId, 'topic-t3-p1')
  assert.deepEqual(edges(end), [
    ['topic-t1-p2', 'topic-t2-p1', 'progress'],
    ['topic-t2-p1', 'topic-t3-p1', 'progress'],
  ])
  assert.deepEqual(edges(run('第一步，用户访谈；第二步，制作样稿。第三步，核对结果。')), edges(end))
  assert.deepEqual(edges(run(first, third)), [])
  assert.deepEqual(edges(run(first, { ...second, speaker: '小李' }, third)), [])
  assert.deepEqual(edges(run(first, { text: '还没有核对。', partial: true }, second)), [])
  assert.deepEqual(edges(run('第一，需求分析。', '第二，方案设计。')), [])
})

test('Multiple goals coexist, share a topic, and keep ids across a change of emphasis', () => {
  const lines = ['需求分析和方案设计都是为了节约成本。', '方案设计和验收评审都是为了提升体验。']
  const a = run(lines[0])
  const b = show(session(...lines), a)
  const c = show(session(...lines, '我们回到投入成本。'), b)
  for (const g of [b, c]) {
    check(g)
    assert.equal(g.branches.length, 8)
    assert.deepEqual(
      g.links.map((f) => f.to),
      ['subject-节约成本', 'subject-节约成本', 'subject-提升体验', 'subject-提升体验'],
    )
    assert.equal(g.links.filter((f) => f.from === 'topic-t2').length, 2)
  }
  const changed = show(session(...lines, '我收回提升体验这个目标。'), c)
  check(changed)
  assert.deepEqual(edges(changed), edges(a))
  assert.equal(changed.branches.length, 7)
})

test('Withdrawals cannot erase a different relation, and explicit membership stays acyclic', () => {
  const relation = '需求分析和方案设计有关联。'
  assert.deepEqual(edges(run(relation, '需求分析和其他内容没有关系。')), edges(run(relation)))
  assert.deepEqual(edges(run(relation, '我没有撤回需求分析和方案设计的关联。')), edges(run(relation)))
  const g = run('需求分析包含方案设计。', '方案设计包含验收评审。', '验收评审包含需求分析。')
  assert.deepEqual(edges(g), [
    ['topic-t1', 'topic-t2', 'contains'],
    ['topic-t2', 'topic-t3', 'contains'],
  ])
})
