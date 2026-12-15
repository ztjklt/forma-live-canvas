import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { routeConnections } from '../src/fieldWires.js'
import { fieldFocus, insideFrame, resolveFieldView } from '../src/fieldCamera.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import { isPublicMap } from '../server/mapRoom.js'

const topic = (id) => ({
  id,
  label: id,
  core: true,
  groups: [{ items: [{ id: id + '-note', text: '发言内容', visual: 'text' }] }],
})
const link = (from, to, kind) => ({ from: from + '-note', to: to + '-note', kind, label: '关系' })
const graph = (ids, links = []) => ({
  engineVersion: 2,
  title: '方案讨论',
  activeId: ids[0] + '-note',
  revision: 1,
  branches: ids.map(topic),
  links,
})
const hubs = (w) => w.nodes.filter((n) => n.kind === 'core')
function collisionFree(w) {
  const boxes = [...w.nodes, ...w.wires.flatMap((e) => (e.caption ? [e.caption] : []))]
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(0, i))
      assert.ok(
        Math.abs(a.x - b.x) * 2 >= a.w + b.w || Math.abs(a.y - b.y) * 2 >= a.h + b.h,
        String(a.id) + '/' + String(b.id),
      )
}

test('抽取顺序与叙事顺序相反时，已有方向的因果与递进按原意排列，不给邻居加关系', () => {
  const g = graph(['结果', '过程', '起因'], [link('起因', '过程', 'cause'), link('过程', '结果', 'progress')])
  const w = layoutField(stabilizeField(g))
  const [end, mid, first] = hubs(w)
  assert.ok(first.x < mid.x && mid.x < end.x)
  assert.equal(first.y, mid.y)
  assert.equal(end.y, mid.y)
  assert.deepEqual(
    w.wires.filter((e) => !e.implicit).map((e) => [e.from, e.to, e.kind]),
    g.links.map((e) => [e.from, e.to, e.kind]),
  )
  collisionFree(w)
})

test('区域包含与共同目标遵守相反的边方向，共享同一层级，成员之间不凭空连线', () => {
  const members = ['陈列', '解说', '接待']
  for (const kind of ['contains', 'purpose', 'example']) {
    const links = members.map((id) => (kind === 'contains' ? link('展览', id, kind) : link(id, '展览', kind)))
    const g = graph([...members, '展览'], links)
    const w = layoutField(stabilizeField(g))
    const upper = w.byId.get('展览')
    const children = members.map((id) => w.byId.get(id))
    assert.ok(children.every((n) => n.y > upper.y && n.y === children[0].y))
    assert.ok(
      Math.min(...children.map((n) => n.x)) < upper.x && upper.x < Math.max(...children.map((n) => n.x)),
    )
    assert.equal(w.wires.filter((e) => !e.implicit).length, 3)
    collisionFree(w)
  }
})

test('新增案例自动贴近已存在的对比对象。手动锁定和旧位置不动，导航线不影响几何', () => {
  const ids = ['stock', 'sort', 'shop', 'fab', 'counter', 'office', 'finance', 'shipping']
  const before = stabilizeField(graph(ids))
  const next = [...ids, 'hall']
  const links = [link('stock', 'hall', 'compare')]
  const first = stabilizeField(graph(next, links), before, { lockedIds: ['stock-note'] })
  const w = layoutField(first)
  const a = w.byId.get('stock'),
    b = w.byId.get('hall')
  assert.equal(a.y, b.y)
  assert.ok(Math.abs(a.x - b.x) < 2 * w.byId.get('stock-note').w)
  for (const id of ids) assert.deepEqual(first.placements[id], before.placements[id])
  const nav = stabilizeField(graph(next, [...links, link('shipping', 'hall', 'reference')]), before)
  assert.deepEqual(nav.placements, first.placements)
  const changed = stabilizeField(graph(next.reverse(), [link('shipping', 'hall', 'compare')]), first)
  assert.deepEqual(changed.placements, first.placements)
  collisionFree(w)
  const receiver = layoutField(JSON.parse(JSON.stringify(first)))
  assert.deepEqual(receiver.nodes, w.nodes)
  assert(isPublicMap(audienceMap({ infinite: { graph: first } })))
  for (const [width, height] of [
    [1920, 1080],
    [390, 844],
    [320, 610],
  ]) {
    const fit = resolveFieldView(w, { fit: true }, width, height)
    assert(w.nodes.every((n) => insideFrame(n, fit, width, height, 1)))
    for (const id of ['hall-note', 'stock-note']) {
      const view = fieldFocus(w, id, width, height)
      assert(insideFrame(w.byId.get(id), view, width, height, 1))
    }
  }
})

test('打乱批次的长序列优先从相邻节点延伸，过宽时折行且位置可复算', () => {
  const ids = ['c', 'b', 'a', 'e', 'g', 'h', 'f', 'd']
  const sequence = ids.slice().sort()
  const links = sequence.slice(1).map((id, i) => link(sequence[i], id, 'progress'))
  const g = graph(ids, links)
  const w = layoutField(g)
  assert(new Set(hubs(w).map((b) => b.y)).size > 1)
  for (const { from, to } of links) {
    const a = w.byId.get(from),
      b = w.byId.get(to)
    assert.ok(a.y < b.y || (a.y === b.y && a.x < b.x))
  }
  assert.deepEqual(w.nodes, layoutField(g).nodes)
  collisionFree(w)
})

test('当已画线路横穿最短路径，选择空闲走廊并保留两个标签', () => {
  const nodes = [
    { x: 0, y: 300 },
    { x: 600, y: 300 },
    { x: 300, y: 0 },
    { x: 300, y: 600 },
  ].map((p, i) => ({ ...p, id: i + '-note', w: 100, h: 80 }))
  const wires = routeConnections(
    [link('0', '1', 'cause'), link('2', '3', 'progress')],
    nodes,
    new Map(nodes.map((n) => [n.id, n])),
  )
  assert(wires.every((e) => e.caption))
  const [first, second] = wires
  const [start, end] = first.points
  assert.equal(start.y, end.y)
  for (let i = 1; i < second.points.length; i++) {
    const a = second.points[i - 1],
      b = second.points[i]
    if ((a.y - start.y) * (b.y - start.y) > 0) continue
    assert(Math.max(a.x, b.x) < start.x || Math.min(a.x, b.x) > end.x)
  }
  collisionFree({ nodes, wires })
})
