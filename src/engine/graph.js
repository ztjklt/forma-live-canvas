import { hiddenSpeech } from '../speechRelations.js'
import { evidenceIndex, refFor, uniqueRefs, validRef, resolveRefs, refKey, versionKey } from './evidence.js'
import { proposalRef, validateProposals, relationLabels } from './proposals.js'
import { concept, nameIndex, statements } from './relations.js'
import { rankNodes } from './rank.js'
import { claimReader } from './claimRelations.js'
import { formulaTopics, attachFormulas } from './formulas.js'

const internal = Symbol('private knowledge indices')
const symmetric = new Set(['related', 'compare', 'parallel'])
const roles = new Set(['claim', 'example', 'goal', 'decision', 'question', 'observation', 'action'])
const ok = (label) =>
  !hiddenSpeech(label) && label.trim() && !/[<>]|(?:https?|javascript|data):/iu.test(label)
const distinct = (items) => Array.from(new Set(items))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const pair = (kind, from, to) => (symmetric.has(kind) && to < from ? [to, from] : [from, to])
const edgeId = (kind, from, to) => [kind, ...pair(kind, from, to)].map(encodeURIComponent).join(':')
function add(map, key, item) {
  if (!map.has(key)) map.set(key, [])
  map.get(key).push(item)
}

function roleOf(point) {
  if (roles.has(point.role)) return point.role
  if (/[？?]$/u.test(point.text)) return 'question'
  if (/^(?:决定|决议|最终决定|确定采用)/u.test(point.text)) return 'decision'
  if (/^(?:待办|负责人|执行|行动项)/u.test(point.text)) return 'action'
  if (/(?:\d+(?:\.\d+)?)\s*(?:%|％|分钟|秒|元|人|次|倍)/u.test(point.text)) return 'observation'
  return 'claim'
}

// Transfer the existing point, never its text or a copy, into the returning
// speaker's example episode. Until the closing statement is verified the
// previous topic has no right to inherit the case.
function seed(topics, index, actions, rejected) {
  const nodes = new Map(),
    aliases = new Map(),
    cases = []
  const resolve = (id) => aliases.get(id) || id
  const make = (item, label, role, owner) => {
    if (!item.id || typeof item.id !== 'string' || !ok(label) || nodes.has(item.id)) return
    const refs = resolveRefs(item.refs, index)
    if (item.refs?.length && !refs.length) return
    const node = { id: item.id, label, role, refs, status: 'confirmed' }
    if (owner) node.owner = owner
    nodes.set(item.id, node)
    return node
  }
  for (const topic of topics) {
    const parent = make(topic, topic.label, 'topic')
    if (!parent) continue
    for (const point of topic.points || []) make(point, point.text, roleOf(point), topic.id)
  }
  for (const a of actions) {
    if (a.op === 'rename') {
      const node = nodes.get(resolve(a.target))
      if (!node || !ok(a.label)) continue
      node.names = distinct([...(node.names || []), node.label])
      node.label = a.label
    } else if (a.op === 'merge') {
      const from = nodes.get(resolve(a.from)),
        to = nodes.get(resolve(a.to))
      if (!from || !to || !!from.owner !== !!to.owner || from === to) {
        rejected.push({ reason: 'merge' })
        continue
      }
      for (const [old, current] of aliases) if (current === from.id) aliases.set(old, to.id)
      aliases.set(from.id, to.id)
      to.refs = uniqueRefs([...to.refs, ...from.refs])
      to.names = distinct([...(to.names || []), from.label, ...(from.names || [])])
      for (const child of nodes.values()) if (child.owner === from.id) child.owner = to.id
      nodes.delete(from.id)
    }
  }
  for (const node of nodes.values()) {
    if (!node.owner || !node.refs.length) continue
    const held = node.refs.map((r) => index.get(r.sourceId)).filter((r) => r.decision?.action === 'hold')
    if (!held.length) continue
    const origin = held[0].decision.origin
    const hasOrigin =
      validRef(origin, index) &&
      held.every((h) => validRef(h.decision.origin, index) && refKey(h.decision.origin) === refKey(origin))
    const id = 'case:' + (origin?.sourceId || held[0].sourceId)
    const close = held[0].explanation
    const explained = !!(
      hasOrigin &&
      close &&
      ok(close.term) &&
      validRef(close.ref, index) &&
      refKey(close.origin) === refKey(origin) &&
      close.examples.every((r) => validRef(r, index)) &&
      held.every((h) => close.examples.some((r) => r.sourceId === h.sourceId))
    )
    if (!nodes.has(id))
      nodes.set(id, {
        id,
        label: '案例待核',
        role: 'topic',
        status: 'pending',
        generated: true,
        refs: hasOrigin ? [origin] : [refFor(held[0])],
      })
    const branch = nodes.get(id)
    if (!branch.generated) continue
    const owner = nodes.get(node.owner)
    owner.refs = owner.refs.filter((r) => !held.some((h) => h.sourceId === r.sourceId))
    node.owner = id
    node.role = 'example'
    if (!explained) continue
    branch.label = close.term
    branch.status = 'confirmed'
    branch.refs = uniqueRefs([origin, close.ref])
    for (const row of held)
      cases.push({ kind: 'example', from: node.id, to: id, ref: refFor(row), requires: [origin, close.ref] })
  }
  return { nodes, aliases, resolve, cases }
}

