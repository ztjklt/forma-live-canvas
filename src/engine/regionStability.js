// Ordered maximum-weight bipartite matching. A greedy largest intersection can
// steal the only landmark of another area. Each surviving item votes for its
// current location. Empty/missing intersections do not claim an identity.
export function matchRegions(scores) {
  const result = new Map()
  const counts = new Map()
  for (const weights of scores.values()) {
    for (const b of weights.keys()) counts.set(b, (counts.get(b) || 0) + 1)
  }
  const left = []
  for (const [a, weights] of scores) {
    if (!weights.size) continue
    const b = weights.keys().next().value
    if (weights.size === 1 && counts.get(b) === 1) result.set(a, b)
    else left.push(a)
  }
  const right = [...new Set(left.flatMap((a) => [...scores.get(a).keys()]))]
  const n = left.length,
    m = Math.max(n, right.length)
  if (!n) return result
  const u = new Float64Array(n + 1),
    v = new Float64Array(m + 1)
  const paired = new Int32Array(m + 1),
    from = new Int32Array(m + 1)
  for (let i = 1; i <= n; i++) {
    paired[0] = i
    const seen = new Uint8Array(m + 1),
      slack = new Float64Array(m + 1).fill(Infinity)
    let j = 0
    do {
      seen[j] = 1
      const k = paired[j],
        weights = scores.get(left[k - 1])
      let delta = Infinity,
        next
      for (let t = 1; t <= m; t++) {
        if (seen[t]) continue
        const cost = -(weights.get(right[t - 1]) || 0) - u[k] - v[t]
        if (cost < slack[t]) {
          slack[t] = cost
          from[t] = j
        }
        if (slack[t] < delta) {
          delta = slack[t]
          next = t
        }
      }
      for (let t = 0; t <= m; t++) {
        if (seen[t]) {
          u[paired[t]] += delta
          v[t] -= delta
        } else slack[t] -= delta
      }
      j = next
    } while (paired[j])
    do {
      const last = from[j]
      paired[j] = paired[last]
      j = last
    } while (j)
  }
  right.forEach((b, j) => {
    const a = left[paired[j + 1] - 1]
    if (a && scores.get(a).has(b)) result.set(a, b)
  })
  return result
}

// Local similarity is only a tie-breaker for a proposed assignment. It can
// never create a topic or publish an inference between two facts.
function terms(r) {
  const keys = new Set()
  for (const word of (r.label + ' ' + r.sample).toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu) ||
    []) {
    if (/\p{Script=Han}/u.test(word)) {
      for (let i = 1; i < word.length; i++) keys.add(word.slice(i - 1, i + 1))
    } else if (word.length > 2) keys.add(word)
  }
  return keys
}

function affinity(rows) {
  const keys = new Map(),
    frequency = new Map()
  for (const r of rows) {
    const set = terms(r)
    keys.set(r.id, set)
    for (const word of set) frequency.set(word, (frequency.get(word) || 0) + 1)
  }
  return (row, peers) => {
    let best = 0
    for (const p of peers) {
      if (p.id === row.id) continue
      let shared = 0
      for (const word of keys.get(row.id)) if (keys.get(p.id).has(word)) shared += 2 / frequency.get(word)
      best = Math.max(best, shared)
    }
    return best
  }
}

