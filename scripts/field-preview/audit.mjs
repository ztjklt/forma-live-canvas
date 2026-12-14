// The archive stays local. Print only structural measurements and screen
// geometry, never a participant's words or a model request.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixtureDir } from '../../server/archive.js'
import { literalTurn, identifyTopics } from '../../src/topicFlow.js'
import { appendExcerpt } from '../../src/corrections.js'
import { stageView } from '../../src/editorial.js'
import { publicStageGraph } from '../../src/stageGraph.js'
import { layoutField, placeCores } from '../../src/fieldLayout.js'
import { insideFrame, resolveFieldView } from '../../src/fieldCamera.js'
import archive from '../../src/listeningRuns.json' with { type: 'json' }
const times = []
const runs = []
for (const sample of archive) {
  let data
  try {
    data = JSON.parse(await readFile(join(fixtureDir, sample.id + '.json'), 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    continue
  }
  for (const [id, { rows }] of data.entries()) {
    const live = {
      title: sample.title,
      sceneMode: sample.mode,
      writer: 'excerpt',
      outline: [],
      records: [],
      sources: {},
    }
    let graph, cam
    const stats = {
      run: id + 1,
      rows: rows.length,
      focus: 0,
      offscreen: 0,
      links: 0,
      overlaps: 0,
      duplicates: 0,
      maxNodes: 0,
      reframes: 0,
      longMoves: 0,
      minPx: Infinity,
      missingActive: 0,
    }
    for (const [i, r] of rows.entries()) {
      live.records.push(r)
      const turn = literalTurn(live, r, i) || appendExcerpt(live.outline, live.sources, r, i)
      live.outline = identifyTopics(turn.outline, live.outline)
      live.sources = turn.sources
      const view = stageView(live)
      const start = performance.now()
      const next = publicStageGraph(view, true, graph, 'ink')
      next.slots = placeCores(next, graph?.slots)
      graph = next
      const world = layoutField(graph)
      const last = cam
      cam = resolveFieldView(world, null, 1920, 1080, last)
      times.push(performance.now() - start)
      const focus = world.byId.get(world.activeId)
      if (focus) {
        stats.focus++
        if (!insideFrame(focus, cam, 1920, 1080)) stats.offscreen++
        stats.minPx = Math.min(stats.minPx, cam.k * (focus.font || 30))
      } else if (world.nodes.length > 1) stats.missingActive++
      if (last) {
        const travel = Math.hypot(cam.x - last.x, cam.y - last.y) * Math.min(cam.k, last.k)
        if (travel > 50 || Math.abs(Math.log(cam.k / last.k)) > 0.08) stats.reframes++
        if (travel > 1920) stats.longMoves++
      }
      stats.maxNodes = Math.max(stats.maxNodes, world.nodes.length)
      stats.duplicates += world.nodes.length - world.byId.size
      stats.links = Math.max(stats.links, graph.links.length)
      for (const [j, a] of world.nodes.entries())
        for (let k = 0; k < j; k++) {
          const b = world.nodes[k]
          if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2) stats.overlaps++
        }
    }
    runs.push(stats)
  }
}
times.sort((a, b) => a - b)
const sum = (key) => runs.reduce((n, r) => n + r[key], 0)
console.table(runs)
console.log({
  runs: runs.length,
  rows: times.length,
  focus: sum('focus'),
  missingActive: sum('missingActive'),
  offscreen: sum('offscreen'),
  overlaps: sum('overlaps'),
  duplicates: sum('duplicates'),
  reframes: sum('reframes'),
  longMoves: sum('longMoves'),
  minPx: Math.min(...runs.map((r) => r.minPx)),
  maxNodes: Math.max(...runs.map((r) => r.maxNodes)),
  p50: times[Math.floor(times.length * 0.5)],
  p95: times[Math.floor(times.length * 0.95)],
})
if (sum('offscreen') + sum('duplicates') + sum('overlaps')) process.exitCode = 1
