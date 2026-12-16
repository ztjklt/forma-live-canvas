// Each projection window gets a fresh random challenge. No bearer credentials
// or meeting identifiers go over the wire. After a lease expires accept only
// a fresh snapshot issued in response to the next challenge.
export const leaseMs = 6500
export function publisher() {
  let seq = 0,
    version = 0,
    challenge
  return {
    connect(id) {
      if (typeof id === 'string' && id.length >= 8 && id.length <= 100) challenge = id
    },
    issue(message) {
      if (!challenge) return null
      if (message.type === 'show') version++
      return { ...message, challenge, seq: ++seq, version }
    },
  }
}
export function subscriber(challenge, now = () => performance.now()) {
  let seq = 0,
    version = 0,
    last = now(),
    allowed = false
  return {
    get challenge() {
      return challenge
    },
    expired() {
      return now() - last > leaseMs
    },
    renew(token) {
      challenge = token
      allowed = false
      last = now()
      seq = version = 0
    },
    accept(m) {
      if (
        !m ||
        m.challenge !== challenge ||
        !Number.isSafeInteger(m.seq) ||
        m.seq <= seq ||
        !Number.isSafeInteger(m.version) ||
        m.version < 1 ||
        this.expired()
      )
        return false
      if (m.type === 'show') {
        if (m.version <= version || !m.data) return false
        version = m.version
        allowed = !!m.data.infinite && !m.data.blackout
      } else if (
        m.version !== version ||
        !(m.type === 'pulse' || (allowed && (m.type === 'canvas-view' || m.type === 'caption')))
      )
        return false
      seq = m.seq
      last = now()
      return true
    },
  }
}

// A stored frame is invalidated by a withdrawal, change of the original
// source, privacy tightening, or the loss of a previously allowed source.
// Unrelated appends and ordinary semantic re-grouping preserve a presenter hold.
export function publicationRights(live, projection, rows, hidden) {
  if (!live || !projection) return null
  const sources = new Map()
  for (const [i, row] of (rows || []).entries())
    if (row.text && !projection.blocked?.has(i)) sources.set(row.sourceId, row.revision)
  // A verbal correction can be a new final. The old recording remains
  // legitimate evidence but a held *result* may no longer be current.
  const equations = new Map()
  for (const n of projection.knowledge?.nodes || []) {
    if (n.formula) equations.set(n.id, { text: n.label, values: n.formula.values })
    if (n.variable?.bound) equations.set(n.id, { text: n.label })
  }
  return {
    id: live.id,
    equations,
    hidden,
    failed: !!projection.failed,
    sources,
    withdrawn: projection.withdrawn?.size || 0,
  }
}
export function revoked(before, after) {
  if (after?.failed) return true
  if (!before || !after) return false
  if (before.id !== after.id || (!before.hidden && after.hidden)) return true
  for (const [id, rev] of before.sources) if (after.sources.get(id) !== rev) return true
  for (const [id, old] of before.equations || []) {
    const next = after.equations?.get(id)
    if (
      next?.text !== old.text ||
      Object.entries(old.values || {}).some(([name, v]) => next.values?.[name] !== v)
    )
      return true
  }
  return false
}
