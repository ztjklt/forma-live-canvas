// Replay only captured, authenticated turn responses locally. Compare the
// clusterers on precisely the same accepted point set and the same clock.
// This does not estimate how a fresh model call would have changed the text.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createShadow } from '../../src/engine/adapters.js'
import { stageView } from '../../src/editorial.js'
import { analysisInput } from '../../src/meetingGraph.js'
import { writerContext, literalTurn } from '../../src/topicFlow.js'
import { projectStage } from '../../src/engine/project.js'
import { judgeTurn, repairPool } from '../../src/engine/liveTurns.js'
import { reviewSchedule } from '../../src/engine/threads.js'
import { snapshotFor, unpackProposals } from '../../src/engine/storage.js'
import { readArrangement } from '../../src/engine/arrangementStorage.js'
import { canvasData } from '../../src/sessions.js'
import { enrichGraph } from '../../src/engine/enrichment.js'
const [dir, output, publicReplay, photo] = process.argv.slice(2)
const frames = []
const images = {}
if (photo) {
  const pic = JSON.parse(readFileSync(photo, 'utf8'))
  assert.ok(pic.status === 'ok' && pic.mode === 'image' && pic.id && pic.image?.src)
  images[pic.id] = pic.image
}
const table = (file) => {
  const path = join(dir, file + '.ndjson')
  return existsSync(path)
    ? readFileSync(path, 'utf8').split('\n').slice(0, -1).filter(Boolean).map(JSON.parse)
    : []
}
const events = table('projection'),
  reviews = table('reviews'),
  relations = table('relations'),
  decisions = table('decisions'),
  supplements = table('additional')
const finals = table('events')
  .filter((d) => d.event.final)
  .map((d) => d.event)
const s = {
  newCanvas: true,
  id: 'live-run',
  writer: 'deepseek',
  title: decisions[0].title,
  theme: 'ink',
  records: [],
  outline: [],
  sources: {},
  threadMode: true,
  autoArt: false,
}
const tape = createShadow(s.id),
  pool = repairPool(),
  pending = new Map()
const traces = [],
  seen = new Set()
let legacy,
  flash,
  full,
  previousOwners,
  movements = 0