// Treat the proposal as local edits against a single immutable partition.
// A proposed destination can cite its retained neighbours, never other
// simultaneously moved rows as proof. This prevents cascades on partial votes.
export function stabilizeReview(rows, proposals, eligible, kinds) {
  const byId = new Map(rows.map((r) => [r.id, r])),
    old = new Map()
  for (const r of rows) {
    if (!old.has(r.owner)) old.set(r.owner, [])
    old.get(r.owner).push(r)
  }
  const proposed = new Map(),
    weights = new Map()
  const proposalsByCase = proposals.flatMap((g) =>
    Array.isArray(g?.members) &&
    g.members.includes(g.anchor) &&
    kinds.has(g.kind) &&
    new Set(g.members).size === g.members.length &&
    g.members.every((id) => byId.has(id) && eligible.has(id))
      ? separateSustainedCase(g, byId, eligible)
      : [g],
  )
  for (const g of proposalsByCase) {
    if (
      !Array.isArray(g?.members) ||
      !kinds.has(g.kind) ||
      !g.members.includes(g.anchor) ||
      g.members.some((id) => !eligible.has(id) || !byId.has(id) || proposed.has(id)) ||
      new Set(g.members).size !== g.members.length
    )
      continue
    const votes = new Map()
    for (const id of g.members) {
      const r = byId.get(id)
      proposed.set(id, g)
      const score = (r.claims || 1) + Number(r.owner === id) * 0.5
      votes.set(r.owner, (votes.get(r.owner) || 0) + score)
    }
    weights.set(g, votes)
  }
  const matches = matchRegions(weights),
    homes = new Map(),
    placements = new Map()
  const deferred = [],
    pending = {},
    fit = affinity(rows)
  for (const [g, owner] of matches) homes.set(owner, g)
  for (const [g] of weights) {
    const members = g.members.map((id) => byId.get(id))
    const owner = matches.get(g)
    const residents = members.filter((r) => r.owner === owner)
    const independent = members.some((r) => r.ownTopic && r.kind !== 'aside')
    const multi = members.length > 1
    const fresh = members.some((r) => !r.confirmedGroup)
    // A shared term repeated across three or more different utterances
    // can be distinctive even though no single pair has a high weight.
    const cohesive =
      multi &&
      (independent ||
        members.some((r) => fit(r, members) >= 1) ||
        (new Set(members.map((r) => r.at)).size >= 3 &&
          members.every(
            (r) =>
              fit(r, members) >
              fit(
                r,
                old.get(r.owner).filter((p) => proposed.get(p.id) !== g),
              ),
          )))
    const compares = members.some(
      (r) =>
        r.comparison?.length === 2 &&
        r.comparison.every((id) => g.members.includes(id)) &&
        (r.label === g.label || r.sample.includes(g.label)),
    )
    for (const r of members) {
      if (r.owner === owner || r.fixed) continue
      const prior = old.get(r.owner)
      const rooted = prior.some((p) => p.confirmedGroup)
      const destination = owner || g.anchor
      const repeated = r.pendingTarget === destination
      const localFit = fit(r, prior)
      const gain = fit(r, residents) - localFit
      const fragmenting = prior.length > 1 && prior.every((p) => proposed.get(p.id)?.members.length === 1)
      let accept = false
      if (!owner) {
        // A group with its own corroborating evidence can emerge immediately.
        // Do not shatter an opening sequence into separate slide captions.
        if (multi) {
          const sameOrigin = members.every((p) => p.owner === r.owner)
          accept = sameOrigin ? cohesive || fresh || repeated : fit(r, members) > 0 || repeated
        } else if (!fragmenting || (r.ownTopic && r.id !== r.owner)) {
          accept =
            !rooted ||
            r.ownTopic ||
            (g.kind === 'aside' && r.kind !== 'aside') ||
            (r.pendingSplit && repeated && localFit < 1 && !(r.routeOwner === r.owner && localFit > 0))
        }
        if (!accept && !fragmenting && !multi) deferred.push(r.id)
      } else if (
        !homes.has(r.owner) &&
        prior.some((p) => p.ownTopic && proposed.get(p.id) === g) &&
        residents.some((p) => p.ownTopic) &&
        !compares
      ) {
        // When two explicitly opened topics are grouped under one caption,
        // merging them would erase one subject. Repetition alone is not
        // corroboration. Demand overlap with the other topic's opening.
        const lead = prior.find((p) => p.ownTopic && proposed.get(p.id) === g)
        const similar = residents.filter(
          (p) => p.ownTopic && (p.label.includes(lead.label) || lead.label.includes(p.label)),
        )
        accept = repeated && fit(lead, similar) >= 1.5
      } else if (compares && !rooted && !residents.some((p) => p.confirmedGroup)) {
        accept = true
      } else {
        const adjacent = residents.some((p) => Math.abs(p.at - r.at) === 1)
        const newCase = r.ownTopic && r.kind === 'case'
        const local = prior.length === 1 || !r.confirmedGroup
        const surrounded =
          adjacent && residents.some((p) => p.at < r.at) && residents.some((p) => p.at > r.at)
        accept =
          gain >= 1.5 ||
          (repeated && gain > 0) ||
          (!newCase && surrounded && fresh && gain >= 0) ||
          (!newCase && local && (gain > 0 || (adjacent && gain === 0))) ||
          (!newCase && repeated && adjacent && gain === 0)
        // A case explicitly opened in the live route must have a chance to
        // gather its own follow-up evidence before being absorbed.
        if (newCase && !repeated) accept = false
      }
      if (accept) placements.set(r.id, owner || g)
      else pending[r.id] = destination
    }
  }
  const bins = new Map()
  for (const r of rows) {
    const key = placements.get(r.id) || r.owner
    if (!bins.has(key)) bins.set(key, [])
    bins.get(key).push(r)
  }
  const groups = []
  for (const [key, list] of bins) {
    const g = typeof key === 'string' ? homes.get(key) : key
    const primary = list.find((r) => r.id === key) || list.find((r) => r.id === g?.anchor) || list[0]
    const keep =
      primary.confirmedGroup &&
      primary.areaTitle &&
      list.some((r) => r.label.includes(primary.areaTitle) || r.sample.includes(primary.areaTitle))
    const candidate = g && !list.some((r) => r.fixed) && list.some((r) => g.members.includes(r.id))
    groups.push({
      anchor: primary.id,
      kind: candidate ? g.kind : primary.kind,
      label:
        keep && typeof key === 'string'
          ? primary.areaTitle
          : candidate
            ? g.label
            : primary.areaTitle || primary.label,
      members: list.map((r) => r.id),
    })
  }
  return {
    groups,
    ...(deferred.length ? { deferred } : {}),
    ...(Object.keys(pending).length ? { pending } : {}),
  }
}

