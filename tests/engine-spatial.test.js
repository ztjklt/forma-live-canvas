import test from 'node:test'
import assert from 'node:assert/strict'
import { archive } from '../scripts/field-preview/replay-events.mjs'
import { continuousScale } from '../src/continuousCanvas.js'
import { layoutField, stabilizeField, enclose } from '../src/fieldLayout.js'
import {
  anchorForRegion,
  fieldController,
  fieldViewport,
  insideFrame,
  resolveFieldView,
  selectedFieldId,
  validateFieldView,
} from '../src/fieldCamera.js'
import { readingLevel, readingPlan } from '../src/fieldReading.js'

const branch = (i, n = 2) => ({
  id: 'b' + i,
  label: '核心议题' + i,
  groups: [
    {
      items: Array.from({ length: n }, (_, j) => ({
        id: 'p' + i + '-' + j,
        text: '已确认的讨论要点' + i + '-' + j,
        role: 'claim',
      })),
    },
  ],
})
const board = (count) => ({
  engineVersion: 2,
  revision: 1,
  branches: Array.from({ length: count }, (_, i) => branch(i)),
  activeId: 'p0-0',
  links: [{ from: 'p0-0', to: 'p1-0', label: '共同目的', kind: 'purpose' }],
})
const point = ({ x, y }) => ({ x, y })
const overlaps = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h

test('M3 · an explicit example replaces the implicit spoke in either direction, leaving other spokes intact', () => {
  for (const [from, to] of [
    ['p0-0', 'b0'],
    ['b0', 'p0-0'],
  ]) {
    const graph = board(1)
    graph.links = [{ from, to, kind: 'example', label: '举例' }]
    const world = layoutField(graph)
    const example = world.wires.filter((e) => e.from === 'p0-0' || e.to === 'p0-0')
    assert.deepEqual(
      example.map(({ from, to, kind }) => ({ from, to, kind })),
      [{ from, to, kind: 'example' }],
    )
    assert.ok(world.wires.some((e) => e.kind === 'local' && e.to === 'p0-1'))
  }
})

test('T08–09 · 10:22 → 10:31 keeps the 950 × 600 rectangle still while an independent content slice follows p61', () => {
  const { timeline } = archive()
  const at = (t) => ({ ...timeline.findLast((f) => f.at <= t).graph, engineVersion: 2, revision: t })
  const first = stabilizeField(at(622))
  const before = layoutField(first),
    after = layoutField(stabilizeField(at(631), first))
  const region = { ...point(before.byId.get('p61')), w: 950, h: 600 }
  const anchor = anchorForRegion(before, region)
  assert.equal(anchor.primaryId, 'p61')
  assert.equal(anchor.revision, 622)
  assert.ok(anchor.ids.length > 1)
  for (const [w, h] of [
    [1920, 1080],
    [1152, 864],
  ]) {
    const initial = resolveFieldView(before, { region }, w, h)
    assert.ok(insideFrame(before.byId.get('p61'), initial, w, h, 1))
    assert.deepEqual(resolveFieldView(after, { region }, w, h), initial)
    assert.equal(insideFrame(after.byId.get('p61'), initial, w, h, 1), false)
    const tracked = resolveFieldView(after, { anchor }, w, h)
    assert.ok(insideFrame(after.byId.get('p61'), tracked, w, h))
    assert.ok(continuousScale(tracked, w, h) * after.byId.get('p61').font >= Math.min(32, w / 52))
  }
})

test('T09 · explicit primary, migration, merge, withdrawal and alias cycles never fall through to an unrelated speaker', () => {
  const graph = board(5)
  const a = layoutField(graph)
  const region = enclose(['p0-0', 'p1-0'].map((id) => a.byId.get(id)))
  const anchor = anchorForRegion(a, region, 'p1-0')
  assert.equal(anchor.primaryId, 'p1-0')
  assert.ok(anchor.ids.includes('p0-0'))
  assert.equal(anchorForRegion(a, { ...region, x: 1e6 }), null)
  const choice = { ...anchor, ids: ['p1-0', 'p0-0', 'p0-1'] }
  const merged = layoutField({
    ...graph,
    activeId: 'p4-0',
    branches: graph.branches.slice(0, 1).concat(graph.branches.slice(2)),
    aliases: { 'p1-0': 'renamed', renamed: 'p0-0' },
  })
  const view = validateFieldView(merged, { anchor: choice })
  assert.deepEqual(view.anchor.ids, ['p0-0', 'p0-1'])
  assert.equal(selectedFieldId(merged, { focusId: 'p1-0' }), 'p0-0')
  const next = layoutField({ ...graph, aliases: { 'p0-0': 'x', x: 'p0-0' }, activeId: 'p4-0' })
  assert.equal(selectedFieldId(next, view), 'p0-1')
  const removed = layoutField({ ...graph, branches: graph.branches.slice(2), activeId: 'p4-0' })
  assert.deepEqual(validateFieldView(removed, view), { fit: true })
  assert.deepEqual(
    resolveFieldView(removed, view, 1920, 1080),
    resolveFieldView(removed, { fit: true }, 1920, 1080),
  )
  assert.deepEqual(validateFieldView(removed, { focusId: 'p1-0' }), { fit: true })
  assert.deepEqual(validateFieldView(removed, { region: { x: 0, y: NaN, w: 1, h: 2 } }), { fit: true })
})

