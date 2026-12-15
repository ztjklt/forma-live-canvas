// Reconstruct intervals using the actual publication clock. A camera bridge,
// a shared-term shortcut and a cross-region assertion are different events.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const [previous, current, destination] = process.argv.slice(2)

function audit(dir) {
  const read = (file) => JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'))
  const logs = (name) =>
    existsSync(join(dir, name + '.ndjson'))
      ? readFileSync(join(dir, name + '.ndjson'), 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map(JSON.parse)
      : []
  const input = read('input')
  assert.ok(input.finished && !input.offline && input.hash)
  const published = read('projection')
  const book = new Map()
  for (const v of published) if (v.changed && !book.has(v.revision)) book.set(v.revision, v)
  const reviews = logs('reviews')
  const independent = logs('relations')
  const changes = [],
    intervals = [],
    cameras = [],
    open = new Map(),
    objects = new Map()
  const index = new Set()
  for (const frame of read('timeline')) {
    const g = frame.graph
    if (!g || index.has(g.revision)) continue
    index.add(g.revision)
    const event = book.get(g.revision)
    const at = event?.audioMs ?? frame.at
    assert.ok(at >= (changes.at(-1)?.at ?? 0))
    const nodes = new Map()
    const add = (id, text, area) => {
      nodes.set(id, { id, text, area: area.id, name: area.label, core: !!area.core })
      if (!objects.has(id)) objects.set(id, text)
    }
    for (const b of g.branches) {
      add(b.id, b.label, b)
      for (const k of b.groups) {
        add(k.id, k.label, b)
        for (const p of k.items) add(p.id, p.text, b)
      }
    }
    const seen = new Set()
    let cross = 0,
      both = 0,
      nav = 0
    for (const e of g.links) {
      const a = nodes.get(e.from),
        b = nodes.get(e.to)
      assert.ok(a && b, '悬空关系 @ ' + at)
      const outer = a.area !== b.area
      const cores = outer && a.core && b.core
      if (outer) {
        if (e.kind === 'reference') nav++
        else {
          cross++
          if (cores) both++
        }
      }
      const key = [e.kind, e.from, e.to].join('/')
      seen.add(key)
      const state = [a.area, b.area, a.core, b.core, a.name, b.name].join('/')
      if (open.get(key)?.state !== state) {
        const item = { start: at, kind: e.kind, label: e.label, outer, cores, a, b }
        if (open.has(key)) open.get(key).item.end = at
        open.set(key, { state, item })
        intervals.push(item)
      }
    }
    for (const [k, v] of open)
      if (!seen.has(k)) {
        v.item.end = at
        open.delete(k)
      }
    for (const c of g.connections || []) {
      const a = nodes.get(c.fromPoint),
        b = nodes.get(c.toPoint)
      assert.ok(a && b && a.area === c.from && b.area === c.to && a.area !== b.area, '跨区端点不匹配 @ ' + at)
      assert.ok(seen.has([c.kind, c.fromPoint, c.toPoint].join('/')), '关系无底层依据 @ ' + at)
    }
    if (g.bridge) {
      const h = g.bridge
      const key = [h.kind, h.fromPoint, h.toPoint, h.focus].join('/')
      if (!cameras.some((c) => c.key === key))
        cameras.push({
          at,
          key,
          verified: !!h.verified,
          statement: h.statement,
          a: nodes.get(h.fromPoint),
          b: nodes.get(h.toPoint),
        })
    }
    changes.push({
      at,
      revision: g.revision,
      kind: event?.kind,
      cross,
      both,
      nav,
      regions: g.branches.length,
      cores: g.branches.filter((b) => b.core).map((b) => b.label),
      evidence: event?.evidenceLinks || 0,
    })
  }
  const first = (key) => changes.find((s) => s[key])?.at ?? null
  const end = changes.at(-1)
  const steps = changes.filter((s) => s.cores.length < 2)
  const tail = end.cores.length >= 2 ? changes[changes.lastIndexOf(steps.at(-1)) + 1]?.at : null
  const metrics = {
    states: changes.length,
    firstCross: first('cross'),
    firstCorePair: first('both'),
    firstEvidence: first('evidence'),
    firstMultiple: changes.find((s) => s.cores.length >= 2)?.at ?? null,
    multipleToEnd: tail,
    peakCoreLinks: Math.max(...changes.map((s) => s.both)),
    peakLinks: Math.max(...changes.map((s) => s.cross)),
    reviewCount: reviews.length,
    reviewsAccepted: reviews.filter((v) => v.accepted).length,
    relationCalls: independent.length,
    proposed:
      reviews.flatMap((v) => v.result?.joins || []).length +
      independent.reduce((n, v) => n + (v.result?.proposed || 0), 0),
    independentAdditions: independent
      .flatMap((v) => v.audit || [])
      .filter((a) => ['internal', 'cross'].includes(a.status)).length,
    final: end,
  }
  return { hash: input.hash, metrics, cameras, intervals, changes, labels: Object.fromEntries(objects) }
}
const earlier = audit(previous),
  later = audit(current)
assert.equal(earlier.hash, later.hash)
writeFileSync(destination, JSON.stringify({ earlier, later }, null, 2))
console.log(JSON.stringify([earlier.metrics, later.metrics]))