// Keep the expensive text interpretation local. Appending an unrelated
// heading invalidates only rows containing that name. A contextual phrase
// depends on its immediate predecessor; a hidden turn breaks that chain.
function read(rows, index, nodes, previous) {
  const base = nameIndex(nodes.values())
  const old = previous?.names || new Map()
  const renamed = distinct([...base.names.keys(), ...old.keys()]).filter(
    (n) => old.get(n) !== base.names.get(n),
  )
  const cache = new Map(),
    goals = new Map(),
    focus = new Map()
  for (const [i, row] of rows.entries()) {
    if (!index.has(row.sourceId)) continue
    const id = row.sourceId,
      prior = rows[i - 1]
    const stamp = JSON.stringify([row.revision, row.text, row.speaker, prior?.sourceId, prior?.revision])
    const last = previous?.cache.get(id)
    const reuse = last?.stamp === stamp && !renamed.some((s) => row.text.includes(s))
    const hits = reuse ? last.hits : base.mentions(row.text)
    const signal = reuse ? last.signal : concept(row, hits)
    cache.set(id, { stamp, hits, signal })
    if (!signal) continue
    let target = base.names.get(signal.label)
    if (target === null) continue
    if (!target) {
      target = goals.get(signal.label) || 'goal:' + id
      if (!goals.has(signal.label)) {
        if (nodes.has(target)) continue
        nodes.set(target, {
          id: target,
          label: signal.label,
          role: 'goal',
          status: 'confirmed',
          generated: true,
          refs: [],
        })
        goals.set(signal.label, target)
      }
      nodes.get(target).refs.push(refFor(row))
    }
    focus.set(id, { id: target, explicit: !!signal.emphasis })
  }
  const dictionary = goals.size ? nameIndex(nodes.values()) : base
  const goalChanges = distinct([...goals.keys(), ...(previous?.goals.keys() || [])]).filter(
    (s) => goals.get(s) !== previous?.goals.get(s),
  )
  let prior,
    previousOrder,
    reparsed = 0
  for (const row of rows) {
    const id = row.sourceId,
      entry = cache.get(id)
    if (!entry) {
      prior = null
      continue
    }
    const last = previous?.cache.get(id)
    const adjacent = row.order == null || previousOrder == null || row.order === previousOrder + 1
    const context =
      adjacent && prior?.ref && /(?:这|那|刚才的|前面的)(?:两|[二三四五六七八九十]|\d)/u.test(row.text)
        ? prior
        : null
    if (
      entry.hits === last?.hits &&
      !goalChanges.some((s) => row.text.includes(s)) &&
      last.context === context
    ) {
      entry.result = last.result
    } else {
      const hits = goals.size ? dictionary.mentions(row.text) : entry.hits
      entry.result = statements(row, hits, context)
      reparsed++
    }
    entry.context = context
    prior = entry.result
    previousOrder = row.order
  }
  return { names: base.names, cache, goals, focus, reparsed, dictionary }
}