test('T10 · Escape restores semantic selections; listening preserves the camera; five updates cannot override a manual view', (t) => {
  let callback = 0
  let api
  t.after(() => api?.destroy())
  const frames = new Map()
  const globals = {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    requestAnimationFrame: (f) => {
      frames.set(++callback, f)
      return callback
    },
  }
  for (const [key, value] of Object.entries(globals)) {
    const prior = globalThis[key]
    globalThis[key] = value
    t.after(() => {
      if (prior) globalThis[key] = prior
      else delete globalThis[key]
    })
  }
  const root = {
    clientWidth: 1920,
    clientHeight: 1080,
    style: {},
    classList: { add() {}, remove() {} },
    addEventListener() {},
    removeEventListener() {},
  }
  const layer = {
    classList: { toggle() {} },
    style: { setProperty() {} },
    dataset: {},
    querySelectorAll: () => [],
  }
  const sounds = [],
    settled = [],
    hints = []
  api = fieldController(
    root,
    layer,
    {},
    {
      interactive: true,
      onChange: () => {},
      onAudio: (id) => sounds.push(id),
      onSettled: (data) => settled.push(data),
      onDirection: (hint) => hints.push(hint),
    },
  )
  const graph = board(20)
  const world = layoutField(graph)
  const region = enclose(['p0-0', 'p1-0'].map((id) => world.byId.get(id)))
  api.update(world, { region }, false)
  assert.ok(api.followContent('p0-0'))
  const mode = api.current.mode,
    view = api.current.view
  assert.ok(mode.anchor.ids.includes('p1-0'))
  assert.ok(hints.at(-1))
  api.focus('p1-0', true)
  assert.deepEqual(sounds, ['p1-0'])
  assert.equal(api.current.view, view)
  api.fit()
  assert.equal(api.current.reading, 'overview')
  assert.equal(api.back(), true)
  assert.deepEqual(api.current.mode, mode)
  assert.ok(api.fixRegion())
  assert.ok(api.current.mode.region)
  api.back()
  api.zoom(1.15)
  const manual = api.current.view
  for (let i = 1; i <= 5; i++) {
    const next = layoutField({ ...graph, revision: i + 1, activeId: 'p' + (i + 3) + '-0' })
    api.update(next, api.current.mode, false)
    assert.deepEqual(api.current.view, manual)
  }
  api.follow()
  for (const cb of frames.values()) cb()
  assert.equal(settled.length, 1)
  assert.equal(settled[0].focusId, 'p8-0')
  assert.ok(settled[0].visibleIds.includes('p8-0'))
  assert.equal(settled[0].graphRevision, 6)
  assert.equal(api.current.mode, null)
  api.focus('p0-0')
  api.fit()
  api.update(
    layoutField({ ...graph, revision: 7, branches: graph.branches.slice(1) }),
    api.current.mode,
    false,
  )
  api.update(layoutField({ ...graph, revision: 8 }), api.current.mode, false)
  assert.ok(api.back())
  assert.deepEqual(api.current.mode, { fit: true })
})

test('T13 · late art preserves geometry and active focus, and the visual planner can veto a numeric mark', () => {
  const graph = board(8)
  Object.assign(graph.branches[0].groups[0].items[0], {
    text: '从120分钟降至114分钟',
    mark: null,
    detail: '原文中的完整数值及限定。',
  })
  const first = stabilizeField(graph)
  const before = layoutField(first)
  assert.equal(before.byId.get('p0-0').mark, null)
  const next = structuredClone(graph)
  Object.assign(next.branches[0].groups[0].items[0], {
    visual: 'image',
    image: 'data:image/png;base64,AA==',
    generated: true,
  })
  const after = layoutField(stabilizeField(next, first))
  for (const n of before.nodes) {
    const b = after.byId.get(n.id)
    assert.deepEqual([n.x, n.y, n.w, n.h], [b.x, b.y, b.w, b.h])
  }
  for (const [width, height] of [
    [1920, 1080],
    [960, 720],
    [390, 780],
  ]) {
    const cam = resolveFieldView(after, { focusId: 'p0-0' }, width, height)
    assert.deepEqual(cam, resolveFieldView(before, { focusId: 'p0-0' }, width, height))
    assert.ok(insideFrame(after.byId.get('p0-0'), cam, width, height))
    assert.equal(fieldViewport(cam, width, height).w, width / continuousScale(cam, width, height))
  }
})

