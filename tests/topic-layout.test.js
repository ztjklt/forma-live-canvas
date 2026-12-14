import test from 'node:test'
import assert from 'node:assert/strict'
import { connector, createMap, getCamera } from '../src/model.js'
import { overviewNodes } from '../src/overview.js'
import { topicFrame, topicTiming, topicTransitions } from '../src/stageMotion.js'

const root = createMap()[0]
const names = [
  '乐队演出',
  '摊位安排',
  '饮水点',
  '志愿者',
  '停车位',
  '散场时间',
  '末班车',
  '出口照明',
  '安全离场',
]
const agenda = (count = 8) =>
  Array.from({ length: count }, (_, i) => ({
    topicId: 't' + (i + 1),
    label: names[i] || '议题' + (i + 1),
    points: ['位置已确认'],
  }))
const goal = {
  label: '安全离场',
  index: -1,
  children: [6, 7, 5],
  relation: '共同目的',
  explicit: false,
  count: 1,
}
const group = { label: goal.label, head: -1, children: goal.children, count: 2 }
const position = ({ x, y }) => [x, y]
const at = (nodes, id) => nodes.find((n) => n.id === id)
const layout = (structure = {}, narrow = false, outline = agenda(), positions = {}) =>
  overviewNodes({ outline, structure }, root, positions, narrow)

function checkMap(nodes) {
  assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length)
  for (const [i, n] of nodes.entries()) {
    assert.ok([n.x, n.y, n.w, n.h].every(Number.isFinite))
    if (i) assert.doesNotMatch(connector(at(nodes, n.parentId || 'root'), n).d, /undefined|NaN|Infinity/)
    for (const prev of nodes.slice(0, i)) {
      assert.ok(
        Math.abs(n.x - prev.x) * 2 >= n.w + prev.w || Math.abs(n.y - prev.y) * 2 >= n.h + prev.h,
        n.label + ' overlaps ' + prev.label,
      )
    }
  }
}

