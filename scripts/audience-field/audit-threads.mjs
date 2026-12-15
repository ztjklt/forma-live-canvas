import { readFileSync as read, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const [before, after, out] = process.argv.slice(2)
const file = (dir, key) => JSON.parse(read(join(dir, key + '.json'), 'utf8'))
const rows = (dir, key) =>
  read(join(dir, key + '.ndjson'), 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(JSON.parse)
function inspect(dir) {
  const input = file(dir, 'input'),
    report = file(dir, 'report'),
    projection = file(dir, 'projection')
  const frames = file(dir, 'timeline').filter((f) => f.graph)
  const events = rows(dir, 'events').filter((e) => e.event.final)
  const proposals = rows(dir, 'decisions')
  const summaries = file(dir, '计时核对')
  const stats = []
  let last,
    changes = 0,
    relocations = 0,
    renames = 0
  const rawErrors = [],
    checks = [],
    status = new Map(),
    questions = []
  assert(input.finished && report.actual && !report.invalidMaps && !report.errors.length)
  assert.equal(events.length, proposals.length)
  for (const turn of proposals) {
    const e = events[turn.ref]
    assert.equal(turn.sha256, createHash('sha256').update(e.event.final).digest('hex'))
    assert.ok(turn.began >= turn.queued && turn.queued >= e.at - 500)
  }
  for (const f of frames) {
    const g = f.graph
    if (g.revision === last?.revision) continue
    const step = projection.find((c) => c.revision === g.revision && c.changed)
    const at = step?.audioMs ?? f.at,
      regions = g.branches
    const ids = new Set(),
      pointMap = new Map(),
      owners = new Map()
    let single = 0,
      cross = 0,
      linked = 0,
      detail = 0,
      dangling = 0
    const add = (id, holder) => {
      assert(!ids.has(id), 'duplicate ' + id + ' @ ' + at)
      ids.add(id)
      owners.set(id, holder)
    }
    for (const b of regions) {
      add(b.id, b.id)
      if (b.groups.flatMap((g) => g.items).length === 1) single++
      for (const group of b.groups) {
        detail++
        add(group.id, b.id)
        for (const item of group.items) {
          assert(Number.isFinite(item.cue) ? item.cue * 1000 < at + 1000 : true, 'future audio')
          add(item.id, b.id)
          pointMap.set(item.id, item.text)
          if (!status.has(item.id)) {
            status.set(item.id, at)
            if (
              /(?:把那个|把这个|因为|与其|所以说|这个时候|就是说|然后就|之后呢|关于这个|还有一个|为了这个|比如说|到这个|先把|提出一个|从这个)$/u.test(
                item.text,
              )
            )
              questions.push({ at, caption: item.text })
          }
        }
      }
    }
    for (const e of g.links) {
      if (!owners.has(e.from) || !owners.has(e.to)) dangling++
      if (e.kind === 'reference') continue
      linked++
      if (owners.get(e.from) !== owners.get(e.to)) cross++
    }
    if (dangling) rawErrors.push({ at, dangling })
    const cores = regions.filter((r) => r.core)
    if (step?.kind === 'review' && last) {
      const removed = [...last.pointMap].filter(([id, s]) => pointMap.get(id) !== s)
      const newItems = [...pointMap].filter(([id, s]) => last.pointMap.get(id) !== s)
      const moves = [...pointMap.keys()].filter((id) => last.owners.get(id) !== owners.get(id)).length
      const nameChanges = regions.filter(
        (b) => last.labels.has(b.id) && last.labels.get(b.id) !== b.label,
      ).length
      relocations += moves
      renames += nameChanges
      changes += Number(moves > 0)
      checks.push({
        at,
        previous: last.n,
        next: regions.length,
        moves,
        renames: nameChanges,
        removed: removed.length,
        added: newItems.length,
      })
    }
    const s = {
      at,
      revision: g.revision,
      n: regions.length,
      sections: detail,
      points: pointMap.size,
      single,
      core: cores.length,
      ids: cores.map((b) => b.id),
      labels: cores.map((b) => b.label),
      semantic: linked,
      cross,
      bridge: g.bridge?.label,
    }
    stats.push(s)
    last = { ...s, owners, pointMap, labels: new Map(regions.map((b) => [b.id, b.label])) }
  }
  const steady = (dt) => {
    for (const [i, s] of stats.entries()) {
      if (s.core < 2 || s.at + dt > input.duration * 1000) continue
      let still = s.ids
      for (let j = i + 1; j < stats.length && stats[j].at < s.at + dt && still.length >= 2; j++)
        still = still.filter((id) => stats[j].ids.includes(id))
      if (still.length >= 2)
        return { at: s.at, names: s.labels.filter((_, index) => still.includes(s.ids[index])) }
    }
    return null
  }
  const lastFrame = frames.at(-1).graph
  const composition = lastFrame.branches.map((b) => ({
    id: b.id,
    name: b.label,
    core: !!b.core,
    kind: b.category,
    level: b.level,
    sections: b.groups.map((g) => g.label || b.label),
    points: b.groups.flatMap((g) => g.items).length,
  }))
  const summary = {
    audio: input.hash,
    seconds: input.duration,
    submitted: input.submitted,
    asrReused: !!input.repeatedSpeechEvents,
    finals: input.finals,
    firstPoint: summaries.first,
    firstCore: stats.find((s) => s.core)?.at,
    firstTwo: steady(0),
    firstPairFor60s: steady(60000),
    final: stats.at(-1),
    peak: Math.max(...stats.map((s) => s.core)),
    snapshots: stats.length,
    reviewRearrangements: changes,
    locationsChanged: relocations,
    renames,
    reviewed: checks.length,
    changedPointVersions: checks.reduce((s, c) => s + c.removed + c.added, 0),
    danglingLinks: rawErrors.length,
    unsettled: summaries.insertions - summaries.observedFocusLag.n,
    focus: summaries.observedFocusLag,
    lag: summaries.commitLag,
    bridges: stats.filter((s) => s.bridge).map((s) => s.at),
    calls: report.byModel || report.usage,
    api: report.usage,
    reviewCalls: report.reviews || 0,
    acceptedReviews: report.acceptedReviews || 0,
  }
  return { summary, composition, stats, checks, rawErrors, questions }
}
const earlier = inspect(before),
  later = inspect(after)
assert.equal(earlier.summary.audio, later.summary.audio)
assert(!later.summary.asrReused && later.summary.submitted >= later.summary.seconds - 0.1)
const intervals = Array.from({ length: Math.floor(later.summary.seconds / 30) + 1 }, (_, i) => i * 30000)
  .concat(later.summary.seconds * 1000)
  .map((at) => {
    const view = (s) => s.stats.findLast((e) => e.at <= at)
    return { at, previous: view(earlier), current: view(later) }
  })
writeFileSync(out, JSON.stringify({ earlier, later, intervals }, null, 2))
console.log(JSON.stringify([earlier.summary, later.summary], null, 2))
assert.equal(later.summary.changedPointVersions, 0)
assert.equal(later.summary.danglingLinks, 0)
