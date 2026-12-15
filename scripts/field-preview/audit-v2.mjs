// Read only local fixtures. Advance the planner on segment end times and
// scheduled focus changes. Geometry is synchronous here, so a settled view
// means a resolved camera, never a measured display acknowledgement.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixtureDir } from '../../server/archive.js'
import { literalTurn, identifyTopics } from '../../src/topicFlow.js'
import { appendExcerpt } from '../../src/corrections.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
import { planField } from '../../src/engine/plan.js'
import { layoutField, stabilizeField } from '../../src/fieldLayout.js'
import { insideFrame, resolveFieldView } from '../../src/fieldCamera.js'
import { readingLevel, readingPlan } from '../../src/fieldReading.js'
import archive from '../../src/listeningRuns.json' with { type: 'json' }

const times = [],
  runs = []
const projectionOnly = process.argv.includes('--projection-only')
const width = 1920,
  height = 1080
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
      id: sample.id + '-' + id,
      title: sample.title,
      sceneMode: sample.mode,
      writer: 'excerpt',
      outline: [],
      records: [],
      sources: {},
    }
    const adapter = createShadow(live.id, () => 0)
    const interaction = { sessionId: live.id, preview: true }
    let graph, cam, output, plan, viewport, level
    const stats = {
      run: id + 1,
      rows: rows.length,
      focus: 0,
      titleOnly: 0,
      missingActive: 0,
      frames: 0,
      offscreen: 0,
      overlaps: 0,
      duplicates: 0,
      maxNodes: 0,
      reframes: 0,
      longMoves: 0,
      minPx: Infinity,
    }

    function project(now) {
      const input = output.graph
      if (!projectionOnly) plan = planField(input, plan, viewport, interaction, now)
      graph = stabilizeField(plan?.graph || input, graph)
      const world = layoutField(graph)
      const last = cam
      cam = resolveFieldView(world, null, width, height, last)
      stats.frames++
      const focus = world.byId.get(world.activeId)
      if (focus) {
        if (!insideFrame(focus, cam, width, height)) stats.offscreen++
        stats.minPx = Math.min(stats.minPx, cam.k * (focus.font || 30))
      }
      if (last) {
        const travel = Math.hypot(cam.x - last.x, cam.y - last.y) * Math.min(cam.k, last.k)
        if (travel > 50 || Math.abs(Math.log(cam.k / last.k)) > 0.08) stats.reframes++
        if (travel > width) stats.longMoves++
      }
      stats.maxNodes = Math.max(stats.maxNodes, world.nodes.length)
      stats.duplicates += world.nodes.length - world.byId.size
      for (const [j, a] of world.nodes.entries())
        for (let k = 0; k < j; k++) {
          const b = world.nodes[k]
          if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2) stats.overlaps++
        }
      level = readingLevel(cam.k, width, height, level)
      const { states } = readingPlan(world, cam, cam.k, width, height, level, focus?.id, new Set())
      const visibleIds = [...states].filter(([, s]) => s !== 'mark' && s !== 'pin').map(([id]) => id)
      viewport = {
        width,
        height,
        focusId: focus?.id,
        graphRevision: graph.revision,
        visibleIds,
        settledAt: now,
      }
      if (!projectionOnly) plan = planField(input, plan, viewport, interaction, now)
      return focus
    }

    for (const [i, r] of rows.entries()) {
      live.records.push(r)
      const turn = literalTurn(live, r, i) || appendExcerpt(live.outline, live.sources, r, i)
      live.outline = identifyTopics(turn.outline, live.outline)
      live.sources = turn.sources
      const start = performance.now()
      adapter.sync(
        live.records,
        live.outline.map((b) => ({ id: b.topicId, label: b.label })),
      )
      output = projectStage(live, adapter, { hidden: true, theme: 'ink' }, output)
      const now = Math.round(r.end * 1000)
      const next = rows[i + 1] ? Math.round(rows[i + 1].end * 1000) : Infinity
      let focus = project(now)
      if (plan?.nextAt != null && plan.nextAt < next) focus = project(plan.nextAt)
      if (focus) stats.focus++
      else if (!graph.branches.length && output.blocked.size === live.records.length) stats.titleOnly++
      else stats.missingActive++
      times.push(performance.now() - start)
    }
    runs.push(stats)
  }
}
times.sort((a, b) => a - b)
const sum = (key) => runs.reduce((n, r) => n + r[key], 0)
if (process.argv.includes('--table')) console.table(runs)
const report = {
  planner: !projectionOnly,
  runs: runs.length,
  rows: times.length,
  focus: sum('focus'),
  titleOnly: sum('titleOnly'),
  missingActive: sum('missingActive'),
  frames: sum('frames'),
  offscreen: sum('offscreen'),
  overlaps: sum('overlaps'),
  duplicates: sum('duplicates'),
  reframes: sum('reframes'),
  longMoves: sum('longMoves'),
  minPx: Math.min(...runs.map((r) => r.minPx)),
  maxNodes: Math.max(...runs.map((r) => r.maxNodes)),
  p50: times[Math.floor(times.length * 0.5)],
  p95: times[Math.floor(times.length * 0.95)],
}
console.log(JSON.stringify(report, null, 2))
if (
  runs.length !== archive.length * 2 ||
  report.longMoves > 14 ||
  report.minPx < 32 ||
  report.missingActive ||
  report.offscreen ||
  report.duplicates ||
  report.overlaps
)
  process.exitCode = 1
