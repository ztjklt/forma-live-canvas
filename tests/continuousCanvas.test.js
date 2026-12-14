import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bindContinuousGestures,
  continuousScale,
  fitContinuous,
  hitContinuous,
  interpolateCamera,
  interpolateWorld,
  layoutContinuousGraph,
  zoomContinuous,
} from '../src/continuousCanvas.js'

const topic = (i) => ({
  id: 'branch-' + i,
  label: '话题 ' + i,
  groups: [
    { items: [{ id: 'point-' + i, text: '这是第 ' + i + ' 个话题中的一个比较长的要点' }, '补充说明'] },
  ],
})
const graph = (n) => ({ title: '现场记录', branches: Array.from({ length: n }, (_, i) => topic(i)) })
const approx = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, x + ' ≠ ' + y)
function visible(view, width, height, n) {
  const scale = continuousScale(view, width, height)
  assert.ok((Math.abs(n.x - view.x) + n.w / 2) * scale <= width / 2 + 0.001, n.id + ' width')
  assert.ok((Math.abs(n.y - view.y) + n.h / 2) * scale <= height / 2 + 0.001, n.id + ' height')
  if (n.image) {
    assert.ok((Math.abs(n.ix - view.x) + 158) * scale <= width / 2 + 0.001, n.id + ' image width')
    assert.ok((Math.abs(n.iy - view.y) + 104) * scale <= height / 2 + 0.001, n.id + ' image height')
  }
}

test('A long speech uses the width of the wall while retaining every sibling and its parent', () => {
  const world = layoutContinuousGraph(graph(48))
  const topics = world.nodes.filter((n) => n.type === 'branch')
  assert.equal(topics.length, 48)
  assert.equal(new Set(topics.map((t) => t.x)).size, 4)
  assert.ok(topics.every((n) => n.parent === 'root'))
  assert.equal(world.nodes.length, 145)
  assert.equal(world.links.length, world.nodes.length - 1)
  for (const [width, height] of [
    [1360, 637],
    [1280, 760],
    [390, 844],
    [2560, 1080],
  ]) {
    const overview = fitContinuous(world, width, height)
    for (const n of world.nodes) {
      visible(overview, width, height, n)
      assert.equal(hitContinuous(world, n)?.id, n.id)
      if (n.type !== 'root') visible(fitContinuous(world, width, height, n.id), width, height, n)
    }
  }
})
test('Adjacent photos have separate positions, with or without a caption', () => {
  const world = layoutContinuousGraph({
    branches: [
      {
        label: '例子',
        groups: [
          {
            label: '细节',
            items: [
              { id: 'a', text: '前一张图', image: 'first' },
              { id: 'b', text: '另一张图', image: 'second' },
              { id: 'c', text: '', image: 'extra' },
            ],
          },
        ],
      },
    ],
  })
  const photos = world.nodes.filter((n) => n.image)
  assert.equal(photos.length, 3)
  const view = fitContinuous(world, 1500, 800)
  for (const [i, n] of photos.entries()) {
    if (i) assert.ok(n.iy - photos[i - 1].iy > 208)
    assert.equal(hitContinuous(world, { x: n.ix, y: n.iy }).id, n.id)
    visible(view, 1500, 800, n)
  }
  assert.equal(photos.at(-1).artOnly, true)
  assert.equal(photos.at(-1).ix, photos.at(-1).x)
})
test('Regrouping keeps the original point on screen and reattaches it to its moving parent', () => {
  const base = graph(2)
  const before = layoutContinuousGraph(base)
  const after = layoutContinuousGraph({
    branches: [
      {
        id: 'parent',
        label: '共同话题',
        groups: base.branches.map((b) => ({ id: b.id, label: b.label, items: b.groups[0].items })),
      },
    ],
  })
  const mid = interpolateWorld(before, after, 0.5)
  for (const n of before.nodes) {
    const current = mid.byId.get(n.id),
      end = after.byId.get(n.id)
    approx(current.x, (end.x + n.x) / 2)
    approx(current.y, (end.y + n.y) / 2)
  }
  for (const { from, to } of mid.links) {
    assert.equal(mid.byId.get(to.parent), from)
    assert.equal(mid.byId.get(to.id), to)
  }
  assert.equal(mid.byId.get('parent').reveal, 0.5)
  const a = fitContinuous(before, 1280, 720, 'point-1'),
    b = fitContinuous(after, 1280, 720, 'point-1')
  for (const [v, t] of [
    [a, 0],
    [b, 1],
  ]) {
    const r = interpolateCamera(a, b, t)
    for (const key of ['x', 'y', 'k']) approx(v[key], r[key])
  }
})
test('Wheel zoom preserves the point under the cursor across aspect ratios and hard limits', () => {
  for (const [w, h] of [
    [1920, 1080],
    [390, 844],
    [1280, 593],
  ]) {
    const at = { x: w * 0.3, y: h * 0.82 },
      a = { k: 0.56, x: 31, y: -77 }
    for (const factor of [0.000001, 0.9, 2, 200]) {
      const b = zoomContinuous(a, w, h, at, factor)
      const dx = (v) => v.x + (at.x - w / 2) / continuousScale(v, w, h)
      const dy = (v) => v.y + (at.y - h / 2) / continuousScale(v, w, h)
      approx(dx(a), dx(b))
      approx(dy(a), dy(b))
      assert.ok(b.k >= 0.003 && b.k <= 12)
    }
  }
})
test('Two fingers zoom and translate without a spurious click, and unmount drops every listener', () => {
  const handlers = new Map(),
    canvas = {
      clientWidth: 1920,
      clientHeight: 1080,
      style: { touchAction: 'auto' },
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      addEventListener: (name, fn) => handlers.set(name, fn),
      removeEventListener: (name) => handlers.delete(name),
    }
  let view = { x: 0, y: 0, k: 1 },
    taps = 0
  const off = bindContinuousGestures(
    canvas,
    () => view,
    (v) => {
      view = v
    },
    () => {
      taps++
    },
  )
  const pointer = (type, pointerId, clientX) =>
    handlers.get(type)({ type, pointerId, clientX, clientY: 540, stopPropagation() {} })
  pointer('pointerdown', 1, 860)
  pointer('pointerdown', 2, 1060)
  pointer('pointermove', 2, 1260)
  approx(view.k, 2)
  approx(view.x, -50)
  pointer('pointerup', 2, 1260)
  pointer('pointerup', 1, 860)
  assert.equal(taps, 0)
  pointer('pointerdown', 4, 840)
  pointer('pointerup', 4, 840)
  assert.equal(taps, 1)
  off()
  assert.equal(canvas.style.touchAction, 'auto')
  assert.equal(handlers.size, 0)
})
