// Audit receipts in the private capture folder. Never embed this report
// in the audience replay. Publication means the semantic edge is present
// in the graph, not that a particular viewport chose it as a headline.
import assert from 'node:assert/strict'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [dir, destination, offline] = process.argv.slice(2)
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
const logs = (file) => {
  const name = join(dir, file + '.ndjson')
  if (!existsSync(name)) return []
  return readFileSync(name, 'utf8').split('\n').slice(0, -1).filter(Boolean).map(JSON.parse)
}
const input = read('input'),
  events = logs('events').filter((e) => e.event.final)
const decisions = logs('relations'),
  receipts = logs('rejected-pairs'),
  projections = logs('projection')
const frames = new Map()
if (input.finished) {
  assert.ok(!input.offline && input.hash)
  for (const frame of read('timeline')) {
    if (frame.graph && !frames.has(frame.graph.revision)) frames.set(frame.graph.revision, frame)
  }
}
const replay = offline
  ? JSON.parse(readFileSync(offline, 'utf8')).traces.filter((x) => x.kind === 'relations')
  : null
const count = (xs, k) =>
  xs.reduce((r, x) => {
    const v = x[k] ?? 'unknown'
    r[v] = (r[v] || 0) + 1
    return r
  }, {})
const rows = [],
  calls = [],
  same = new Set()
const added = new Set(['cross', 'internal'])
const symmetric = (k) => k === 'compare' || k === 'parallel'
const edge = (e, d) =>
  e.kind === d.kind &&
  ((e.from === d.from && e.to === d.to) || (symmetric(d.kind) && e.from === d.to && e.to === d.from))
for (const r of decisions) {
  const id = r.serial
  const event = projections.find((p) => p.kind === 'relations' && p.serial === id)
  calls.push({
    id,
    at: r.at,
    began: r.began,
    latency: r.ms,
    proposed: r.result?.proposed,
    received: r.accepted,
    error: r.error,
  })
  if (!r.accepted) continue
  assert.ok(event)
  const frame = frames.get(event.revision)
  const byId = new Map(r.input.points.map((p) => [p.id, p]))
  const turns = new Map(
    r.input.turns.map((t) => {
      const ref = events.findLastIndex((f, i) => i <= r.ref && f.event.final === t.text)
      assert.ok(ref >= 0, '不明来源')
      const final = projections.find((e) => e.kind === 'final' && e.ref === ref)
      assert.ok(final.audioMs <= r.began, '证据在提议后才出现')
      return [t.id, { ...t, ref, at: events[ref].event.at }]
    }),
  )
  assert.equal(r.result.proposed, r.audit.length)
  assert.deepEqual(
    r.audit.map((a) => a.index),
    Array.from({ length: r.result.proposed }, (_, i) => i),
  )
  if (replay) assert.deepEqual(replay.find((x) => x.serial === id)?.audit, r.audit, '重放判定不一致')
  for (const d of r.audit) {
    const c = r.result.candidates.find((x) => x.index === d.index)
    const row = {
      id: id + '.' + (d.index + 1),
      index: rows.length + 1,
      at: r.at,
      verdict: d.status,
      reason: d.reason,
      crossing: d.crossing,
    }
    if (c) {
      const from = byId.get(c.from),
        to = byId.get(c.to)
      const refs = c.evidence.map((e) => {
        const t = turns.get(e.turn)
        assert.ok(t.text.includes(e.quote))
        return { at: t.at, ref: t.ref, quote: e.quote, fresh: t.fresh }
      })
      assert.ok(refs.some((r) => r.fresh))
      const pair = [from, to].map((p) => [turns.get(p.turn).ref, p.text])
      if (symmetric(c.kind)) pair.sort()
      const key = JSON.stringify([c.kind, pair])
      Object.assign(row, {
        kind: c.kind,
        strength: c.strength,
        ...(typeof c.suggested === 'boolean' ? { suggested: c.suggested } : {}),
        from: from.text,
        to: to.text,
        fromRef: turns.get(from.turn).ref,
        toRef: turns.get(to.turn).ref,
        evidence: refs,
        repeat: same.has(key),
      })
      same.add(key)
    } else {
      assert.ok(r.result.rejected.some((x) => x.index === d.index))
      const saved = receipts.find((x) => x.serial === id && x.index === d.index)
      if (saved) {
        const from = byId.get(saved.from),
          to = byId.get(saved.to)
        assert.equal(d.reason, saved.reason)
        const refs = saved.evidence.map(({ turn, start, length }) => {
          const t = turns.get(turn)
          assert.ok(start >= 0 && length >= 2 && start + length <= t.text.length)
          return { ref: t.ref, at: t.at, quote: t.text.slice(start, start + length), fresh: t.fresh }
        })
        Object.assign(row, {
          kind: saved.kind,
          from: from.text,
          to: to.text,
          fromRef: turns.get(from.turn).ref,
          toRef: turns.get(to.turn).ref,
          evidence: refs,
          partialReceipt: true,
        })
      }
    }
    if (added.has(d.status)) {
      assert.ok(
        event.fresh.some((e) => edge(e, d)),
        '新增判定没有对应的要点关系',
      )
      if (input.finished) {
        assert.ok(
          frame?.graph.links.some((e) => edge(e, d)),
          '画布中缺少已核验的边',
        )
        const hub = (id) =>
          frame.graph.branches.find((b) => b.groups.some((g) => g.items.some((p) => p.id === id)))
        const a = hub(d.from),
          b = hub(d.to)
        assert.ok(a && b)
        assert.equal(d.crossing, a !== b)
        assert.equal(d.status === 'cross', a !== b)
        Object.assign(row, {
          published: frame.at,
          fromArea: a.label,
          toArea: b.label,
          bothCore: d.crossing && !!a.core && !!b.core,
        })
        const states = [...frames.values()].filter(
          (f) => f.at >= frame.at && f.graph.links.some((e) => edge(e, d)),
        )
        row.presentAtEnd = [...frames.values()].at(-1).graph.links.some((e) => edge(e, d))
        row.everCross = states.some((f) =>
          f.graph.connections?.some((e) => edge({ kind: e.kind, from: e.fromPoint, to: e.toPoint }, d)),
        )
      }
    }
    rows.push(row)
  }
}
const received = calls.filter((x) => x.received)
const accepted = rows.filter((r) => added.has(r.verdict))
const summary = {
  complete: !!input.finished,
  requests: calls.length,
  completed: received.length,
  abstained: received.filter((c) => !c.proposed).length,
  proposed: calls.reduce((n, c) => n + (c.proposed || 0), 0),
  audited: rows.length,
  groundedPairs: same.size,
  status: count(rows, 'verdict'),
  reasons: count(rows, 'reason'),
  type: count(rows, 'kind'),
  shortlist: count(rows, 'suggested'),
  acceptedShortlist: count(accepted, 'suggested'),
  strength: count(rows, 'strength'),
  accepted: accepted.length,
  atEnd: accepted.filter((x) => x.presentAtEnd).length,
  bothCore: accepted.filter((x) => x.bothCore).length,
  everCross: accepted.filter((x) => x.everCross).length,
  replayMatched: !!replay,
}
if (input.finished) {
  const report = read('report')
  assert.equal(report.relationCalls, decisions.length)
  assert.equal(report.proposed, summary.proposed)
  assert.equal(report.relationErrors, calls.length - received.length)
  if (replay) assert.equal(replay.length, received.length)
}
if (destination)
  writeFileSync(destination, JSON.stringify({ summary, calls, rows }, null, 2), { mode: 0o600 })
console.log(JSON.stringify(summary))
