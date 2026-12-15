import { createJournal } from './events.js'

const ms = (seconds) => (Number.isFinite(seconds) ? Math.round(seconds * 1000) : undefined)
const key = (n) => 'r' + n
export const shadowEnabled = (search) => new URLSearchParams(search).get('engine') === 'shadow'

// The recorder and Studio both call this adapter. It owns neither a provider
// nor a publisher. Only whitelisted metadata can leave it via report().
export function createShadow(sessionId, now = () => performance.now()) {
  const journal = createJournal(sessionId)
  const started = now(),
    time = () => Math.round(now() - started)
  const trace = [],
    identities = new WeakMap(),
    seenVersions = new WeakMap(),
    frames = new Map()
  let serial = 0,
    order = [],
    frame = 0,
    waiting = []
  function log(kind, ids, at = time(), fields = {}) {
    trace.push({
      seq: trace.length + 1,
      kind,
      atMs: at,
      refs: ids.map((id) => ({ id, revision: journal.version(id) })),
      ...fields,
    })
  }
  function receive(id, row, topics, at, after, revision = journal.version(id) + 1) {
    const kind = !row ? 'withdraw' : journal.read(id) ? 'replace' : 'final'
    const event = {
      sessionId,
      sourceId: id,
      revision,
      kind,
      eventId: id + '.' + revision,
      after,
      text: row?.text,
      private: row?.private,
      withdrawn: row?.withdrawn,
      draft: row?.draft,
      partial: row?.partial,
      final: row?.final,
      speaker: row?.speaker,
      speakerReview: row?.speakerReview,
      beginMs: ms(row?.begin),
      endMs: ms(row?.end),
      topics,
    }
    const result = journal.accept(event)
    if (result !== 'accepted') return result
    const decision = journal.read(id)?.decision
    log(kind, [id], at, {
      beginMs: ms(row?.begin),
      endMs: ms(row?.end),
      action: decision?.action,
      reason: decision?.reason,
    })
    return result
  }
  function record(row, topics = [], at = ms(row.at)) {
    if (!Number.isSafeInteger(row.id) || row.id < 1) return 'invalid'
    const id = key(row.id)
    if (row.event === 'draft' || row.partial || row.final === false) {
      log('draft', [id], at, { beginMs: ms(row.begin), endMs: ms(row.end) })
      return
    }
    if (journal.version(id)) return journal.read(id)?.text === row.text ? 'duplicate' : 'conflict'
    return receive(id, row, topics, at)
  }
  function sync(records, topics = [], { split = -1, at, begin, end, restoring = false, snapshot } = {}) {
    // Keep append identity lookup constant-time. Record object identity also tracks
    // unchanged rows through a split and their original slots on undo.
    const count = records.length
    if (restoring && snapshot?.sources?.length === count && !serial && !order.length) {
      serial = snapshot.serial
      for (const [i, row] of records.entries()) {
        const [id, rev, context] = snapshot.sources[i]
        order.push(id)
        identities.set(row, id)
        receive(
          id,
          row,
          topics.filter((t) => context.includes(t.id)),
          at,
          order[i - 1],
          rev,
        )
        seenVersions.set(row, rev)
      }
      return
    }
    const append =
      split < 0 &&
      count === order.length + 1 &&
      (!order.length || identities.get(records[count - 2]) === order.at(-1))
    if (append) {
      const row = records.at(-1)
      const id = key(++serial)
      order.push(id)
      identities.set(row, id)
      receive(id, { ...row, begin: begin ?? row.begin, end: end ?? row.end }, topics, at)
      seenVersions.set(row, journal.version(id))
      return
    }
    const next = records.map(
      (r, i) =>
        identities.get(r) ||
        (split === i - 1 && split !== -1 ? null : order[split >= 0 && i > split ? i - 1 : i]) ||
        key(++serial),
    )
    const retained = new Set(next)
    for (const id of order) if (!retained.has(id)) receive(id, null, [], at)
    for (const [i, row] of records.entries()) {
      const id = next[i],
        old = journal.read(id)
      if (old && identities.get(row) === id && seenVersions.get(row) === old.revision) continue
      identities.set(row, id)
      receive(id, row, old?.topics || topics, at, next[i - 1])
      seenVersions.set(row, journal.version(id))
    }
    order = next
  }
  const idsFor = (indices) => indices.map((i) => order[i]).filter(Boolean)
  const ticket = (ids) => journal.ticket(ids)
  function mark(kind, batch, at, owners) {
    if (!journal.valid(batch)) return false
    const ids = batch.refs.map((r) => r.id)
    log(kind, ids, at, owners ? { advice: ids.map((id, i) => journal.compare(id, owners[i]).action) } : {})
    if (kind === 'commit') waiting.push(batch)
    return true
  }
  function publish(probe, clause) {
    const valid = waiting.filter(journal.valid)
    waiting = []
    if (!valid.length && !Number.isSafeInteger(clause)) return
    const id = probe ?? ++frame
    frames.set(id, { valid, clause })
    if (Number.isSafeInteger(clause)) log('clause-published', [], time(), { key: clause })
    if (frames.size > 32) frames.delete(frames.keys().next().value)
    for (const batch of valid) mark('published', batch)
    return id
  }
  function painted(id) {
    const frame = frames.get(id)
    if (!frame) return
    if (Number.isSafeInteger(frame.clause)) log('clause-projected', [], time(), { key: frame.clause })
    for (const b of frame.valid) mark('paintAck', b)
    frames.delete(id)
  }
  // Numeric source handles and UTF-16 ranges only. No transcript, topic,
  // speaker, provider response, title, session token or artwork in the file.
  function report() {
    const decisions = journal.rows.map(({ sourceId, revision, decision, explanation }) => ({
      sourceId,
      revision,
      action: decision.action,
      reason: decision.reason,
      ref: decision.ref,
      origin: decision.origin,
      explainedBy: explanation?.ref,
      evidence: decision.target?.evidence,
      examples: decision.examples,
    }))
    return { schema: 2, mode: 'shadow', decisions, trace: trace.slice() }
  }
  return {
    get rows() {
      return journal.rows
    },
    get serial() {
      return serial
    },
    valid: journal.valid,
    record,
    sync,
    idsFor,
    ticket,
    mark,
    publish,
    painted,
    mapTiming(kind, version, ms) {
      if (['mobile-publish', 'mobile-paint'].includes(kind) && Number.isSafeInteger(version))
        log(kind, [], time(), { version, elapsedMs: Number.isFinite(ms) ? Math.round(ms) : undefined })
    },
    // Keep the numerical recording clock separate from the local monotonic clock.
    phrase({ key, action, throughMs, ms, start, end, scope }) {
      if (Number.isSafeInteger(key) && ['prepare', 'verified', 'cancel', 'display'].includes(action))
        log('clause-' + action, [], time(), {
          key,
          throughMs,
          elapsedMs: ms,
          start,
          end,
          ...(['reported', 'qualified', 'restricted', 'sensitive', 'closed', 'open'].includes(scope)
            ? { scope }
            : {}),
        })
    },
    report,
    batch: (indices) => ticket(idsFor(indices)),
    draft: (at, begin, end) => log('draft', [key(serial + 1)], at, { beginMs: ms(begin), endMs: ms(end) }),
    current: (id) => journal.read(id),
    compare: journal.compare,
  }
}