test('M3 · local growth, reorder, late importance and three reparented topics leave unaffected islands stationary', () => {
  const graph = board(8)
  const original = stabilizeField(graph)
  const first = layoutField(original)
  const changed = structuredClone(graph)
  changed.branches[1] = branch(1, 12)
  changed.branches.reverse()
  changed.weights = { b1: 1, b8: 1 }
  const target = branch(8, 1)
  for (const b of changed.branches.splice(0, 3))
    target.groups.push({ id: b.id, label: b.label, items: b.groups[0].items })
  changed.branches.push(target)
  const update = stabilizeField(changed, original, { lockedIds: ['p2-1'] })
  const after = layoutField(update)
  const receiver = layoutField(JSON.parse(JSON.stringify(update)))
  assert.deepEqual(after.nodes.map(point), receiver.nodes.map(point))
  assert.deepEqual(Object.keys(update.placements).sort(), changed.branches.map((b) => b.id).sort())
  assert.doesNotMatch(JSON.stringify(update.placements), /议题|要点|groups|text/)
  for (const n of first.nodes)
    if (['b0', 'b2', 'b3', 'b4'].includes(n.owner)) assert.deepEqual(point(n), point(after.byId.get(n.id)))
  for (const [i, n] of after.nodes.entries())
    assert.ok(!after.nodes.slice(0, i).some((other) => overlaps(n, other)))
  assert.equal(after.byId.size, after.nodes.length)
  assert.equal(after.byId.get('p7-0').owner, 'b8')
})

test('M3 · all three reading distances keep complete notes and captions even on a dense map', () => {
  assert.equal(readingLevel(32 / 30, 1920, 1080, 'discussion'), 'detail')
  assert.equal(readingLevel(29 / 30, 1920, 1080, 'detail'), 'detail')
  assert.equal(readingLevel(29 / 30, 1920, 1080, 'discussion'), 'discussion')
  assert.equal(readingLevel(27 / 30, 1920, 1080, 'detail'), 'discussion')
  const graph = board(80)
  graph.branches = graph.branches.map((b, i) => branch(i, 6))
  graph.links.push({ from: 'p0-0', to: 'p79-4', kind: 'progress', label: '递进' })
  const world = layoutField(stabilizeField(graph))
  const fit = resolveFieldView(world, { fit: true }, 1920, 1080)
  for (const zoom of [1, 0.5, 0.1]) {
    const { states, captions } = readingPlan(world, fit, fit.k * zoom, 1920, 1080)
    assert.equal(states.size, 560)
    assert.ok([...states.values()].every((state) => state === 'detail'))
    assert.equal(captions.size, world.wires.filter((edge) => edge.caption).length)
  }
  const chosen = anchorForRegion(world, world.extent, 'p0-0')
  const cam = resolveFieldView(world, { anchor: chosen }, 1920, 1080)
  assert.ok(insideFrame(world.byId.get('p0-0'), cam, 1920, 1080))
  assert.ok(cam.k * world.byId.get('p0-0').font >= 32)
  assert.equal(insideFrame(world.byId.get('p79-4'), cam, 1920, 1080), false)
  for (const e of world.wires) {
    assert.doesNotMatch(e.d, /NaN|Infinity|undefined/)
    if (e.caption) assert.ok(!world.nodes.some((n) => overlaps(n, e.caption)))
  }
})

test('M3 · cancelling an explicit re-group restores member coordinates and the previously expanded parent', () => {
  const initial = board(9)
  const rearranged = structuredClone(initial)
  const members = [1, 4, 7]
  initial.links = members.map((i) => ({ from: 'b' + i, to: 'b0', kind: 'purpose', label: '共同目的' }))
  rearranged.links = initial.links
  const before = stabilizeField(initial)
  const core = rearranged.branches[0]
  for (const i of members) {
    const b = rearranged.branches[i]
    core.groups.push({ id: b.id, label: b.label, items: b.groups[0].items })
  }
  rearranged.branches = rearranged.branches.filter((_, i) => !members.includes(i))
  const grouped = stabilizeField(rearranged, before)
  const active = layoutField(grouped)
  assert.equal(active.byId.get('p7-0').owner, 'b0')
  assert.ok(active.wires.some((e) => e.kind === 'purpose' && e.from === 'b7' && e.to === 'b0'))
  const restored = stabilizeField(initial, grouped)
  assert.deepEqual(restored.slots, before.slots)
  assert.deepEqual(restored.placements, before.placements)
})

test('M3 · recognising one named topic does not reinterpret or redistribute the prior chronological excerpts', () => {
  const a = board(18)
  a.branches.forEach((b, i) => {
    b.label = '片段 ' + (i + 1)
  })
  const first = stabilizeField(a)
  const next = stabilizeField({ ...a, branches: [...a.branches, branch(19)] }, first)
  const updated = layoutField(next)
  for (const n of layoutField(first).nodes) {
    const after = updated.byId.get(n.id)
    assert.equal(after.compact, true)
    assert.deepEqual(point(after), point(n))
  }
  assert.ok(!updated.byId.get('b19').compact)
})
