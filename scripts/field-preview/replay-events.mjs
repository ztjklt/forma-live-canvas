// Re-run the two actual ingestion adapters. No provider, network, media
// capture or wall publishing is needed, even with the original NDJSON log.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'
import { createShadow } from '../../src/engine/adapters.js'

const fixture = new URL('../../tests/fixtures/engine/turns.ndjson', import.meta.url)
const film = new URL('../../previews/多核心画布/无聊与灵感·逐句回放.html', import.meta.url)
const sha = (s) => createHash('sha256').update(s).digest('hex')
const atMs = (r) => Math.round(r.at * 1000)
export function archive() {
  const html = readFileSync(film, 'utf8')
  const json = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)?.[1]
  const data = JSON.parse(json)
  assert.equal(
    sha(JSON.stringify(data.timeline)),
    '0181a512cab437b55253a6aa0e3d5264cf9bcc0481a08c61ec10dd5eee3ec19c',
  )
  assert.equal(
    sha(JSON.stringify(data.transcript)),
    '41502c3f598f1d9958cff5cdeea9627b8941df130fe26795e6f40cda30fdb69f',
  )
  return data
}
export function loadEvents(path) {
  const input = readFileSync(path || fixture)
  const hash = sha(input)
  assert.equal(
    hash,
    path
      ? '5874196e0561c40c32a4b381b1a0c47ce754e227b542361df439da2ad9889ea0'
      : '1689c7bb2f228ecd62f071b274f52c43b6a7075fc0142166a6a63d71581a1d22',
    '事件与固定节目版本不符',
  )
  return {
    hash,
    source: path ? 'recording' : 'excerpt',
    rows: input
      .toString()
      .trim()
      .split(/\r?\n/)
      .map(JSON.parse)
      .filter((r) => ['draft', 'final', 'request', 'decision'].includes(r.event)),
  }
}
export const items = (b) => b.groups.flatMap((g) => g.items)
export const owner = (graph, id) => graph.branches.find((b) => items(b).some((p) => p.id === id))

// Record numbers in the small excerpt have gaps. Map them to session-local
// handles by first appearance, retaining the original number in review data.
export function runPath(input, timeline, entry) {
  const adapter = createShadow('offline', () => 0)
  const studio = [],
    indices = new Map(),
    ids = new Map(),
    requests = new Map(),
    ticks = [],
    changes = [],
    nodes = new Map()
  let graph = timeline[0].graph,
    last = 0,
    cursor = 1,
    active = null
  function capture(at, trigger, decision) {
    const points = []
    for (const [source, info] of nodes) {
      const branch = owner(graph, info.point)
      if (!branch) continue
      const hint = adapter.compare(info.handle, branch.label)
      if (!['hold', 'explain', 'agree'].includes(hint.action)) continue
      const proposed = hint.action === 'hold' ? null : hint.action === 'agree' ? branch.label : hint.term
      points.push({
        source,
        point: info.point,
        action: hint.action,
        legacy: branch.label,
        proposed,
        topic: hint.target.label,
        ref: hint.ref,
      })
    }
    const prior = ticks.at(-1)
    if (decision?.target) {
      const refs = decision.target.evidence || []
      const cue = [...nodes.values()].findLast((n) => refs.includes(n.handle) && owner(graph, n.point))
      active = { action: decision.action, target: decision.target, revisit: cue?.point, at }
    } else if (decision && decision.action !== 'pass') active = null
    for (const p of points) {
      const old = prior?.points.find((other) => other.point === p.point)
      if (!old || old.action !== p.action || old.legacy !== p.legacy || old.proposed !== p.proposed)
        changes.push({ at, trigger, ...p })
    }
    ticks.push({ at, trigger, active, points, graph })
  }
  function advance(until) {
    while (cursor < timeline.length && atMs(timeline[cursor]) <= until) {
      const tick = timeline[cursor++]
      graph = tick.graph
      capture(atMs(tick), 'snapshot')
    }
  }
  for (const r of input.rows) {
    const time = atMs(r)
    assert.ok(time >= last, '事件时钟倒退')
    last = time
    advance(time - 1)
    if (!ids.has(r.id)) ids.set(r.id, ids.size + 1)
    const id = ids.get(r.id),
      handle = 'r' + id,
      point = 'p' + r.id
    if (r.event === 'draft') {
      if (entry === 'studio') adapter.draft(time, r.begin, r.end)
      else adapter.record({ ...r, id, event: 'draft' }, [], time)
    } else if (r.event === 'final') {
      const topics = graph.branches.map(({ id, label }) => ({ id, label }))
      if (entry === 'studio') {
        indices.set(r.id, studio.length)
        studio.push({ text: r.text })
        adapter.sync(studio, topics, { at: time, begin: r.begin, end: r.end })
        assert.equal(adapter.idsFor([studio.length - 1])[0], handle)
      } else adapter.record({ ...r, id }, topics, time)
      const decision = adapter.current(handle).decision
      nodes.set(r.id, { point, handle })
      if (decision.action !== 'pass') capture(time, 'final', decision)
    } else if (r.event === 'request') {
      const ticket = entry === 'studio' ? adapter.batch([indices.get(r.id)]) : adapter.ticket([handle])
      assert.equal(ticket.refs[0].id, handle)
      requests.set(r.id, ticket)
      adapter.mark('request', ticket, time)
    } else {
      const ticket = requests.get(r.id)
      assert.ok(adapter.mark('decision', ticket, time))
      advance(time)
      // commit and audience acknowledgement are not present in the historical
      // stream. Do not substitute decision or screenshot timestamps for them.
    }
  }
  advance(Infinity)
  const report = adapter.report()
  return { ticks, changes, report }
}

export function comparePaths(input = loadEvents(), data = archive()) {
  const a = runPath(input, data.timeline, 'record')
  const b = runPath(input, data.timeline, 'studio')
  assert.deepEqual(a.report, b.report, '两条入口的时序或判断不一致')
  assert.deepEqual(a.changes, b.changes, '两条入口的归属差异不一致')
  const finals = input.rows.filter((r) => r.event === 'final')
  const times = finals.map((row) => {
    const events = input.rows.filter((r) => r.id === row.id)
    const time = (kind) => {
      const r = events.find((e) => e.event === kind)
      return r ? atMs(r) : null
    }
    const requestMs = time('request'),
      decisionMs = time('decision')
    const finalMs = atMs(row),
      segmentEndMs = Math.round(row.end * 1000)
    return {
      source: row.id,
      segmentEndMs,
      firstDraftMs: time('draft'),
      finalMs,
      requestMs,
      decisionMs,
      endToFinalMs: finalMs - segmentEndMs,
      finalToDecisionMs: decisionMs === null ? null : decisionMs - finalMs,
      paintAckMs: null,
    }
  })
  const metadata = {
    times,
    hash: input.hash,
    source: input.source,
    finals: finals.length,
    events: input.rows.length,
    replies: input.rows.filter((r) => r.event === 'decision').length,
    paths: ['studio', 'record'],
    matching: true,
    changes: a.changes,
    ...a.report,
  }
  return { metadata, ticks: a.ticks, data }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { records: { type: 'string' }, out: { type: 'string' } } })
  const { metadata: m } = comparePaths(loadEvents(values.records))
  if (values.out) writeFileSync(values.out, JSON.stringify(m, null, 2) + '\n', { mode: 0o600 })
  console.log(m.source, m.finals, '条定稿，', m.replies, '次旧决策，双入口一致')
  console.table(
    m.changes.map(({ at, point, action, legacy, proposed }) => ({ at, point, action, legacy, proposed })),
  )
}
