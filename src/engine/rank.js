import { rankTopic } from '../meetingGraph.js'
import { sharedTerm } from '../speechRelations.js'

const eligible = new Set(['topic', 'question', 'goal', 'claim', 'decision'])
const elapsed = (r) =>
  Number.isFinite(r.beginMs) && Number.isFinite(r.endMs) ? Math.max(0, r.endMs - r.beginMs) : 0

// A grounded topic can accumulate several different assertions before the
// next topic is named. Count each audio interval once. Counting a second
// claim in that interval requires at least two previously unused anchors.
// Only bound live topics are eligible, never a loose pile of source ids.
function recentWindow(node, sources, votes, rows, ordinal, meaningful, now) {
  const verified = new Set(node.refs.map((r) => r.sourceId))
  if (verified.size < 3) return
  const seen = new Set(),
    notes = new Set(),
    recent = []
  let through = -Infinity,
    high = 0,
    total = 0,
    returns = 0,
    explicit = 0,
    promoted,
    last = -1
  for (const source of sources) {
    if (!verified.has(source)) continue
    const index = ordinal.get(source)
    const row = rows[index],
      vote = votes.get(source)
    if (
      !vote.notes?.length ||
      row.provisional ||
      row.verifiedShort ||
      !vote.ms ||
      row.endMs <= through ||
      /撤回|作废|更正|收回|说错|别记录/u.test(row.text)
    )
      continue
    const text = row.text.replace(/[\s\p{P}]+/gu, '')
    if (seen.has(text)) continue
    const hits = new Set()
    let added = 0
    for (const note of vote.notes) {
      if (notes.has(note) || note.length < 4) continue
      const words = new Set()
      for (let i = 1; i < note.length; i++) {
        const w = note.slice(i - 1, i + 1)
        if (!hits.has(w) && text.includes(w)) words.add(w)
      }
      if (words.size < 2) continue
      for (const pair of words) hits.add(pair)
      notes.add(note)
      added++
    }
    if (!added) continue
    seen.add(text)
    const duration = Math.min(15000, row.endMs - Math.max(row.beginMs, through))
    total += duration
    if (sharedTerm(node.label, row.text, 3)) explicit++
    if (last >= 0 && index - last >= 3 && meaningful.some((i) => i > last && i < index)) returns++
    through = row.endMs
    last = index
    recent.push({
      duration,
      end: through,
      notes: added,
      links: vote.links,
      literal: sharedTerm(node.label, row.text),
    })
    while (recent[0]?.end <= through - 90000) recent.shift()
    const ms = recent.reduce((s, v) => s + Math.min(v.duration, 90000 - (through - v.end)), 0)
    const points = recent.reduce((s, v) => s + v.notes, 0)
    const links = new Set(recent.flatMap((e) => e.links)).size
    const sufficient = points >= 3 && (ms >= 30000 || links >= 2)
    high = sufficient ? high + 1 : 0
    if (high >= 2 && recent.length >= 3 && recent.filter((e) => e.literal).length >= 2)
      promoted = { points, ms, links, last, reason: 'window' }
  }
  if (total >= 30000 && explicit >= 3 && returns >= 2)
    return { points: notes.size, ms: total, returns, last, reason: 'recurring', quiet: false }
  if (!promoted) return
  const quiet = now - through >= 30000 && meaningful.filter((i) => i > last).length >= 3
  return { ...promoted, quiet }
}

// A long explanation may contain no decision or emphasis. The regular
// mention + duration + recency score then caps at 35. Measure coverage
// separately. A duplicate transcript, overlapping intervals or a fan-out
// of points citing the same sentence cannot manufacture time or breadth.
function coverage(label, sources, votes, rows, ordinal) {
  const words = new Set(),
    notes = new Set()
  let previous = -1,
    through = -Infinity,
    duration = 0,
    returns = 0,
    literal = 0
  for (const source of sources) {
    const entry = votes.get(source)
    const index = ordinal.get(source)
    const row = rows[index]
    if (!entry.notes || !entry.ms || row.endMs <= through) continue
    const value = row.text.replace(/[\s\p{P}]+/gu, '')
    const note = entry.notes.find((n) => !notes.has(n))
    if (!note || value.length < 4 || words.has(value) || /撤回|作废|不要记录|说错了|[?？]/u.test(row.text))
      continue
    words.add(value)
    notes.add(note)
    if (sharedTerm(label, row.text)) literal++
    if (previous >= 0 && index - previous >= 3) returns++
    previous = index
    duration += Math.min(15000, row.endMs - Math.max(row.beginMs, through))
    through = row.endMs
  }
  if (notes.size < 5 || literal < 2 || (duration < 60000 && !(duration >= 40000 && returns))) return null
  return { points: notes.size, ms: duration, returns, last: previous }
}

