import { hiddenSpeech } from '../speechRelations.js'
import { interpret } from './discourse.js'

// One ordered, private journal per meeting. Only the changed suffix needs to
// be interpreted again. Source identities do not depend on array positions.
export function createJournal(sessionId) {
  const rows = [],
    active = new Map(),
    versions = new Map(),
    seen = new Map()
  let seq = 0
  function recompute(start, invalidating) {
    const tail = rows.splice(start)
    for (const row of tail) {
      const { decision, episode } = interpret(row, rows, rows.at(-1)?.episode)
      row.decision = decision
      row.episode = episode
      row.epoch = seq
      row.explanation = null
      rows.push(row)
    }
    // A correction can invalidate a later explanation of an *earlier* story.
    if (invalidating)
      for (const row of rows) {
        if (row.explanation && row.explanation.epoch !== active.get(row.explanation.ref.sourceId)?.epoch)
          row.explanation = null
      }
    for (const { decision, epoch } of tail) {
      if (decision.action !== 'explain') continue
      for (const ref of decision.examples) active.get(ref.sourceId).explanation = { ...decision, epoch }
    }
  }
  function accept(event) {
    const { sourceId: id, revision, kind, eventId } = event
    if (
      event.sessionId !== sessionId ||
      !id ||
      !eventId ||
      !['final', 'replace', 'withdraw'].includes(kind) ||
      !Number.isSafeInteger(revision) ||
      revision < 1
    )
      return 'invalid'
    const old = active.get(id)
    const prior = seen.get(eventId)
    const excluded =
      kind === 'withdraw' ||
      event.private ||
      event.withdrawn ||
      event.draft ||
      event.partial ||
      event.final === false ||
      event.speakerReview ||
      hiddenSpeech(event.text)
    const text = excluded ? '' : event.text
    if (prior) {
      if (prior.id !== id || prior.revision !== revision || prior.kind !== kind) return 'conflict'
      if (
        old?.revision === revision &&
        (old.text !== text || old.speaker !== (excluded ? '' : event.speaker || ''))
      )
        return 'conflict'
      return 'duplicate'
    }
    if (revision <= (versions.get(id) || 0)) return 'stale'
    if (!old && kind === 'replace') return 'missing'
    if (old && kind === 'final') return 'conflict'
    const after = event.after
    if (after != null && !active.has(after)) return 'missing'
    const pos = old ? rows.indexOf(old) : after != null ? rows.indexOf(active.get(after)) + 1 : rows.length
    seen.set(eventId, { id, revision, kind })
    versions.set(id, revision)
    seq++
    if (kind === 'withdraw') {
      if (old) rows.splice(pos, 1)
      active.delete(id)
    } else {
      const row = {
        sourceId: id,
        revision,
        seq,
        text,
        speaker: excluded ? '' : event.speaker || '',
        ...(Number.isFinite(event.beginMs) ? { beginMs: event.beginMs } : {}),
        ...(Number.isFinite(event.endMs) ? { endMs: event.endMs } : {}),
        topics: excluded
          ? []
          : (event.topics || [])
              .filter((t) => t.id && t.label && !hiddenSpeech(t.label))
              .map(({ id, label }) => ({ id, label })),
      }
      rows.splice(pos, old ? 1 : 0, row)
      active.set(id, row)
    }
    recompute(pos, !!old || pos < rows.length - 1)
    return 'accepted'
  }
  function ticket(ids) {
    return { sessionId, refs: ids.map((id) => ({ id, epoch: active.get(id)?.epoch })) }
  }
  function valid(t) {
    return (
      t?.sessionId === sessionId &&
      Array.isArray(t.refs) &&
      t.refs.length > 0 &&
      t.refs.every(({ id, epoch }) => epoch && active.get(id)?.epoch === epoch)
    )
  }
  // Computed at inspection time. A model's suggested parent can never replace
  // the decision or introduce a new source in this journal.
  function compare(id, proposedLabel) {
    const row = active.get(id)
    if (!row?.text) return { action: 'skip' }
    const { decision, explanation } = row
    if (explanation || decision.action === 'explain') {
      const result = explanation || decision
      const agrees = !!proposedLabel?.includes(result.term)
      return {
        action: agrees ? 'agree' : 'explain',
        target: result.target,
        term: result.term,
        ref: result.ref,
        origin: result.origin,
      }
    }
    return decision
  }
  return {
    accept,
    ticket,
    valid,
    compare,
    rows,
    read: (id) => active.get(id),
    version: (id) => versions.get(id) || 0,
  }
}
