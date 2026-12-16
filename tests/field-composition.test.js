import test from 'node:test'
import assert from 'node:assert/strict'
import { enclose, layoutField, stabilizeField } from '../src/fieldLayout.js'

function chapter(count) {
  const groups = Array.from({ length: count }, (_, i) => ({
    id: 'section-' + i,
    label: '第' + (i + 1) + '展厅',
    items: Array.from({ length: [2, 2, 2, 3, 4, 1][i % 6] }, (_, j) => ({
      id: i + '-' + j,
      text: ['核对入场时间', '检查无障碍通道', '补充导览资料', '清点设备'][j],
    })),
  }))
  return {
    engineVersion: 2,
    revision: count,
    branches: [{ id: 'root', label: '展前工作', arc: true, core: true, groups }],
    links: [
      { from: '1-0', to: '1-1', kind: 'sequence', label: '下一步' },
      { from: '2-1', to: '2-0', kind: 'related', label: '关联' },
    ],
  }
}

test('成对短句共用一行，带方向的左侧分支和普通关联均留出标签位置', () => {
  const graph = chapter(16)
  const world = layoutField(stabilizeField(graph))
  const span = (i) => enclose([world.byId.get(i + '-0'), world.byId.get(i + '-1')])
  const first = world.byId.get('1-0')
  const next = world.byId.get('1-1')
  assert.equal(first.y, next.y)
  assert.ok(first.x < next.x && next.x < world.byId.get('root').x)
  assert.equal(span(0).h, world.byId.get('0-0').h)
  for (const link of graph.links) {
    const path = world.wires.find((w) => w.kind === link.kind)
    assert.equal(path.label, link.label)
    assert.ok(path.caption)
    const a = world.byId.get(link.from)
    const b = world.byId.get(link.to)
    const [l, r] = a.x < b.x ? [a, b] : [b, a]
    assert.ok(l.x + l.w / 2 < path.caption.x - path.caption.w / 2)
    assert.ok(r.x - r.w / 2 > path.caption.x + path.caption.w / 2)
    assert.ok(span(0).w < enclose([a, b]).w)
  }
})

test('密集章节保持父子归属和字号，追加章节时旧分支不移动，绕线不穿过其他卡片或标签', () => {
  const graph = chapter(22)
  const initial = stabilizeField(graph)
  const world = layoutField(initial)
  const expanded = layoutField(stabilizeField(chapter(23), initial))
  const groups = graph.branches[0].groups
  const notes = groups.flatMap((group) => group.items)
  assert.equal(world.nodes.length, 1 + groups.length + notes.length)
  assert.ok(world.extent.h < 4800)
  const labels = world.wires.filter((e) => e.caption)
  for (const n of world.nodes) {
    if (n.kind === 'core') continue
    const updated = expanded.byId.get(n.id)
    assert.deepEqual([updated.x, updated.y], [n.x, n.y])
    const parent = n.kind === 'group' ? n.owner : n.inside
    assert.ok(world.wires.some((e) => e.kind === 'local' && e.from === parent && e.to === n.id))
    if (n.kind === 'note') assert.equal(n.font, 32)
  }
  for (const edge of world.wires) {
    const obstacles = [
      ...world.nodes.filter((n) => n.id !== edge.from && n.id !== edge.to),
      ...labels.filter((e) => e !== edge).map((e) => e.caption),
    ]
    for (let i = 1; i < edge.points.length; i++) {
      const a = edge.points[i - 1],
        b = edge.points[i]
      const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8))
      for (let step = 0; step <= samples; step++) {
        const x = a.x + ((b.x - a.x) * step) / samples
        const y = a.y + ((b.y - a.y) * step) / samples
        assert.ok(
          !obstacles.some((n) => Math.abs(x - n.x) < n.w / 2 && Math.abs(y - n.y) < n.h / 2),
          edge.from + ' → ' + edge.to,
        )
      }
    }
  }
})
