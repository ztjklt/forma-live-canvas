import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { fieldFocus, insideFrame, resolveFieldView, bridgeReading, arcReading } from '../src/fieldCamera.js'
import { continuousScale } from '../src/continuousCanvas.js'
import { planField } from '../src/engine/plan.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import { isPublicMap } from '../server/mapRoom.js'

const branch = (id, label, groups) => ({
  id,
  label,
  arc: true,
  collection: true,
  core: true,
  groups: Array.from({ length: groups }, (_, i) => ({
    id: id + 'g' + i,
    label: '观众反馈与改进建议' + (i + 1),
    items: Array.from({ length: 1 + (i % 6) }, (_, j) => ({
      id: id + 'p' + i + '-' + j,
      text: '第' + (i + 1) + '期调查有' + (j + 8) + '人希望馆藏开放更长时间',
      role: 'claim',
      cue: i * 21 + j,
    })),
  })),
})
function fixture(n = 25) {
  const graph = {
    engineVersion: 2,
    revision: n,
    title: '展馆方案年度回顾',
    branches: [branch('a', '室内陈列', n), branch('b', '户外互动', 7), branch('c', '经费与人力', 3)],
    links: [{ from: 'ap1-0', to: 'ap1-1', kind: 'parallel', label: '并列' }],
    activeId: 'bp6-0',
  }
  graph.branches[1].groups[6].items[0].text = '两种活动都鼓励儿童互动'
  return graph
}
const plan = (graph, old) => stabilizeField(planField(graph).graph, old)
const screens = [
  [1920, 1080],
  [1360, 768],
  [390, 844],
  [320, 640],
  [812, 375],
]
const separate = (nodes) => {
  for (const [i, a] of nodes.entries())
    for (const b of nodes.slice(0, i)) {
      assert.ok(
        Math.abs(a.x - b.x) * 2 >= a.w + b.w - 0.01 || Math.abs(a.y - b.y) * 2 >= a.h + b.h - 0.01,
        a.id + '/' + b.id,
      )
    }
}
test('large sections retain their public IDs, nearby pairs, cue points and prior positions on append', () => {
  const first = plan(fixture(24))
  const last = plan(fixture(25), first)
  const before = layoutField(first)
  const world = layoutField(last)
  separate(world.nodes)
  for (const n of before.nodes) {
    const b = world.byId.get(n.id)
    assert.equal(b.cue, n.cue)
    if (b.kind !== 'core') assert.deepEqual([b.x, b.y], [n.x, n.y])
  }
  assert.equal(world.byId.get('ap1-0').y, world.byId.get('ap1-1').y)
  assert.equal(world.byId.get('ap24-0').inside, 'ag24')
  assert.deepEqual(layoutField(JSON.parse(JSON.stringify(last))).nodes, world.nodes)
  const map = audienceMap({ infinite: { graph: last } })
  assert.ok(isPublicMap(map))
  assert.equal(map.nodes.length, world.nodes.length)
  assert.equal(map.nodes.filter((n) => n.core).length, 3)
  assert.equal(map.links.filter((n) => n.kind === 'parallel').length, 1)
})

test('a long sequence never forces unreadable automatic crops or cropped focus on a phone', () => {
  const world = layoutField(plan(fixture()))
  for (const [w, h] of screens)
    for (const point of world.nodes.filter((n) => n.kind === 'note')) {
      const cam = fieldFocus(world, point.id, w, h, true)
      assert.ok(insideFrame(point, cam, w, h), [w, h, point.id].join(' / '))
      assert.ok(
        point.font * continuousScale(cam, w, h) >=
          Math.min(32, Math.max(16, Math.min(w / 52, h / 30))) - 0.01,
        [w, h, point.id].join(' / '),
      )
    }
})

test('the two endpoints and statement share one readable projection, with no duplicated map objects', () => {
  const g = fixture()
  const normal = layoutField(plan(g))
  g.bridge = {
    from: 'a',
    to: 'b',
    label: '对照',
    kind: 'compare',
    focus: g.activeId,
    fromPoint: 'ap2-1',
    toPoint: 'bp1-0',
  }
  const view = planField(g)
  assert.deepEqual(view.companions, ['a', 'b'])
  const world = layoutField(stabilizeField(view.graph))
  assert.deepEqual(world.nodes, normal.nodes)
  for (const [w, h] of screens) {
    const lens = bridgeReading(world, w, h)
    assert.deepEqual(lens.view, resolveFieldView(world, null, w, h))
    assert.deepEqual(lens.boxes.map((b) => b.id).sort(), [g.activeId, 'a', 'b', 'ap2-1', 'bp1-0'].sort())
    separate([...lens.boxes, lens.caption])
    for (const b of lens.boxes) {
      assert.ok(Math.abs(b.x) * 2 + b.w <= w && Math.abs(b.y) * 2 + b.h <= h)
      assert.ok(insideFrame(world.byId.get(b.id), lens.view, w, h))
    }
    assert.notDeepEqual(resolveFieldView(world, { focusId: g.activeId }, w, h), lens.view)
  }
  assert.equal(planField(g, view, null, { manual: true }).graph.bridge, undefined)
  for (const patch of [{ from: 'missing' }, { from: 'b' }, { focus: 'ap2-1' }]) {
    const invalid = layoutField(plan({ ...g, bridge: { ...g.bridge, ...patch } }))
    assert.equal(bridgeReading(invalid, 1920, 1080), null)
  }
})

test('returning to a long topic keeps the full area visible but selects legible original headlines', () => {
  const g = fixture()
  g.activeId = 'a'
  const world = layoutField(plan(g))
  for (const [w, h] of screens) {
    const lens = arcReading(world, w, h)
    const view = resolveFieldView(world, null, w, h)
    assert.deepEqual(view, lens.view)
    for (const n of world.nodes.filter((n) => n.owner === 'a')) assert.ok(insideFrame(n, view, w, h))
    separate(lens.boxes)
    assert.ok(lens.boxes.some((b) => b.id === 'ag24'))
    assert.ok(lens.boxes.some((b) => b.id === 'ag0'))
    assert.ok(lens.boxes.every((b) => world.byId.has(b.id) && Math.abs(b.y) * 2 + b.h <= h))
  }
})
