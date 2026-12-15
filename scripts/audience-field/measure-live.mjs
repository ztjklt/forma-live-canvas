// Audit *captured* events, without contacting any provider or simulating
// the queue. Outcomes on these development recordings are not human recall.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const [dir] = process.argv.slice(2)
const raw = (file) => readFileSync(join(dir, file), 'utf8')
const records = (file) =>
  raw(file + '.ndjson')
    .trim()
    .split('\n')
    .map(JSON.parse)
const read = (file) => JSON.parse(raw(file + '.json'))
const input = read('input'),
  report = read('report')
const finals = records('events').filter((x) => x.event.final),
  calls = records('decisions')
const samples = read('screen'),
  changes = read('projection')
const frames = read('timeline').filter((x) => x.graph)
const digest = (value) => createHash('sha256').update(value).digest('hex')
const counts = (values) => values.reduce((m, k) => ({ ...m, [k]: (m[k] || 0) + 1 }), {})
const durations = (values) => {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b)
  const at = (p) => xs[Math.ceil(xs.length * p) - 1] ?? null
  return { n: xs.length, median: at(0.5), p95: at(0.95), longest: at(1) }
}
assert.equal(input.finished, true)
assert.equal(report.actual, true)
assert.equal(report.errors.length, 0)
assert.equal(report.invalidMaps, 0)
assert.equal(finals.length, input.finals)
assert.ok(changes.every((e, i) => !i || e.audioMs >= changes[i - 1].audioMs))
assert.ok(calls.every((c) => digest(finals[c.ref].event.final) === c.sha256))
const rows = finals.map(({ event: e }, ref) => {
  const list = changes.filter((v) => v.ref === ref)
  const final = list.find((v) => v.kind === 'final')
  const answer = list.find((v) => v.kind === 'answer')
  const repair = list.find((v) => v.kind === 'repair')
  const delta = answer?.added > 0 ? answer : null
  const rawEnd = Math.round(e.to * 1000)
  const frame = delta && frames.find((f) => f.at >= delta.audioMs && f.graph.revision === delta.revision)
  const id = frame?.graph.activeId
  const next = changes.find((v) => v.kind === 'answer' && v.added && v.ref > ref)
  const shown =
    id &&
    samples.find((s) => s.t >= delta.audioMs && s.t < (next?.audioMs ?? Infinity) && s.visible?.includes(id))
  const settled =
    id &&
    samples.find(
      (s) =>
        s.t >= delta.audioMs &&
        s.t < (next?.audioMs ?? Infinity) &&
        s.settledFocus === id &&
        s.visible?.includes(id),
    )
  return {
    ref,
    start: Math.round(e.at * 1000),
    rawEnd,
    received: final.received,
    service: answer?.ms,
    asrLag: final.received - rawEnd,
    waiting: answer?.started - final.received,
    added: answer?.added || 0,
    repair: !!repair,
    reason: answer?.reason,
    segments: counts(answer?.coverage?.map((c) => c.status) || []),
    committed: delta?.audioMs,
    graphLag: delta ? delta.audioMs - rawEnd : null,
    inView: shown?.t,
    settled: settled?.t,
    active: answer?.active,
    cores: answer?.cores,
  }
})
const additions = rows.filter((r) => r.added > 0)
const coreEvents = changes
  .filter((m) => m.raised.length || m.retired.length)
  .map(({ audioMs, raised, retired, cores, revision }) => ({ audioMs, raised, retired, cores, revision }))
const final = frames.at(-1).graph
const transitions = changes
  .filter((c) => c.fresh.length || c.raised.length || c.retired.length || c.cards.length)
  .map((c) => ({
    at: c.audioMs,
    topic: c.active,
    links: c.fresh.map((l) => l.label),
    cores: c.cores,
    resources: c.cards.map((card) => card.name),
  }))
const result = {
  audioHash: input.hash,
  eventHash: digest(raw('events.ndjson')),
  repeatedASR: !!input.repeatedSpeechEvents,
  audioSeconds: input.duration,
  finals: finals.length,
  calls: report.calls,
  api: report.usage,
  first: report.firstPublicMs,
  firstSpeech: finals[0].event.to,
  insertions: additions.length,
  addedPoints: report.newPoints,
  addedRepairs: report.addedRepairs,
  noNewPoint: rows.length - additions.length,
  segments: counts(changes.flatMap((c) => c.coverage?.map((q) => q.status) || [])),
  short: { attempts: report.attempts, verified: report.verified, closed: report.closed },
  service: durations(rows.map((r) => r.service)),
  asr: durations(rows.map((r) => r.asrLag)),
  waiting: durations(rows.map((r) => r.waiting)),
  commitLag: durations(additions.map((r) => r.graphLag)),
  observedFocusLag: durations(additions.map((r) => r.settled - r.rawEnd)),
  publicVersions: report.maps,
  branches: final.branches.length,
  coreEvents,
  peak: report.maxCores,
  finalCores: report.final.cores,
  linkTypes: counts(final.links.map((e) => e.kind)),
  semantic: report.final.semantic,
  publicPoints: final.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).length,
  chapters: report.markers,
  transitions,
  rows,
}
writeFileSync(join(dir, '计时核对.json'), JSON.stringify(result, null, 2))
const { transitions: _, rows: __, chapters: ___, ...summary } = result
console.log(JSON.stringify(summary, null, 2))