function collect(input, index, seeded, parsed) {
  const { nodes, resolve, cases } = seeded
  const facts = [...cases],
    signals = [],
    groups = [],
    withdrawn = new Set()
  let activeId
  const history = [],
    retired = new Map(),
    retractedEdges = new Set(),
    priorSources = new Set()
  const proof = (kind, from, to, source) => edgeId(kind, from, to) + '/' + source
  const readClaims = claimReader(nodes)
  for (const row of input.rows) {
    const id = row.sourceId,
      result = parsed.cache.get(id)?.result
    activeId = undefined
    if (!result) {
      readClaims(null)
      continue
    }
    const context = row.decision
    const focus = parsed.focus.get(id)
    if (focus) activeId = focus.id
    else if (context?.action === 'resume') {
      const target = resolve(context.target.id)
      activeId = nodes.has(target) ? target : parsed.dictionary.names.get(context.target.label)
    } else if (context?.action === 'explain' || context?.action === 'hold') {
      activeId = 'case:' + context.origin.sourceId
    }
    priorSources.add(id)
    if (result.undoGroup) groups.pop()
    if (result.retract) {
      const { ids, kind, goal } = result.retract
      if (!kind && ids.length === 1 && (goal || nodes.get(ids[0])?.role === 'goal')) {
        // A speaker can withdraw their own goal. A second speaker's
        // independent endorsement and unrelated statements still stand.
        const target = ids[0]
        const removed = retired.get(target) || new Set()
        for (const source of priorSources) {
          if (index.get(source)?.speaker === row.speaker) removed.add(source)
        }
        retired.set(target, removed)
      } else {
        const matches = (event) =>
          event.speaker === row.speaker &&
          !withdrawn.has(event.ref) &&
          !retractedEdges.has(event.proof) &&
          (!kind || event.kind === kind) &&
          (!ids.length || ids.every((id) => event.ids.includes(id)))
        const affected = history.findLast(matches)
        if (affected && !kind && !ids.length) withdrawn.add(affected.ref)
        else if (affected) {
          // Withdrawing support does not invalidate a separate rebuttal
          // or decision sharing the same transcription segment.
          for (const event of history) {
            if (event.ref !== affected.ref || !matches(event)) continue
            if (event.proof) retractedEdges.add(event.proof)
            for (const target of event.ids) {
              const set = retired.get(target) || new Set()
              if (nodes.get(target)?.generated && nodes.get(target)?.role === 'claim') set.add(event.ref)
              if (set.size) retired.set(target, set)
            }
          }
        }
      }
    }
    const relations = result.facts.filter((f) => f.kind !== 'grouping')
    relations.push(...readClaims(row, relations))
    const members = result.facts.filter((f) => f.kind === 'grouping')
    if (members.length) {
      groups.push(members)
      activeId = members.at(-1).from
    }
    if (result.stance) {
      const { kind, to, ref } = result.stance
      const owner = nodes.get(to)?.owner || to
      let from = [...nodes.values()].find(
        (n) => n.owner && n.id !== to && n.refs.length === 1 && n.refs[0].sourceId === id,
      )?.id
      if (!from) {
        from = 'stance:' + id
        if (!nodes.has(from))
          nodes.set(from, {
            id: from,
            label: row.text.slice(ref.start, ref.end),
            role: 'claim',
            refs: [ref],
            owner,
            status: 'confirmed',
            generated: true,
          })
      }
      relations.push({ kind, from, to, ref, requires: [] })
    }
    for (const f of relations) {
      facts.push(f)
      history.push({
        speaker: row.speaker,
        ref: id,
        kind: f.kind,
        ids: [f.from, f.to],
        proof: proof(f.kind, f.from, f.to, id),
      })
    }
    if (focus?.explicit) history.push({ speaker: row.speaker, ref: id, ids: [focus.id] })
    if (result.ref) for (const hit of result.hits) if (hit.id) signals.push({ id: hit.id, sourceId: id })
    for (const target of result.decisions) signals.push({ id: target, sourceId: id, decision: true })
    if (focus) signals.push({ ...focus, sourceId: id })
    else if (activeId) signals.push({ id: activeId, sourceId: id })
  }
  for (const [id, n] of nodes) {
    if (n.generated && n.role !== 'topic') n.refs = n.refs.filter((r) => !withdrawn.has(r.sourceId))
    const wasSourced = n.refs.length > 0
    if (retired.has(id)) n.refs = n.refs.filter((r) => !retired.get(id).has(r.sourceId))
    if (!n.refs.length && (wasSourced || n.generated)) nodes.delete(id)
  }
  for (const [id, n] of nodes) if (n.owner && !nodes.has(n.owner)) nodes.delete(id)
  const revoked = (id, source) => retired.get(id)?.has(source)
  const retracted = (kind, from, to, source) => retractedEdges.has(proof(kind, from, to, source))
  const valid = (f) =>
    nodes.has(f.from) &&
    nodes.has(f.to) &&
    !withdrawn.has(f.ref.sourceId) &&
    !revoked(f.from, f.ref.sourceId) &&
    !revoked(f.to, f.ref.sourceId) &&
    !retracted(f.kind, f.from, f.to, f.ref.sourceId) &&
    f.requires.every((r) => !withdrawn.has(r.sourceId))
  return {
    facts: facts.filter(valid),
    groups: groups.flat().filter(valid),
    withdrawn,
    revoked,
    retracted,
    signals: signals.filter(
      (s) => nodes.has(s.id) && !withdrawn.has(s.sourceId) && !revoked(s.id, s.sourceId),
    ),
    activeId: nodes.has(activeId) ? activeId : resolve(input.activeId),
  }
}

