import assert from 'node:assert/strict'
import test from 'node:test'
import { enclose, layoutField, placeCores, frameBox, factMark } from '../src/fieldLayout.js'
import { fieldFocus, insideFrame, resolveFieldView } from '../src/fieldCamera.js'
import { continuousScale } from '../src/continuousCanvas.js'

const branch = (i, n = 3) => ({
  id: 'b' + i,
  label: '主题' + i,
  groups: [
    {
      items: Array.from({ length: n }, (_, j) => ({
        id: 'p' + i + '-' + j,
        text: j === 0 ? '要点和插图共同留在一个可回访的位置' : '要点' + j,
        image: j === 0 ? 'example.png' : undefined,
      })),
    },
  ],
})
const board = (n) => ({ branches: Array.from({ length: n }, (_, i) => branch(i)), activeId: 'p0-0' })
const link = (a, b, kind = 'related', label = '关联') => ({ from: a, to: b, kind, label })
const overlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2
function check(world) {
  const { byId, nodes, wires, extent } = world
  assert.equal(byId.size, nodes.length)
  for (const [i, a] of nodes.entries()) {
    assert.ok([a.x, a.y, a.w, a.h].every(Number.isFinite))
    assert.ok(Math.abs(a.x - extent.x) + a.w / 2 <= extent.w / 2)
    assert.ok(Math.abs(a.y - extent.y) + a.h / 2 <= extent.h / 2)
    for (let j = 0; j < i; j++) assert.ok(!overlap(a, nodes[j]), a.id + ' overlaps ' + nodes[j].id)
  }
  const labels = []
  for (const e of wires) {
    assert.ok(byId.has(e.from) && byId.has(e.to))
    assert.doesNotMatch(e.d, /undefined|NaN|Infinity/)
    if (!e.caption) continue
    assert.ok(!nodes.some((n) => overlap(n, e.caption)))
    assert.ok(!labels.some((n) => overlap(n, e.caption)))
    labels.push(e.caption)
  }
}

