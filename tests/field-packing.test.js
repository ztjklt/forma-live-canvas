import test from 'node:test'
import assert from 'node:assert/strict'
import { continuousScale } from '../src/continuousCanvas.js'
import { insideFrame, resolveFieldView } from '../src/fieldCamera.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'

// Only the shape of a 291-node meeting is retained. Each string is one tree,
// each digit gives the number of public notes under a section. No transcript.
const treeShapes = [
  '2',
  '12',
  '121111133123',
  '1214',
  '24311',
  '1',
  '1112',
  '31',
  '1121',
  '11',
  '2131',
  '31113113223162212342513',
  '12',
  '411',
  '51',
  '1411112311311',
  '32131',
  '2',
  '1',
  '1',
  '11',
  '1',
]

function meeting() {
  const branches = treeShapes.map((shape, i) => ({
    id: 't' + i,
    label: '展览筹备第' + (i + 1) + '项',
    arc: true,
    groups: Array.from(shape, (size, j) => {
      const n = Number(size)
      const id = 'g' + i + '-' + j
      return {
        id,
        label: '布展事项' + (j + 1),
        items: Array.from({ length: n }, (_, k) => ({
          id: id + '-' + k,
          text: [
            '确定现场布置的负责人',
            '与设计团队核对每个展区的展板内容及安装时间',
            '准备无障碍导览图',
            '对接讲解员',
            '最后一批海报明早送达',
            '检查展柜的温度和湿度',
          ][k],
        })),
      }
    }),
  }))
  Object.assign(branches[0].groups[0].items[0], {
    image: '/art/lake.png',
    detail: '周五和志愿者一起核对入口处的指示牌，试走从地铁站到大门的路线。',
  })
  Object.assign(branches[11].groups[2].items[0], {
    text: '布展完成度 70%',
    visual: 'percent',
    mark: { kind: 'percent', value: 70 },
  })
  return {
    title: '布展协调会',
    engineVersion: 2,
    revision: 1,
    branches,
    activeId: 'g11-2-0',
    links: [{ from: 'g15-0-0', to: 'g16-0-0', kind: 'example', label: '例子' }],
  }
}

function separated(boxes) {
  for (const [i, a] of boxes.entries())
    for (let j = 0; j < i; j++) {
      const b = boxes[j]
      assert.ok(
        2 * Math.abs(a.x - b.x) >= a.w + b.w || 2 * Math.abs(a.y - b.y) >= a.h + b.h,
        `${a.id} overlaps ${b.id}`,
      )
    }
}

const trees = (world) => world.zones.filter((zone) => zone.composition && !zone.section)
const positions = (world) => world.nodes.map(({ id, x, y, w, h }) => [id, x, y, w, h])

function distanceBetween(a, b) {
  const dx = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2)
  const dy = Math.max(0, Math.abs(a.y - b.y) - (a.h + b.h) / 2)
  return Math.hypot(dx, dy)
}

test('不同大小的树共处一张画布，保留每一层的内容、图文和跨树关系', () => {
  const graph = meeting()
  for (const engineVersion of [1, 2]) {
    const world = layoutField(stabilizeField({ ...graph, engineVersion }))
    const local = new Map(world.wires.filter((e) => e.kind === 'local').map((e) => [e.to, e.from]))
    assert.equal(world.nodes.length, 291)
    assert.equal(world.byId.size, world.nodes.length)
    assert.equal(trees(world).length, 22)
    assert.equal(local.size, 269)
    for (const tree of graph.branches) {
      assert.equal(world.byId.get(tree.id).label, tree.label)
      for (const group of tree.groups) {
        assert.equal(world.byId.get(group.id).label, group.label)
        assert.equal(local.get(group.id), tree.id)
        for (const item of group.items) {
          const note = world.byId.get(item.id)
          assert.equal(note.label, item.text)
          assert.equal(note.owner, tree.id)
          assert.equal(local.get(item.id), group.id)
          if (item.image) assert.equal(note.image, item.image)
          if (item.detail) assert.equal(note.detail, item.detail)
          if (item.mark && engineVersion === 2) assert.deepEqual(note.mark, item.mark)
        }
      }
    }
    const cross = world.wires.filter((edge) => edge.kind !== 'local')
    assert.deepEqual(
      cross.map(({ from, to, kind, label }) => ({ from, to, kind, label })),
      graph.links,
    )
    const captions = world.wires
      .filter((e) => e.label)
      .map((e) => {
        assert.ok(e.caption, `missing ${e.label} on ${e.from} → ${e.to}`)
        return { id: e.label, ...e.caption }
      })
    separated([...world.nodes, ...captions])
    separated(trees(world))
    separated(world.zones.filter((zone) => zone.section))
  }
})