// The proposal is only a suggestion: a matching, independently parsed
// predicate already exists in facts. Unsupported suggestions remain private
// until a presenter confirms those exact live references.
function consider(proposals, anchors, index, parsed, claims, rejected) {
  const { nodes, resolve } = anchors
  if (!proposals?.length) return
  const allowed = [...nodes.keys(), ...anchors.aliases.keys()]
  const versions = new Map(Array.from(index.values(), (r) => [versionKey(r), refFor(r)]))
  const evidence = new Map()
  for (const f of claims.facts) add(evidence, f.ref.sourceId, f)
  const checked = []
  for (let pos = 0; pos < proposals.length; pos += 40) {
    const batch = proposals.slice(pos, pos + 40)
    const result = validateProposals(batch, { rows: index.values(), ids: allowed })
    for (const p of result.accepted) checked.push([pos + batch.indexOf(p), p])
    for (const r of result.rejected) rejected.push({ ...r, index: pos + r.index })
  }
  for (const [offset, p] of checked) {
    if (p.op === 'formula') continue
    const reject = (reason) => rejected.push({ index: offset, reason })
    const row = index.get(p.ref)
    const reading = parsed.cache.get(p.ref).result
    const ref = proposalRef(p, row)
    const requires = (p.requires || []).map((key) => versions.get(key))
    if (claims.withdrawn.has(p.ref) || requires.some((r) => claims.withdrawn.has(r.sourceId))) {
      reject('withdrawn')
      continue
    }
    if (p.op === 'resume') {
      const d = row.decision
      if (
        d?.action !== 'resume' ||
        d.ref.start < ref.start ||
        d.ref.end > ref.end ||
        (resolve(d.target.id) !== resolve(p.target) &&
          parsed.dictionary.names.get(d.target.label) !== resolve(p.target))
      )
        reject('context')
      continue
    }
    let from = resolve(p.from),
      to = resolve(p.to || p.target)
    if (p.target) {
      const points = Array.from(nodes.values()).filter(
        (n) => n.owner && n.refs.some((r) => r.sourceId === p.ref),
      )
      if (points.length !== 1) {
        reject('source_point')
        continue
      }
      from = points[0].id
    }
    if (from === to || !nodes.has(from) || !nodes.has(to)) {
      reject('endpoints')
      continue
    }
    if (claims.revoked(from, p.ref) || claims.revoked(to, p.ref) || claims.retracted(p.op, from, to, p.ref)) {
      reject('withdrawn')
      continue
    }
    const key = edgeId(p.op, from, to)
    const sameLine = (evidence.get(p.ref) || []).filter(
      (f) => f.ref.start <= ref.start && f.ref.end >= ref.end,
    )
    if (sameLine.some((f) => edgeId(f.kind, f.from, f.to) === key)) continue
    if (sameLine.some((f) => (f.from === to && f.to === from) || (f.from === from && f.to === to))) {
      reject('direction_or_kind')
      continue
    }
    if (!reading.ref || reading.hits.some((h) => !h.id)) {
      reject('unasserted')
      continue
    }
    const present = (id) =>
      reading.hits.some((h) => h.id === id && h.start >= ref.start && h.end <= ref.end) ||
      (!reading.hits.some((h) => h.id === id) && nodes.get(id).refs.some((r) => r.sourceId === p.ref))
    if (!p.target && !(present(from) && present(to))) {
      reject('unrelated')
      continue
    }
    claims.facts.push({ kind: p.op, from, to, ref, requires, candidate: true })
  }
}