test('One canvas: peer cores have no invented root; a single point can participate in several relations', () => {
  const g = board(4)
  const shared = link('p0-0', 'p1-1')
  g.links = [
    shared,
    shared,
    link('b2', 'b2'),
    link('p0-0', 'b2', 'purpose', '共同目的'),
    link('p0-0', 'missing'),
    link('b2', 'b3', 'progress', '递进'),
    link('b0', 'b1', 'parallel', '平行关系'),
  ]
  const w = layoutField(g)
  check(w)
  assert.equal(w.nodes.filter((n) => n.kind === 'core').length, 4)
  assert.equal(w.byId.has('root'), false)
  assert.equal(w.wires.filter((e) => e.kind !== 'local').length, 4)
  assert.equal(w.wires.filter((e) => e.from === 'p0-0').length, 2)
  assert.ok(w.wires.find((e) => e.kind === 'parallel').caption)
  assert.equal(layoutField(board(0)).nodes.length, 1)
})
test('Late theme can gain importance without moving earlier themes between slots or losing their points', () => {
  const g = board(8)
  g.slots = placeCores(g)
  const previous = layoutField(g)
  g.branches.reverse()
  g.branches.push(branch(8))
  g.links = [link('p8-0', 'p1-1'), link('p8-1', 'b4', 'purpose', '目的')]
  g.weights = { b8: 1, b3: 0.25 }
  const next = layoutField(g)
  check(next)
  for (const n of previous.nodes) assert.equal(next.byId.get(n.id).index, n.index)
  assert.ok(next.byId.get('b8').font > next.byId.get('b3').font)
  assert.ok(next.byId.get('b8').w > next.byId.get('b3').w)
})
test('Long multi-column topics have enclosures rather than lines through earlier columns', () => {
  const g = board(3)
  const b = branch(3, 27)
  b.groups.push({ id: 'named', label: '包含的一组', items: branch(4, 6).groups[0].items })
  g.branches.push(b)
  const w = layoutField(g)
  check(w)
  assert.ok(w.zones.some((z) => z.owner === 'b3'))
  assert.ok(w.zones.some((z) => z.owner === 'named'))
  assert.equal(w.nodes.filter((n) => n.inside === 'named').length, 7)
  assert.equal(w.wires.filter((e) => e.from === 'b3').length, 1)
  assert.ok(w.wires.find((e) => e.from === 'b3').terminus)
})
test('80 topics with 480 mixed notes fit a two-dimensional world; no truncation or overlapping rectangles', () => {
  const g = board(80)
  g.branches = g.branches.map((_, i) => branch(i, 6))
  for (const [i, b] of g.branches.entries())
    if (i % 7 === 0) {
      b.label = '国际化与跨区域方案的比较 ' + i
      b.groups[0].items[0].text = '案例、证据、反例和条件需要一并保留。'.repeat(4)
    }
  g.links = Array.from({ length: 12 }, (_, i) => link('p' + i + '-5', 'p' + (79 - i) + '-0'))
  const w = layoutField(g)
  assert.equal(w.nodes.length, 560)
  check(w)
  assert.ok(w.extent.w / w.extent.h < 3)
  assert.ok(w.extent.w / w.extent.h > 0.5)
  for (const [width, height] of [
    [1920, 1080],
    [1150, 720],
    [390, 780],
  ]) {
    const fit = resolveFieldView(w, { fit: true }, width, height)
    assert.ok(w.nodes.every((n) => insideFrame(n, fit, width, height, 1)))
    for (const n of w.nodes.filter((n, i) => i % 9 === 0)) {
      const camera = fieldFocus(w, n.id, width, height)
      assert.ok(insideFrame(n, camera, width, height))
      assert.ok(continuousScale(camera, width, height) * (n.font || 30) > 14)
    }
  }
})
test('A rectangle can cross two cores; speaker changes do not steal a manual camera', () => {
  const graph = board(6)
  const w = layoutField(graph)
  const region = enclose(['b2', 'b3', 'p3-0'].map((id) => w.byId.get(id)))
  const a = resolveFieldView(w, { region }, 1440, 900)
  assert.ok(insideFrame(region, a, 1440, 900, 1))
  assert.deepEqual(frameBox({ x: 55, y: 60 }, { x: -35, y: 10 }), { x: 10, y: 35, w: 90, h: 50 })
  graph.branches.push(branch(6, 15))
  graph.activeId = 'p6-14'
  const next = layoutField(graph)
  assert.deepEqual(resolveFieldView(next, a, 1440, 900), a)
  assert.deepEqual(resolveFieldView(next, { region }, 1440, 900), a)
  assert.ok(insideFrame(next.byId.get('p6-14'), resolveFieldView(next, null, 1440, 900), 1440, 900))
})
test('Only grounded comparisons and percentages receive data marks', () => {
  assert.deepEqual(factMark('日均用时从120分钟降至114分钟'), { kind: 'pair', a: 120, b: 114, unit: '分钟' })
  assert.deepEqual(factMark('完成率为 71.5％'), { kind: 'percent', value: 71.5 })
  for (const s of [
    '120秒降至114分钟',
    '从30人到50人',
    '120分钟降至150分钟',
    '平均增长70%',
    '-20%',
    '70%吗。',
    '为什么占70%。',
    '预计达到70%',
    '70%与20%',
    '300%',
    '1,000元降至20元',
    '早上到场70%，还没核实',
    '12345678元降至12元',
    '10%-20%',
    '20%到50人',
    '从150到200分钟',
  ])
    assert.equal(factMark(s), null, s)
})
test('A complete same-unit series shares one scale; a unit mismatch or missing observation disables it', () => {
  const g = board(1)
  const group = g.branches[0].groups[0]
  const bars = (texts) => {
    group.items = texts.map((text, i) => ({ id: 'item' + i, text }))
    return layoutField(g)
      .nodes.slice(1)
      .map((n) => n.bar)
  }
  assert.deepEqual(bars(['周五120人', '周六260人', '周日320人']), [0.375, 0.8125, 1])
  assert.deepEqual(bars(['周五120人', '周六260元', '周日320人']), [null, null, null])
  assert.deepEqual(bars(['周五120人', '周六待核', '周日320人']), [null, null, null])
})

test('Unstructured excerpts keep successive voices near one another and focus on the latest line', () => {
  const g = board(0)
  let last, prev
  for (let i = 0; i < 80; i++) {
    const b = branch(i, 1 + (i % 3))
    b.label = '片段 ' + (i + 1)
    g.branches.push(b)
    g.activeId = b.id
    g.slots = placeCores(g, g.slots)
    const w = layoutField(g)
    assert.ok(w.excerpts)
    assert.equal(w.activeId, b.groups[0].items.at(-1).id)
    const point = w.byId.get(w.activeId)
    const camera = resolveFieldView(w, null, 1920, 1080, last)
    assert.ok(insideFrame(point, camera, 1920, 1080))
    assert.ok(point.font * camera.k >= 32)
    if (prev) assert.ok(Math.hypot(point.x - prev.x, point.y - prev.y) < 1150)
    last = camera
    prev = point
    if (i === 79) check(w)
  }
})