function flatten(g) {
  return g.branches
    .flatMap((b) => b.groups.flatMap((group) => group.items.map((p) => JSON.stringify([p.text, p.cue]))))
    .sort()
}
function count(g) {
  const links = g.links.filter((l) => l.kind !== 'reference')
  return {
    regions: g.branches.length,
    detail: g.branches.reduce((n, b) => n + b.groups.length, 0),
    single: g.branches.filter((b) => b.groups.flatMap((g) => g.items).length === 1).length,
    core: g.branches.filter((b) => b.core).length,
    links: links.length,
  }
}
for (const item of events) {
  const { ref, kind, audioMs } = item
  if (kind === 'final') {
    assert.equal(s.records.length, ref)
    const f = finals[ref]
    s.records.push({ text: f.final, begin: f.at, end: f.to, recorded: true })
    tape.sync(
      s.records,
      s.outline.map((b) => ({ id: b.topicId, label: b.label })),
    )
  } else if (kind === 'answer') {
    const source = decisions.find((d) => d.ref === ref)
    assert.equal(source.sha256, createHash('sha256').update(s.records[ref].text).digest('hex'))
    const turn = judgeTurn({
      live: s,
      refs: [ref],
      context: analysisInput(s, [ref]),
      previous: writerContext(s.outline, s.records[ref].text),
      result: source.result,
      shadow: tape,
      ticket: tape.batch([ref]),
    })
    pool.count()
    Object.assign(s, turn.extras, turn.change)
    const extra = supplements.find((r) => r.ref === ref)
    if (extra) pending.set(ref, pool.take(turn, s, tape))
  } else if (kind === 'repair') {
    const req = pending.get(ref)
    assert(req, '未找到补提原句')
    const second = judgeTurn({
      ...req,
      live: s,
      result: supplements.find((d) => d.ref === ref).result,
      shadow: tape,
    })
    if (second.change) Object.assign(s, second.extras, second.change)
  } else if (kind === 'review') {
    const answer = reviews.find((r) => r.ref === ref && r.accepted && !seen.has(r))
    assert(answer, '复核记录缺失')
    seen.add(answer)
    const req = reviewSchedule().take(full, answer.began, true)
    assert(req, '复核条件不符')
    const checked = req.finish(answer.result, full)
    assert(checked)
    s.structureReview = checked
  } else if (kind === 'relations') {
    const row = relations.find((r) => r.serial === item.serial && r.accepted)
    assert.ok(row?.checked, '独立复核记录缺失')
    s.relationReview = row.checked
  } else if (kind === 'local') {
    Object.assign(s, literalTurn(s, s.records[ref], ref))
  }
  const opts = { proposals: s.suggestions || [] }
  const stage = stageView(s)
  legacy = projectStage(
    { ...stage, routeBook: undefined, structureReview: undefined, relationReview: undefined },
    tape,
    opts,
    legacy,
  )
  flash = projectStage({ ...stage, structureReview: undefined, relationReview: undefined }, tape, opts, flash)
  full = projectStage(stage, tape, opts, full)
  const points = flatten(full.graph)
  assert.deepEqual(flatten(legacy.graph), points, '仅改分区时不得丢失任何要点')
  assert.deepEqual(flatten(flash.graph), points)
  const v = count(full.graph)
  const owners = new Map(
    full.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items.map((p) => [p.id, b.id]))),
  )
  const moved =
    kind === 'review' && previousOwners
      ? [...owners].filter(([id, owner]) => previousOwners.has(id) && previousOwners.get(id) !== owner).length
      : 0
  movements += moved
  previousOwners = owners
  if (publicReplay && frames.at(-1)?.graph.revision !== full.graph.revision) {
    const { graph } = enrichGraph(full.graph, full, tape.rows, { sessionId: s.id, role: 'presenter', images })
    frames.push({ at: audioMs, graph })
  }
  traces.push({
    moved,
    at: audioMs,
    ref,
    kind,
    ...(kind === 'relations' ? { audit: full.relationAudit, serial: item.serial } : {}),
    points: points.length,
    legacy: count(legacy.graph),
    flash: count(flash.graph),
    full: v,
    evidence: full.bonds?.map(([kind, , , , method]) => [kind, method]) || [],
    semantic: full.graph.links.filter((e) => e.kind !== 'reference').map((e) => [e.kind, e.from, e.to]),
    connections: full.graph.connections?.map((e) => [e.kind, e.fromPoint, e.toPoint, e.statement]),
    bridge: full.graph.bridge,
    match: v.regions === item.branches && v.core === item.cores.length && v.detail === item.sections,
  })
}
const atFirst = (key) => traces.find((e) => e[key].core >= 2)?.at ?? null
const saved = snapshotFor(s, tape, [], s.suggestions || [], full)
const reopened = canvasData(JSON.parse(JSON.stringify({ ...s, engineV2: saved })))
assert(!reopened.reviewStructure)
const tape2 = createShadow(reopened.id)
tape2.sync(reopened.records, [], { restoring: true, snapshot: reopened.engineV2 })
reopened.routeBook = readArrangement(reopened, reopened.engineV2.sources, reopened.engineV2.arrangement)
const resumed = projectStage(stageView(reopened), tape2, {
  proposals: unpackProposals(reopened.engineV2, tape2.rows),
})
const shape = (g) => g.branches.map((b) => [b.label, !!b.core, b.groups.map((section) => section.label)])
assert.deepEqual(shape(resumed.graph), shape(full.graph))
assert.deepEqual(flatten(resumed.graph), flatten(full.graph))
const report = {
  movements,
  restored: count(resumed.graph),
  description:
    '离线固定新一轮的识别和提炼结果。只改变排版归组与评分，不调用模型。每步对比要点原文和原声位置的多重集。',
  steps: traces.length,
  matched: traces.filter((r) => r.match).length,
  firstPair: Object.fromEntries(['legacy', 'flash', 'full'].map((k) => [k, atFirst(k)])),
  last: traces.at(-1),
}
writeFileSync(output, JSON.stringify({ ...report, traces }, null, 2))
if (publicReplay) {
  const original = JSON.parse(readFileSync(join(dir, 'input.json'), 'utf8'))
  assert.ok(original.finished && original.hash)
  const { hash, duration } = original
  writeFileSync(
    join(publicReplay, 'input.json'),
    JSON.stringify({ hash, duration, finished: true, offline: true, submitted: 0 }),
  )
  writeFileSync(join(publicReplay, 'timeline.json'), JSON.stringify(frames))
}
console.log(report)