function adjudicate({ nodes, resolve }, claims, index, actions, rejected) {
  const decisions = new Map(),
    pins = new Set()
  for (const a of actions) {
    if (a.op === 'pin') pins.add(resolve(a.target))
    if (a.op === 'unpin') pins.delete(resolve(a.target))
    if (a.op !== 'confirm' && a.op !== 'reject') continue
    const valid = (a.refs || []).filter((r) => validRef(r, index))
    if (!valid.length || valid.length !== a.refs.length) rejected.push({ reason: 'stale_decision' })
    for (const ref of valid) decisions.set(a.id + '/' + versionKey(ref), a.op)
  }
  const adjacency = new Map()
  const reaches = (start, target) => {
    const todo = [start],
      seen = new Set()
    while (todo.length) {
      const current = todo.pop()
      if (current === target) return true
      if (seen.has(current)) continue
      seen.add(current)
      todo.push(...(adjacency.get(current) || []))
    }
    return false
  }
  // Containment includes existing branch membership. A later edge cannot
  // disguise a cycle by referencing an interior point from another region.
  for (const node of nodes.values()) if (node.owner) add(adjacency, node.owner, node.id)
  const confirmed = new Map(),
    pending = new Map(),
    parents = new Map()
  for (const f of [...claims.facts, ...claims.groups]) {
    const kind = f.kind,
      [from, to] = pair(kind, f.from, f.to)
    const id = edgeId(kind, from, to)
    const verdict = decisions.get(id + '/' + versionKey(f.ref))
    if (verdict === 'reject') continue
    const candidate = f.candidate && verdict !== 'confirm'
    if (from === to || ((kind === 'contains' || kind === 'grouping') && reaches(to, from))) {
      rejected.push({ reason: 'cycle' })
      continue
    }
    if (kind === 'grouping') {
      parents.set(to, f)
      add(adjacency, from, to)
      continue
    }
    if (!candidate && kind === 'contains') add(adjacency, from, to)
    const map = candidate ? pending : confirmed
    if (!map.has(id)) {
      const edge = {
        id,
        from,
        to,
        kind,
        label: relationLabels[kind],
        refs: [],
        requires: [],
        status: candidate ? 'pending' : 'confirmed',
        method: verdict === 'confirm' ? 'manual' : candidate ? 'proposal' : 'speech',
      }
      if (candidate) edge.reason = 'await_confirmation'
      map.set(id, edge)
    }
    const edge = map.get(id)
    edge.refs.push(f.ref)
    edge.requires.push(...f.requires)
  }
  const groups = new Map()
  for (const f of parents.values()) {
    if (!groups.has(f.from)) groups.set(f.from, { parent: f.from, children: [], refs: [] })
    const g = groups.get(f.from)
    g.children.push(f.to)
    g.refs.push(f.ref, ...f.requires)
  }
  for (const g of groups.values()) g.refs = uniqueRefs(g.refs)
  for (const edge of [...confirmed.values(), ...pending.values()]) {
    edge.refs = uniqueRefs(edge.refs)
    edge.requires = uniqueRefs(edge.requires)
  }
  for (const id of confirmed.keys()) pending.delete(id)
  return {
    edges: [...confirmed.values()],
    pending: [...pending.values()],
    groups: [...groups.values()],
    pins,
  }
}

