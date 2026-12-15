import test from 'node:test'
import assert from 'node:assert/strict'
import { planField } from '../src/engine/plan.js'
import { enclose, layoutField, stabilizeField } from '../src/fieldLayout.js'
import { insideFrame, fieldViewport, resolveFieldView, sceneFlight } from '../src/fieldCamera.js'
import { continuousScale } from '../src/continuousCanvas.js'

const b = (id, n, core = false) => ({
  id,
  label: '议题' + id,
  core,
  groups: [
    {
      items: Array.from({ length: n }, (_, i) => ({
        id: id + i,
        text: '收到了第' + (i + 1) + '次回应',
        role: 'claim',
      })),
    },
  ],
})
const graph = (branches, activeId, links = []) => ({
  engineVersion: 2,
  revision: 1,
  branches,
  activeId,
  links,
})
const arrange = (g, old) => stabilizeField(planField(g).graph, old)
const pair = (from, to, kind, label) => ({ from, to, kind, label })
const noCollision = (w) => {
  for (const [i, n] of w.nodes.entries()) {
    for (const p of w.nodes.slice(0, i)) {
      assert.ok(
        2 * Math.abs(n.x - p.x) >= n.w + p.w || 2 * Math.abs(n.y - p.y) >= n.h + p.h,
        n.id + ' / ' + p.id,
      )
    }
  }
}

test('P4 · a semantic pair uses an aligned row in reading order, independent of the topic slot', () => {
  for (const [kind, label] of [
    ['compare', '对比'],
    ['parallel', '并列'],
    ['condition', '条件'],
    ['progress', '先后'],
    ['rebut', '反驳'],
  ]) {
    for (const id of ['A', 'B']) {
      const g = graph([b('A', 3), b('B', 3)], id + '2', [pair(id + '2', id + '0', kind, label)])
      const world = layoutField(arrange(g))
      const first = world.byId.get(id + '2')
      const second = world.byId.get(id + '0')
      assert.equal(first.y, second.y)
      assert.equal(first.x < second.x, kind !== 'rebut')
      assert.equal(first.h, second.h)
      assert.equal(first.composition, kind)
      const arrow = world.wires.find((e) => e.kind === kind)
      assert.equal(arrow.label, label)
      assert.ok(arrow.caption)
      noCollision(world)
    }
  }
})

test('P4 · a later independent core keeps the eight earlier statements and their locations', () => {
  const early = graph([b('A', 8), b('B', 2)], 'A7')
  const one = arrange(early)
  const later = graph([b('A', 8), b('B', 2), b('C', 4, true)], 'C3', [
    pair('C3', 'A3', 'support', '支持'),
    pair('A2', 'C0', 'example', '举例'),
  ])
  const two = arrange(later, one)
  const before = layoutField(one)
  const after = layoutField(two)
  for (const old of before.nodes) {
    const next = after.byId.get(old.id)
    assert.deepEqual([old.x, old.y], [next.x, next.y])
  }
  assert.ok(after.byId.get('C').priority)
  assert.equal(after.nodes.filter((n) => n.owner === 'A').length, 9)
  assert.equal(after.wires.filter((e) => !e.implicit).length, 2)
  assert.deepEqual(after.nodes, layoutField(JSON.parse(JSON.stringify(two))).nodes)
  noCollision(after)
})

test('P4 · a collection can itself be a core. Presentation and phone see the same group IDs at different zooms', () => {
  const items = [b('G', 2), b('H', 3), b('J', 1), b('K', 4)].map((group) => ({
    id: group.id,
    label: group.label,
    items: group.groups[0].items,
  }))
  const g = graph(
    [{ id: 'A', label: '公众讨论', core: true, collection: true, groups: items }, b('B', 2, true)],
    'K3',
  )
  const world = layoutField(arrange(g))
  assert.deepEqual(
    world.nodes.filter((n) => n.priority).map((n) => n.id),
    ['A', 'B'],
  )
  assert.ok(world.zones.some((z) => z.owner === 'A' && z.priority))
  assert.equal(world.byId.get('K3').owner, 'A')
  assert.equal(world.byId.get('K3').inside, 'K')
  noCollision(world)
  for (const [w, h] of [
    [1920, 1080],
    [390, 844],
    [320, 690],
  ]) {
    const v = resolveFieldView(world, null, w, h)
    const n = world.byId.get('K3')
    assert.ok(insideFrame(n, v, w, h))
    assert.ok(n.font * continuousScale(v, w, h) >= Math.min(32, Math.max(16, w / 52)))
    const manual = resolveFieldView(world, { focusId: 'A' }, w, h)
    for (const group of items) assert.ok(insideFrame(world.byId.get(group.id), manual, w, h))
  }
})

test('P4 · a long jump shows both sections at mid-flight and lands on the exact new frame', () => {
  for (const [w, h] of [
    [1920, 1080],
    [390, 844],
  ]) {
    const from = { x: 25, y: 240, k: 1.2 },
      to = { x: 14900, y: -9000, k: 1.9 }
    const start = fieldViewport(from, w, h),
      end = fieldViewport(to, w, h)
    const region = enclose([start, end])
    const mid = sceneFlight(from, to, 0.5, w, h)
    assert.ok(insideFrame(region, mid, w, h))
    assert.deepEqual(sceneFlight(from, to, 0, w, h), from)
    assert.deepEqual(sceneFlight(from, to, 1, w, h), to)
    for (let k = 0; k <= 100; k++) {
      const frame = sceneFlight(from, to, k / 100, w, h)
      assert.ok(Number.isFinite(frame.x + frame.y + frame.k) && frame.k > 0)
    }
  }
})
