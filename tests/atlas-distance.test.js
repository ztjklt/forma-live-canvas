import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasReading, sectionReading } from '../src/fieldAtlas.js'
import { bridgeReading } from '../src/fieldCamera.js'
const screens = [
  [1920, 1080],
  [1366, 768],
  [390, 740],
  [320, 650],
  [812, 375],
]
function scene() {
  const anchors = ['会场签到', '设备调试', '观众反馈', '技术支持']
  const texts = [
    '需提前核验入场凭证',
    '确认所有投影通道可以正常显示',
    '观众希望有更多参与机会',
    '提供现场咨询服务',
  ]
  const nodes = anchors.flatMap((label, i) => {
    const id = 'a' + i
    const shared = { owner: id, arc: true, x: (i % 2) * 1000, y: Math.floor(i / 2) * 900, h: 180, w: 360 }
    return [
      { id, kind: 'core', label, ...shared, priority: true },
      { ...shared, id: id + 'g', kind: 'group', inside: id + 'g', label, y: shared.y + 220 },
      { ...shared, id: id + 'p', label: texts[i], kind: 'note', y: shared.y + 420, inside: id + 'g' },
    ]
  })
  const statement = { ...nodes[2], id: 'q', label: '两个流程都要求提前核对' }
  nodes.push(statement)
  const edge = {
    from: 'a0',
    to: 'a1',
    kind: 'compare',
    label: '共同点',
    fromPoint: 'a0p',
    toPoint: 'a1p',
    verified: true,
    statement: statement.label,
  }
  return {
    nodes,
    byId: new Map(nodes.map((n) => [n.id, n])),
    activeId: 'q',
    bridge: { ...edge, focus: 'q' },
    connections: [edge],
    wires: [],
  }
}
function inspect(lens, w, h) {
  assert(lens)
  assert.equal(new Set(lens.boxes.map((b) => b.id)).size, lens.boxes.length)
  lens.boxes.forEach((b, i) => {
    assert(2 * Math.abs(b.x) + b.w <= w + 0.01)
    assert(2 * Math.abs(b.y) + b.h <= h + 0.01)
    for (const other of lens.boxes.slice(0, i))
      assert(
        2 * Math.abs(b.x - other.x) + 0.01 >= b.w + other.w ||
          2 * Math.abs(b.y - other.y) + 0.01 >= b.h + other.h,
      )
  })
}
test('Atlas shows measured projectable relations, ignores navigation and never rewrites world coordinates', () => {
  const world = scene()
  const original = JSON.stringify(world.nodes)
  world.wires.push({ from: 'a0p', to: 'a2p', kind: 'reference' })
  for (const [w, h] of screens) {
    const a = atlasReading(world, w, h)
    inspect(a, w, h)
    assert.equal(a.boxes.filter((b) => b.role === 'landmark').length, 4)
    assert.equal(a.edges.length, 1)
    assert.equal(a.edges[0].label, '共同点')
  }
  assert.equal(JSON.stringify(world.nodes), original)
})
test('Short split views try readable index labels before dropping the comparison', () => {
  const world = scene()
  for (const [w, h] of [[320, 230], [515, 258], [1150, 265]]) {
    const lens = atlasReading(world, w, h)
    inspect(lens, w, h)
    assert.equal(lens.edges[0].label, '共同点')
    assert.equal(lens.boxes.filter((b) => b.role === 'landmark').length, 4)
    assert(lens.boxes.every((b) => b.font >= 12))
  }
})
test('Relation lens only renders the exact pair. A missing or foreign supporting note is never replaced by a neighbour', () => {
  const world = scene()
  for (const [w, h] of screens) {
    const lens = bridgeReading(world, w, h)
    inspect(lens, w, h)
    assert.equal(lens.mode, 'relation')
    assert.deepEqual(
      lens.boxes.filter((b) => b.role === 'support').map((b) => b.id),
      ['a0p', 'a1p'],
    )
    for (const patch of [{ toPoint: undefined }, { fromPoint: 'a3p' }, { fromPoint: 'q' }]) {
      const changed = bridgeReading({ ...world, bridge: { ...world.bridge, ...patch } }, w, h)
      assert(changed)
      assert(!changed.boxes.some((b) => b.role === 'support'))
    }
  }
})
test('Chapter lens preserves the note, excludes formulas, resources and real comparisons', () => {
  const world = scene()
  for (const [w, h] of screens) inspect(sectionReading(world, w, h), w, h)
  world.resources = { q: [{}] }
  assert(!sectionReading(world, 1280, 720))
  world.resources = {}
  world.byId.get('q').formula = {}
  assert(!sectionReading(world, 1280, 720))
  delete world.byId.get('q').formula
  world.wires = [{ from: 'q', to: 'a0p', kind: 'cause' }]
  assert(!sectionReading(world, 1280, 720))
})

test('Shared claim and both evidence buttons occupy a single focus, with less prominent chapter links', () => {
  const world = scene()
  for (const [w, h] of screens) {
    const lens = atlasReading(world, w, h)
    const find = (id) => lens.boxes.find((b) => b.id === id)
    assert.equal(find('q').role, 'dimension')
    assert.ok(find('q').y < find('a0').y)
    assert.equal(find('a0').y, find('a1').y)
    assert.ok(find('a0').x < find('a1').x)
    assert.ok(find('a1').font > find('a3').font)
    assert.equal(find('a0p').tier, 'evidence')
    assert.equal(find('a1p').tier, 'evidence')
    assert.ok(find('a1p').y < find('a2').y)
    const incomplete = {
      ...world,
      bridge: null,
      connections: [{ ...world.connections[0], toPoint: 'a3p', statement: 'not published' }],
    }
    const next = atlasReading(incomplete, w, h)
    assert(!next.boxes.some((b) => b.role === 'dimension' || b.id === 'a3p' || b.id === 'a1p'))
  }
})

test('An active, verified application outranks an older comparison, even on a manually locked map', () => {
  const world = scene()
  world.connections.push({
    from: 'a2',
    to: 'a3',
    fromPoint: 'a2p',
    toPoint: 'a3p',
    kind: 'application',
    verified: true,
    label: '应用',
  })
  world.speakerId = 'a3p'
  for (const [w, h] of screens) {
    const lens = atlasReading(world, w, h)
    inspect(lens, w, h)
    assert.equal(lens.edges[0].kind, 'application')
    assert(lens.edges[0].directed)
    assert.equal(lens.boxes.find((b) => b.current).id, 'a3')
    assert.equal(lens.boxes.find((b) => b.id === 'a0').tier, 'topic')
  }
})

test('Sequence follows its directed chain regardless of anchor order. Affinity cannot create a line', () => {
  const world = scene()
  world.bridge = undefined
  const step = (from, to) => ({
    from,
    to,
    kind: 'sequence',
    label: '然后',
    verified: true,
    fromPoint: from + 'p',
    toPoint: to + 'p',
  })
  world.connections = [step('a3', 'a1'), step('a1', 'a2')]
  world.speakerId = 'a2p'
  const lens = atlasReading(world, 1500, 850)
  inspect(lens, 1500, 850)
  assert.deepEqual(
    lens.boxes.filter((b) => b.tier === 'lead').map((b) => b.id),
    ['a3', 'a1', 'a2'],
  )
  assert.equal(lens.edges.length, 2)
  world.connections = []
  world.affinities = [{ from: 'a2', to: 'a3' }]
  const quiet = atlasReading(world, 1500, 850)
  assert.deepEqual(quiet.edges, [])
  assert(!quiet.boxes.some((b) => b.role === 'dimension'))
})