function materialize(result, previous, indices) {
  const changed = new Set()
  const reuse = (key, id, affect) => {
    const prior = new Map((previous?.[key] || []).map((n) => [n[id], n]))
    for (const [i, next] of result[key].entries()) {
      const old = prior.get(next[id])
      if (old && same(old, next)) result[key][i] = old
      else {
        if (old) affect(old)
        affect(next)
      }
      prior.delete(next[id])
    }
    for (const item of prior.values()) affect(item)
  }
  reuse('nodes', 'id', (n) => changed.add(n.id))
  reuse('edges', 'id', (e) => changed.add(e.from).add(e.to))
  reuse('groups', 'parent', (g) => [g.parent, ...g.children].forEach((id) => changed.add(id)))
  const bySource = new Map(),
    neighbors = new Map()
  for (const n of result.nodes) for (const r of n.refs) add(bySource, r.sourceId, n.id)
  for (const edge of result.edges) {
    add(neighbors, edge.from, edge.to)
    add(neighbors, edge.to, edge.from)
    for (const ref of [...edge.refs, ...edge.requires]) add(bySource, ref.sourceId, edge.id)
  }
  Object.defineProperty(result, internal, { value: { ...indices, bySource, neighbors } })
  result.changed = [...changed]
  return result
}

export function knowledgeStats(state) {
  const info = state?.[internal]
  return { reparsed: info?.reparsed || 0, affected: state.changed.length, sources: info?.cache.size || 0 }
}

// All actions and suggestions are inputs for this session, never implicit
// modifications carried by a previous frame. Dropping the optional cache
// (restore, undo, validation) therefore yields the same knowledge snapshot.
export function buildKnowledge(input, previous = null) {
  const { rows, actions = [], proposals = [], formulaReviews = [], protectedIds = [], now = 0 } = input
  const index = evidenceIndex(rows)
  const rejected = []
  const math = formulaTopics({ ...input, formulaReviews }, index)
  const anchors = seed(math.topics, index, actions, rejected)
  const { nodes, aliases } = anchors
  for (const id of math.details?.keys() || []) if (nodes.has(id)) nodes.get(id).mathematical = true
  for (const t of math.topics) if (t.formula && nodes.has(t.id)) nodes.get(t.id).mathematical = true
  const prior = previous?.[internal]
  const parsed = read(rows, index, nodes, prior)
  const claims = collect(input, index, anchors, parsed)
  attachFormulas(math, anchors, claims, index)
  consider(proposals, anchors, index, parsed, claims, rejected)
  const { edges, pending, groups, pins } = adjudicate(anchors, claims, index, actions, rejected)
  const activeId = nodes.has(claims.activeId) ? claims.activeId : undefined
  const rank = rankNodes(
    {
      nodes,
      edges,
      signals: claims.signals,
      rows: [...index.values()],
      now,
      protectedIds: new Set([...protectedIds.map(anchors.resolve), activeId]),
      pins: new Set([...pins, ...(math.cores || [])]),
    },
    prior?.rank,
  )
  return materialize(
    {
      nodes: [...nodes.values()],
      edges,
      pending,
      groups,
      activeId,
      aliases: Object.fromEntries(aliases),
      ...(math.details ? { formulas: math.decisions, pendingFormulas: math.pending } : {}),
      rejected,
    },
    previous,
    { ...parsed, rank },
  )
}