for (const narrow of [false, true]) {
  const format = narrow ? 'portrait' : 'landscape'
  test(format + ' keeps the original four quadrants while growing one topic at a time', () => {
    const branches = createMap().filter((n) => n.kind === 'branch')
    let before = []
    for (let count = 1; count <= 12; count++) {
      const nodes = layout({}, narrow, agenda(count))
      for (const old of before) assert.deepEqual(position(at(nodes, old.id)), position(old))
      for (const [i, card] of nodes.slice(1, 5).entries()) {
        assert.deepEqual(position(card).map(Math.sign), position(branches[i]).map(Math.sign))
      }
      checkMap(nodes)
      before = nodes
    }
  })

  test(format + ' keeps parallel topics in place and labels the purpose without reparenting', () => {
    const before = layout({}, narrow)
    const spotlight = layout({ spotlight: goal }, narrow)
    const lead = spotlight.find((n) => n.cue === 'lead')
    assert.equal(lead.label, goal.label)
    assert.equal(lead.note, '共同目的 · 3 项')
    assert.equal(lead.section, undefined)
    assert.equal(!!lead.banner, !narrow)
    assert.equal(spotlight.filter((n) => n.cue === 'related').length, 3)
    for (const old of before.slice(1)) {
      const n = at(spotlight, old.id)
      assert.deepEqual(position(n), position(old))
      assert.equal(n.parentId, undefined)
      assert.equal(n.group, old.group)
      assert.equal(n.hue, old.hue)
      if (goal.children.includes(n.topicIndex)) assert.equal(n.note, '为了安全离场')
    }
    const grouped = layout({ groups: [group] }, narrow)
    const hub = at(grouped, lead.id)
    assert.equal(hub.section, 3)
    assert.equal(grouped.filter((n) => n.parentId === hub.id).length, 3)
    assert.ok(grouped.every((n) => !n.cue))
    for (const old of before.slice(1, 6)) assert.deepEqual(position(at(grouped, old.id)), position(old))
    checkMap(spotlight)
    checkMap(grouped)
  })

  test(format + ' uses one existing ninth topic for explicit emphasis, repetition, and grouping', () => {
    const outline = agenda(9)
    const focus = { label: goal.label, count: 4 }
    const spotlight = { ...goal, index: 8, children: [], explicit: true, relation: '重点' }
    const emphasized = layout({ spotlight }, narrow, outline)
    const repeated = layout({ focus }, narrow, outline)
    const both = layout({ focus, spotlight: { ...spotlight, index: -1 } }, narrow, outline)
    const grouped = layout({ groups: [{ ...group, head: 8 }] }, narrow, outline)
    for (const nodes of [emphasized, repeated, both, grouped]) {
      assert.equal(nodes.length, 10)
      assert.deepEqual(
        nodes.filter((n) => n.label === goal.label).map((n) => n.id),
        ['topic-t9'],
      )
      checkMap(nodes)
    }
    assert.equal(at(emphasized, 'topic-t9').note, '讲者强调')
    assert.equal(at(both, 'topic-t9').cue, 'lead')
    assert.equal(at(repeated, 'topic-t9').emphasis.level, 2)
    assert.equal(at(grouped, 'topic-t9').section, 3)
    assert.equal(grouped.filter((n) => n.parentId === 'topic-t9').length, 3)
    for (const old of repeated.slice(1, 6)) assert.deepEqual(position(at(grouped, old.id)), position(old))
  })

  test(format + ' reserves stable slots across insertion, deletion and reorder', () => {
    const old = layout({}, narrow)
    const outline = agenda(9)
    outline.splice(3, 1)
    const changed = layout({}, narrow, outline.reverse())
    for (const n of changed.slice(1)) {
      if (n.id === 'topic-t9') continue
      assert.deepEqual(position(n), position(at(old, n.id)))
      assert.equal(n.hue, at(old, n.id).hue)
    }
    checkMap(changed)
  })

  test(format + ' dense multi-family views keep finite and disjoint cards', () => {
    for (let count = 9; count <= 20; count++) {
      const outline = agenda(count)
      const structure = {
        groups: [group, { label: '后勤', head: -1, children: [1, 2, 4] }],
        spotlight: { label: '场地', index: -1, children: [0, 3], relation: '对比' },
      }
      const nodes = layout(structure, narrow, outline)
      assert.equal(at(nodes, 'topic-t1').note, '对比 · 场地')
      checkMap(nodes)
    }
  })
}

test('manual coordinates take priority without moving unaffected cards or changing identity', () => {
  const original = layout()
  const reserved = at(original, 'topic-t5')
  const overrides = {
    'topic-t2': { x: reserved.x, y: reserved.y, id: 'x', w: 0, label: 'edited' },
    'topic-t3': { x: 0, y: 0 },
    'topic-t4': { x: NaN, y: Infinity },
  }
  const placed = layout({}, false, agenda(), overrides)
  const manual = at(placed, 'topic-t2')
  assert.deepEqual(position(manual), position(reserved))
  assert.equal(manual.label, '摊位安排')
  assert.equal(manual.w, 206)
  assert.notDeepEqual(position(at(placed, 'topic-t5')), position(reserved))
  for (const id of ['topic-t1', 'topic-t4', 'topic-t6', 'topic-t7', 'topic-t8'])
    assert.deepEqual(position(at(placed, id)), position(at(original, id)))
  checkMap(placed)
  checkMap(layout({ groups: [group] }, false, agenda(), overrides))
})

test('a visible excerpt headline can be highlighted in place without creating a duplicate', () => {
  const outline = [{ topicId: 't1', label: '片段 1', points: [] }]
  const emphasis = { '片段 1': { term: '安全离场', count: 4, level: 2 } }
  const nodes = overviewNodes(
    { outline, emphasis, structure: { spotlight: { ...goal, children: [], explicit: true } } },
    root,
  )
  assert.equal(nodes.length, 2)
  assert.equal(nodes[1].label, '片段 1')
  assert.equal(nodes[1].headline, goal.label)
  assert.equal(nodes[1].cue, 'lead')
})

