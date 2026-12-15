// Cross-check independently recorded runs of one audio file. Annotations
// are post hoc. Do not use them for live inference or point selection.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const [out, ...dirs] = process.argv.slice(2)
assert.ok(dirs.length)
const read = (dir, file) => JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'))
const experiments = [],
  runs = []
const baseline = read(dirs[0], '逐帧对比').earlier.summary
for (const dir of dirs) {
  const a = read(dir, '逐帧对比')
  const v = a.later.summary
  const q = read(dir, '现场关系'),
    ratings = read(dir, '逐条批注')
  const report = read(dir, '原声/report')
  const fixed = read(dir, '本轮重放')
  const events = read(dir, '原声/projection')
  const pre = read(dir, '关系核查')
  assert.equal(v.audio, baseline.audio)
  assert.equal(a.earlier.summary.audio, baseline.audio)
  assert.equal(a.earlier.summary.firstPoint, baseline.firstPoint)
  assert.equal(a.earlier.summary.final.points, baseline.final.points)
  assert.ok(!v.asrReused && report.actual && !report.repeatedSpeechEvents)
  assert.equal(report.errors.length, 0)
  assert.equal(report.invalidMaps, 0)
  assert.equal(v.danglingLinks, 0)
  assert.equal(fixed.matched, fixed.steps)
  assert.equal(events.length, fixed.steps)
  assert.equal(q.summary.proposed, ratings.length)
  assert.ok(q.summary.replayMatched)
  const cases = q.rows.map((r, i) => {
    assert.equal(r.id, ratings[i][0])
    const added = ['internal', 'cross'].includes(r.verdict)
    if (added) assert.ok(Number.isFinite(r.published))
    return {
      accepted: added,
      grade: ratings[i][1],
      source: r.suggested === true ? 'guided' : r.suggested === false ? 'unlisted' : 'legacy',
      n: i + 1,
    }
  })
  const stats = (rows) => ({
    n: rows.length,
    valid: rows.filter((x) => x.grade === 'valid').map((x) => x.n),
    weak: rows.filter((x) => x.grade === 'weak').length,
    invalid: rows.filter((x) => x.grade === 'invalid').length,
    unknown: rows.filter((x) => x.grade === 'unknown').length,
    accepted: rows.filter((x) => x.accepted).map((x) => x.n),
    acceptedValid: rows.filter((x) => x.accepted && x.grade === 'valid').map((x) => x.n),
  })
  const latencies = q.calls
    .filter((r) => r.received)
    .map((r) => r.latency)
    .sort((a, b) => a - b)
  const latency = (p) => latencies[Math.ceil(latencies.length * p) - 1]
  const digest = {
    checks: fixed.steps,
    firstCross: pre.later.metrics.firstCross ?? null,
    firstBoth: pre.later.metrics.firstCorePair ?? null,
    controllers: q.summary,
    reviewed: stats(cases),
    guided: stats(cases.filter((c) => c.source === 'guided')),
    own: stats(cases.filter((c) => c.source === 'unlisted')),
    latency: { p50: latency(0.5), p95: latency(0.95) },
    movementAfterReview: fixed.movements,
    versions: v.snapshots,
    canvas: report.stats,
    atlas: report.overviewStats,
  }
  runs.push({ dir, summary: v, digest })
  for (const name of readdirSync(dir))
    if (/复验\d+\.json$/u.test(name)) {
      const { meter, error, ms } = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      if (meter) experiments.push({ name, meter, error, ms })
    }
}
const sum = (arr) =>
  Object.fromEntries(['calls', 'tokens', 'cost', 'failed'].map((k) => [k, arr.reduce((v, r) => v + r[k], 0)]))
const submitted = runs.reduce((n, r) => n + r.summary.submitted, 0)
const totals = {
  runs: sum(runs.map((r) => r.summary.api)),
  checks: sum(experiments.map((e) => e.meter)),
  deepseek: sum(runs.map((r) => r.summary.api).concat(experiments.map((e) => e.meter))),
  submitted,
  asr: submitted * 0.00033,
}
const data = { baseline, runs, experiments, totals }
writeFileSync(out, JSON.stringify(data, null, 2))
console.log(totals)