// A review can mistakenly absorb a whole new example into an opening
// question. Recover only distinct repeated labels in public case titles.
// A phrase present in the earlier subject, a single utterance, a pinned
// position or an explicit comparison cannot justify a new area.
function separateSustainedCase(group, byId, eligible) {
  if (group.members.length < 4 || group.kind === 'aside') return [group]
  const rows = group.members.map((id) => byId.get(id)).sort((a, b) => a.at - b.at)
  if (rows.some((r) => r.fixed || !eligible.has(r.id) || r.comparison?.length)) return [group]
  const viable = (members) =>
    new Set(members.map((r) => r.at)).size >= 2 && members.reduce((n, r) => n + (r.claims || 1), 0) >= 3
  const hints = new Map()
  for (const r of rows) {
    if (r.routeKind !== 'case') continue
    const term = r.label.match(/^[\p{Script=Han}]{3,}|^[A-Za-z][A-Za-z0-9-]{2,}/u)?.[0]
    if (
      !term ||
      /^(?:第|一个|另一个|我们|是否|有关|通过|关于|本次|此次|目前|这个|那个|项目的|案例的|如何|为什么|主要的|相关的)/u.test(
        term,
      )
    )
      continue
    for (let i = 3; i <= Math.min(12, term.length); i++) {
      const word = term.slice(0, i)
      if (!r.sample.includes(word)) continue
      if (!hints.has(word)) hints.set(word, [])
      hints.get(word).push(r)
    }
  }
  const plans = []
  for (const [name, seed] of hints) {
    if (!viable(seed)) continue
    const first = rows.indexOf(seed[0])
    const opening = rows.slice(0, first)
    if (!viable(opening) || opening.some((r) => r.label.includes(name) || r.sample.includes(name))) continue
    if (
      !opening.some(
        (r) => r.routeKind === 'question' || r.routeKind === 'subject' || r.routeKind === 'method',
      )
    )
      continue
    const included = new Set(seed.map((r) => r.id))
    for (const r of rows.slice(first)) {
      if (r.routeKind === 'case' && (r.label.includes(name) || included.has(r.routeOwner))) included.add(r.id)
    }
    if (!seed.some((r) => included.has(r.routeOwner)) && seed.length < 3) continue
    const peers = rows.filter((r) => included.has(r.id)),
      rest = rows.filter((r) => !included.has(r.id))
    if (!viable(rest) || !viable(peers)) continue
    plans.push({ name, peers, rest })
  }
  plans.sort((a, b) => b.peers.length - a.peers.length || b.name.length - a.name.length)
  if (!plans.length) return [group]
  const { peers, rest } = plans[0]
  const title = rest.some((r) => r.label.includes(group.label) || r.sample.includes(group.label))
    ? group.label
    : rest[0].label
  return [
    {
      ...group,
      anchor: rest.some((r) => r.id === group.anchor) ? group.anchor : rest[0].id,
      label: title,
      members: rest.map((r) => r.id),
    },
    { anchor: peers[0].id, label: peers[0].label, kind: 'case', members: peers.map((r) => r.id) },
  ]
}
