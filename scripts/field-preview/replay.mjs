// Offline evaluation of a previously recorded public talk. Only the projected
// graph, timing and validated local artwork are included in the preview.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { emptySynthesis, synthesisGraph, findPoint } from '../../src/liveSynthesis.js'
import { reviseMap } from '../../src/rollingMap.js'
import { placeCores, layoutField } from '../../src/fieldLayout.js'
import { resolveFieldView, insideFrame } from '../../src/fieldCamera.js'
export function replay(dir) {
  const rows = new Map(),
    photos = {},
    timeline = [],
    events = [],
    changes = []
  let state = emptySynthesis(),
    last = '',
    previous = {},
    view,
    decisions = 0,
    lost = 0,
    originalLoss = 0,
    prevIds = new Set()
  const problems = []
  function take(at) {
    const graph = synthesisGraph(state)
    graph.slots = placeCores(graph, previous)
    previous = graph.slots
    for (const branch of graph.branches) {
      for (const n of branch.groups[0].items) {
        const ref = findPoint(state, n.id).p.refs.at(-1)
        const row = rows.get(ref)
        if (!row) continue
        n.cue = row.begin
        n.end = row.end
      }
    }
    const world = layoutField(graph)
    view = resolveFieldView(world, null, 1920, 1080, view)
    const focus = world.byId.get(graph.activeId)
    if (focus && !insideFrame(focus, view, 1920, 1080)) problems.push([at, 'focus', focus.id])
    for (const [i, a] of world.nodes.entries())
      for (const b of world.nodes.slice(0, i)) {
        if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2)
          problems.push([at, 'overlap', a.id, b.id])
      }
    if (world.nodes.length !== world.byId.size) problems.push([at, 'ids'])
    timeline.push({ at, graph })
  }
  take(0)
  for (const line of readFileSync(join(dir, 'records.ndjson'), 'utf8').trim().split(/\r?\n/)) {
    const r = JSON.parse(line)
    if (r.event === 'final') rows.set(r.id, r)
    if (r.event === 'request') {
      const row = rows.get(r.id)
      row.last = last
      last = (last + ' ' + row.text).slice(-224)
    }
    if (r.event === 'paint' && r.graph) {
      const ids = new Set(r.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items.map((n) => n.id))))
      originalLoss += [...prevIds].filter((k) => !ids.has(k)).length
      prevIds = ids
    }
    if (r.event === 'decision') {
      const edited = reviseMap(state, r.result, rows.get(r.id))
      decisions++
      for (const b of state.branches) for (const p of b.points) if (!findPoint(edited.state, p.id)) lost++
      state = edited.state
      changes.push({ at: r.at, operations: edited.changes.map((c) => c.op) })
      take(r.at)
    }
    if (r.event === 'image' && /^[a-f0-9]{15}$/.test(r.key)) {
      const match = findPoint(state, r.point)
      if (!match || !match.p.text.includes(r.word)) continue
      const url = readFileSync(join(dir, 'photos', r.key + '.txt'), 'utf8').trim()
      if (!/^data:image\/(?:png|jpeg|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(url)) continue
      photos[r.key] = url
      match.p.image = r.key
      match.p.imageWord = r.word
      take(r.at)
    }
  }
  const graph = timeline.at(-1).graph
  for (const b of graph.branches)
    for (const n of b.groups[0].items) if (n.cue != null) events.push({ id: n.id, at: n.cue, end: n.end })
  const stats = {
    decisions,
    originalLoss,
    lost,
    cores: graph.branches.length,
    points: events.length,
    links: graph.links.length,
    images: Object.keys(photos).length,
    problems,
  }
  return { timeline, photos, events, graph, stats, changes }
}