test('movement is limited to changed cards and reconnects their strokes in map coordinates', () => {
  const from = layout({ spotlight: goal })
  const to = layout({ groups: [group] })
  const changes = topicTransitions(from, to)
  assert.equal(changes.size, 4)
  assert.equal(changes.get('topic-t6').duration, topicTiming.group)
  const start = topicFrame(changes, 0)
  const middle = topicFrame(changes, topicTiming.group / 2)
  assert.equal(start.get('topic-t6').wireOpacity, 0)
  assert.equal(middle.get('topic-t6').wireOpacity, 0.5)
  assert.equal(middle.get('subject-安全离场').cardOpacity, 0)
  const child = at(to, 'topic-t6')
  const frame = { ...child, ...middle.get(child.id) }
  assert.equal(frame.x, (child.x + at(from, child.id).x) / 2)
  const parent = { ...at(to, child.parentId), ...middle.get(child.parentId) }
  const edge = connector(parent, frame)
  assert.equal(edge.x2, frame.x - frame.w / 2 + 1)
  assert.equal(edge.y2, frame.y)
  assert.equal(topicFrame(changes, topicTiming.group).size, 0)
  assert.equal(topicTransitions(to, to).size, 0)
  const narrow = layout({ groups: [group] }, true)
  assert.equal(topicTransitions(to, narrow).get('topic-t6').duration, topicTiming.reflow)
})

test('visible cards clear the cover throughout regrouping, including an entirely new parent', () => {
  const to = layout({ groups: [group] })
  for (const from of [
    layout({ spotlight: goal }),
    layout(),
    layout({ focus: { label: goal.label, count: 4 } }),
  ]) {
    const transitions = topicTransitions(from, to)
    for (let t = 0; t <= topicTiming.group; t += 15) {
      const frame = topicFrame(transitions, t)
      const cards = to.map((n) => ({ ...n, ...frame.get(n.id) })).filter((n) => n.cardOpacity !== 0)
      for (const [i, a] of cards.entries()) {
        for (const b of cards.slice(0, i)) {
          assert.ok(
            Math.abs(a.x - b.x) * 2 >= a.w + b.w || Math.abs(a.y - b.y) * 2 >= a.h + b.h,
            a.id + ' and ' + b.id + ' at ' + t,
          )
        }
      }
    }
  }
})

test('portrait family rails stay inside the fitted view even near the landscape breakpoint', () => {
  const nodes = layout({ groups: [{ ...group, head: 8 }] }, true, agenda(9))
  for (const w of [320, 390, 539]) {
    const camera = getCamera(nodes, 'root', { x: w / 2, y: 650, w, h: 1300 })
    for (const n of nodes.filter((n) => n.parentId)) {
      const path = connector(at(nodes, n.parentId), n)
      const rail = Number(path.d.match(/ H(-?\d+)/)[1])
      const x = rail * camera.s + camera.x
      assert.ok(x > 2 && x < w - 2)
    }
  }
})

test('return and emphasis keep the same center, with distinct transition durations', () => {
  const base = layout()
  const lead = layout({ spotlight: { label: names[1], index: 1, children: [], explicit: true } })
  assert.equal(topicTransitions(base, lead).get('topic-t2').duration, topicTiming.focus)
  for (const point of [0, -1]) {
    const revisit = layout({ revisit: { topic: 1, point } })
    assert.equal(at(revisit, 'topic-t2').cue, 'return')
    assert.equal(topicTransitions(base, revisit).get('topic-t2').duration, topicTiming.return)
    assert.deepEqual(position(at(revisit, 'topic-t2')), position(at(base, 'topic-t2')))
  }
})