// A surviving proof can be rediscovered on replay. Reconstruct promotion
// from ordered, distinct utterances instead of counting invocations. At most
// eight units of recency plus two low-score checks are needed after a gap.
function replay(events, age, mayRetire) {
  let emphasis = -Infinity,
    decision = false,
    count = 0,
    duration = 0
  let core = false,
    high = 0,
    low = 0,
    score = 0
  const neighbors = new Set(),
    purposes = new Set()
  function update(age, heard, position) {
    // The emphasis bonus lasts for the same window as recency. Without
    // expiry, a score of 55 could never fall below 45 even years later.
    const explicit = position - emphasis < 8
    score = rankTopic({ explicit, decision, links: neighbors.size, count, seconds: duration / 1000, age })
    high = score >= 55 ? high + 1 : 0
    low = score < 35 ? low + 1 : 0
    if (heard && (high >= 2 || (explicit && purposes.size >= 2))) core = true
  }
  let position = 0
  for (const event of events) {
    position += event.gap
    count++
    duration += event.ms
    if (event.explicit) emphasis = position
    decision ||= !!event.decision
    for (const id of event.links) neighbors.add(id)
    for (const id of event.purposes) purposes.add(id)
    update(0, true, position)
  }
  for (let step = 1; step <= Math.min(age, 10); step++) {
    // Time passing is not a second utterance in favour of promotion.
    update(step, false, position + step)
  }
  if (low >= 3 && mayRetire) core = false
  return { score, core: !!core }
}

// Relational neighbors and votes are distinct. More edges from a single
// speaker/source cannot inflate mentions or duplicate its speaking time.
export function rankNodes({ nodes, edges, signals, rows, protectedIds, pins, now }, previous) {
  const ordinal = new Map(rows.map((r, i) => [r.sourceId, i]))
  const ledger = new Map()
  const meaningful = new Set()
  function event(id, source) {
    if (!ledger.has(id)) ledger.set(id, new Map())
    const map = ledger.get(id)
    if (!map.has(source))
      map.set(source, {
        ms: elapsed(rows[ordinal.get(source)]),
        links: [],
        purposes: [],
      })
    return map.get(source)
  }
  for (const node of nodes.values()) {
    for (const { sourceId } of node.refs) {
      const item = event(node.id, sourceId)
      if (node.role === 'decision') item.decision = true
      if (node.owner && node.status !== 'pending') {
        const parent = event(node.owner, sourceId)
        if (node.role === 'decision') parent.decision = true
        if (!node.generated && !['example', 'question'].includes(node.role)) {
          const label = node.label.replace(/[\s\p{P}]+/gu, '')
          if (label.length >= 4 && node.refs.length === 1) {
            ;(parent.notes ||= []).push(label)
            meaningful.add(ordinal.get(sourceId))
          }
        }
      }
    }
  }
  for (const s of signals) {
    const item = event(s.id, s.sourceId)
    if (s.explicit) item.explicit = true
    if (s.decision) item.decision = true
  }
  for (const edge of edges) {
    const { from, to, kind } = edge
    const start = nodes.get(from).owner || from,
      end = nodes.get(to).owner || to
    for (const { sourceId } of edge.refs) {
      const a = event(from, sourceId),
        b = event(to, sourceId)
      if (start !== end) {
        a.links.push(end)
        b.links.push(start)
        if (from !== start) event(start, sourceId).links.push(end)
        if (to !== end) event(end, sourceId).links.push(start)
      }
      if (kind === 'purpose') b.purposes.push(from)
    }
  }

  const cache = new Map()
  const approved = [...meaningful]
  for (const node of nodes.values()) {
    const { id, role } = node
    const votes = ledger.get(id)
    const sources = votes ? [...votes.keys()].sort((a, b) => ordinal.get(a) - ordinal.get(b)) : []
    if (!sources.length || node.status !== 'confirmed') {
      node.score = 0
      node.core = node.status === 'confirmed' && pins.has(id)
      continue
    }
    const last = ordinal.get(sources.at(-1))
    const age = Math.min(10, rows.length - last - 1)
    const elapsedMs = now - (rows[last].endMs ?? rows[last].arrivedMs ?? now)
    const mayRetire = elapsedMs >= 15000 && !protectedIds.has(id)
    const events = sources.map((s, i) => ({
      ...votes.get(s),
      gap: i === 0 ? 0 : Math.min(8, ordinal.get(s) - ordinal.get(sources[i - 1])),
    }))
    const key = JSON.stringify([events, age, mayRetire])
    const old = previous?.get(id)
    const result = old?.key === key ? old.result : replay(events, age, mayRetire)
    cache.set(id, { key, result })
    const sustained =
      role === 'topic' && !node.generated && sources.length >= 5 && !/^片段\s*\d+$/u.test(node.label)
        ? coverage(node.label, sources, votes, rows, ordinal)
        : null
    const window =
      role === 'topic' && !node.generated && !node.mathematical && !/^片段\s*\d+$/u.test(node.label)
        ? recentWindow(node, sources, votes, rows, ordinal, approved, now)
        : null
    if (sustained || window) node.coverage = sustained || window
    const recent =
      sustained &&
      (rows.length - 1 - sustained.last < 5 ||
        now - rows[sustained.last].endMs < 45000 ||
        protectedIds.has(id))
    node.core =
      pins.has(id) ||
      (eligible.has(role) && result.core) ||
      !!recent ||
      !!(window && (!window.quiet || protectedIds.has(id)))
    node.score = result.score
  }
  return cache
}
