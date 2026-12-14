import test from 'node:test'
import assert from 'node:assert/strict'
import { publicStageGraph, stageGraph } from '../src/stageGraph.js'
import { stageView } from '../src/editorial.js'
import { engineRehearsal } from '../src/topicRehearsal.js'
import { layoutContinuousGraph } from '../src/continuousCanvas.js'

const topic = (n, ...points) => ({ topicId: 't' + n, label: '议题' + n, points })
const meeting = (outline) => ({ title: '会议', page: 0, outline })
const world = (graph) => layoutContinuousGraph(graph)

test('An empty opening and 48 topics share a single world regardless of page or theme', () => {
  const start = stageGraph(meeting([]))
  assert.equal(start.activeId, 'root')
  assert.equal(world(start).nodes.length, 1)
  const outline = Array.from({ length: 48 }, (_, i) => topic(i + 1, '第一点', '第二点'))
  const map = { ...meeting(outline), page: 9, overview: false }
  const graph = publicStageGraph(map, false, start, 'ink')
  assert.equal(graph.branches.length, 48)
  const full = world(graph)
  assert.equal(full.nodes.length, 1 + 48 * 3)
  assert.equal(full.byId.size, full.nodes.length)
  assert.equal(graph.activeId, 'topic-t48')
  const dark = publicStageGraph({ ...map, page: 0 }, false, graph, 'blue')
  assert.deepEqual(dark.branches, graph.branches)
  assert.equal(dark.activeId, graph.activeId)
  assert.equal(dark.dark, true)
  assert.equal(dark.colors.length, 4)
  assert.equal(map.page, 9)
  assert.equal(map.overview, false)
})

test('New points on an earlier branch take focus without renumbering prior text', () => {
  const later = topic(2, '其他')
  const update = (prior, ...points) => stageGraph(meeting([topic(1, ...points), later]), prior)
  const items = (graph) => graph.branches[0].groups[0].items
  const before = update(null, '甲', '乙')
  const appended = update(before, '甲', '乙', '丙')
  assert.equal(appended.activeId, items(appended)[2].id)
  assert.deepEqual(items(appended).slice(0, 2), items(before))
  const corrected = update(appended, '甲', '乙', '丙改')
  assert.equal(corrected.activeId, appended.activeId)
  const inserted = update(corrected, '新', '乙', '丙改', '甲')
  assert.equal(inserted.activeId, items(inserted)[0].id)
  assert.equal(items(inserted)[3].id, items(before)[0].id)
  assert.equal(items(inserted)[1].id, items(before)[1].id)
  const repeated = update(inserted, '甲', '甲', '乙')
  assert.equal(new Set(items(repeated).map((p) => p.id)).size, 3)
  assert.equal(world(repeated).byId.has(repeated.activeId), true)
})

test('Production rehearsal keeps all original topics, adds emphasis, groups once and revisits a point', () => {
  const step = (i, previous) =>
    publicStageGraph({ ...stageView(engineRehearsal(i)), overview: false }, false, previous, 'ink')
  const eight = step(2)
  const single = step(3, eight)
  const shared = step(4, single)
  assert.equal(single.branches.length, 9)
  assert.equal(single.activeId, shared.activeId)
  assert.equal(shared.branches.at(-1).label, '安全离场')
  assert.deepEqual(shared.branches.slice(0, 8), eight.branches)
  const grouped = step(5, shared)
  assert.equal(grouped.activeId, shared.activeId)
  assert.equal(grouped.branches.length, 6)
  assert.deepEqual(grouped.branches.slice(0, 5), eight.branches.slice(0, 5))
  const groupedWorld = world(grouped)
  const oldWorld = world(eight)
  for (const node of oldWorld.nodes) assert.ok(groupedWorld.byId.has(node.id))
  assert.equal(groupedWorld.nodes.filter((n) => n.label === '安全离场').length, 1)
  const revisit = step(6, grouped)
  assert.equal(world(revisit).byId.get(revisit.activeId).label, '南门再增设一处')
  const completed = step(8, revisit)
  assert.equal(world(completed).byId.get(completed.activeId).label, '海上风电')
  assert.equal(completed.branches.at(-1).groups[0].items.filter((p) => p.text).length, 3)
})

test('An existing topic becomes a parent only after confirmation and keeps its own content', () => {
  const map = meeting([topic(1, '甲'), topic(2, '乙'), topic(3, '丙')])
  const initial = stageGraph(map)
  const spotlight = { label: '议题3', index: 2, children: [0, 1] }
  const focused = stageGraph({ ...map, structure: { spotlight } }, initial)
  assert.equal(focused.branches.length, 3)
  assert.equal(focused.activeId, 'topic-t3')
  const groups = [{ label: '议题3', head: 2, children: [0, 1] }]
  const grouped = stageGraph({ ...map, structure: { groups } }, focused)
  assert.equal(grouped.branches.length, 1)
  assert.equal(grouped.branches[0].groups[0].items[0].text, '丙')
  assert.deepEqual(new Set(world(grouped).byId.keys()), new Set(world(initial).byId.keys()))
  const undone = stageGraph(map, grouped)
  assert.deepEqual(undone.branches, initial.branches)
})

test('Only the public outline, local artwork and safe display fields reach the canvas', () => {
  const live = {
    title: '讨论',
    records: [{ text: '原始发言', speaker: '小孟' }],
    outline: [{ ...topic(1, '要点一', '要点二'), label: '小孟·1', from: '小孟' }, topic(2), topic(3)],
    photos: {
      '小孟·1': { src: '/relay/a.webp', anchor: '要点二', caption: '原始说明', source: '内部出处' },
      议题2: { src: 'https://example.invalid/private.png' },
      议题3: { src: '/art/ink-bike.webp' },
    },
    citations: { '小孟·1': { name: '小孟' } },
    cover: '/relay/b.webp',
    desk: { notes: '私有备注' },
    structure: { groups: [{ head: -1, children: [1, 2], label: '小孟建议' }], focus: { label: '小孟' } },
  }
  const named = publicStageGraph(live, false)
  const hidden = publicStageGraph(live, true, named)
  assert.doesNotMatch(JSON.stringify(hidden), /小孟|私有|原始|出处|private/)
  assert.equal(hidden.branches[0].label, '片段 1')
  assert.equal(hidden.branches.length, 3)
  assert.equal(hidden.cover, '/relay/b.webp')
  assert.equal(hidden.branches[0].groups[0].items[1].image, '/relay/a.webp')
  assert.equal(hidden.branches[2].groups[0].items[0].image, '/art/ink-bike.webp')
  const removed = publicStageGraph({ ...live, outline: [], photos: {}, cover: null }, true, hidden)
  assert.equal(removed.activeId, 'root')
  assert.doesNotMatch(JSON.stringify(removed), /要点|webp/)
})