test('全景填补大树旁的空白，缩放、切换焦点和跨屏重放都保持同一位置', () => {
  const graph = meeting()
  const placed = stabilizeField(graph)
  const world = layoutField(placed)
  const original = positions(world)
  const { from: focusId, to } = graph.links[0]
  // Measure between tree perimeters, not centres of unequal trees.
  const region = (id) => trees(world).find((zone) => zone.owner === world.byId.get(id).owner)
  const gap = distanceBetween(region(focusId), region(to))
  assert.ok(gap < world.byId.get(focusId).w, `related trees are ${gap} units apart`)
  for (const [width, height] of [
    [1440, 770],
    [1920, 1080],
    [390, 844],
  ]) {
    const focused = resolveFieldView(world, { focusId }, width, height)
    const fit = resolveFieldView(world, { fit: true }, width, height, focused)
    assert.ok(world.nodes.every((n) => insideFrame(n, fit, width, height, 1)))
    assert.ok(world.wires.every((e) => e.bounds.every((r) => insideFrame(r, fit, width, height, 1))))
    assert.deepEqual(positions(world), original)
  }
  const next = stabilizeField({ ...graph, theme: 'night', activeId: focusId, revision: 2 }, placed, {
    lockedIds: [focusId],
  })
  assert.deepEqual(positions(layoutField(next)), original)
  assert.deepEqual(positions(layoutField(JSON.parse(JSON.stringify(placed)))), original)
  assert.deepEqual(positions(layoutField(stabilizeField(meeting()))), original)

  // The old max-row / max-column grid filled about 29% of the map and
  // rendered a 32-unit label below 2 px in a 1440 × 770 stage.
  const used = trees(world).reduce((sum, r) => sum + r.w * r.h, 0)
  const density = used / (world.extent.w * world.extent.h)
  const fit = resolveFieldView(world, { fit: true }, 1440, 770)
  const labelSize = world.byId.get(graph.activeId).font * continuousScale(fit, 1440, 770)
  assert.ok(density >= 0.5, `tree coverage ${density}`)
  assert.ok(labelSize >= 2.56, `rendered label size ${labelSize}`)
})

test('大图新增一个小核心优先使用空位，原有节点、连线与锁定视角保持稳定', () => {
  const graph = meeting()
  const first = stabilizeField(graph)
  const original = layoutField(first)
  const added = {
    id: 'late',
    label: '散场通知',
    groups: [{ items: [{ id: 'late-note', text: '确认闭馆时间' }] }],
  }
  const next = stabilizeField({ ...graph, branches: [...graph.branches, added], revision: 2 }, first, {
    lockedIds: [graph.activeId],
  })
  const layout = layoutField(next)
  separated(trees(layout))
  assert.equal(layout.nodes.length, original.nodes.length + 2)
  assert.deepEqual(positions(layout).slice(0, original.nodes.length), positions(original))
  const fit = (w) => resolveFieldView(w, { fit: true }, 1440, 770).k
  assert.ok(fit(layout) >= fit(original) * 0.95)
  for (const wire of layout.wires) if (wire.label) assert.ok(wire.caption)
  const restored = stabilizeField({ ...graph, revision: 3 }, next)
  assert.deepEqual(positions(layoutField(restored)), positions(original))
})
