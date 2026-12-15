import { validRef, evidenceIndex } from './evidence.js'
import { validateProposals, proposalRef } from './proposals.js'
import { packArrangement, readArrangement } from './arrangementStorage.js'
import { validBonds } from './connections.js'

// A corruption/staleness check for local IndexedDB. This is not authentication.
// A copy or a rename preserves the links. An edit, reordering or permission change does not.
function checksum(data, payload) {
  const body = JSON.stringify([
    data.records.map((r) => [
      r.text,
      r.speaker,
      r.at,
      r.to,
      r.partial,
      r.final,
      r.speakerReview,
      ...(r.private || r.withdrawn || r.draft ? [!!r.private, !!r.withdrawn, !!r.draft] : []),
    ]),
    data.outline.map((b) => [b.topicId, b.label, b.points, b.from, data.sources?.[b.label]]),
    !!data.desk?.hideNames,
    payload,
  ])
  let a = 0x811c9dc5,
    b = 0x1b873593
  for (let i = 0; i < body.length; i++) {
    const code = body.charCodeAt(i)
    a = Math.imul(a ^ code, 16777619)
    b = Math.imul(b ^ code, 0x5bd1e995)
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}
const handle = (v) => typeof v === 'string' && /^[a-zA-Z0-9_:@.%/|>~-]{1,180}$/.test(v)
const refOnly = ({ sourceId, revision, start, end }) => ({ sourceId, revision, start, end })
function actionOnly(a, index) {
  if (['pin', 'unpin'].includes(a?.op) && handle(a.target)) return { op: a.op, target: a.target }
  if (a?.op === 'merge' && handle(a.from) && handle(a.to) && a.from !== a.to)
    return { op: a.op, from: a.from, to: a.to }
  if (
    !['confirm', 'reject'].includes(a?.op) ||
    !handle(a.id) ||
    !Array.isArray(a.refs) ||
    !a.refs.length ||
    a.refs.length > 512
  )
    return null
  const refs = a.refs.filter((ref) => validRef(ref, index)).map(refOnly)
  return refs.length ? { op: a.op, id: a.id, refs } : null
}
function packProposals(proposals, rows, ids) {
  const index = evidenceIndex(rows)
  const saved = []
  for (const p of proposals.slice(-300)) {
    if (!validateProposals([p], { rows, ids }).accepted.length) continue
    const { start, end } = proposalRef(p, index.get(p.ref))
    saved.push([
      p.op,
      p.ref,
      p.rev,
      start,
      end,
      p.target || null,
      p.from || null,
      p.to || null,
      p.requires || [],
    ])
  }
  return saved
}
export function unpackProposals(snapshot, rows) {
  const index = evidenceIndex(rows)
  return (snapshot?.candidates || []).flatMap(([op, ref, rev, start, end, target, from, to, requires]) => {
    const text = index.get(ref)?.text
    if (!text) return []
    return [
      {
        op,
        ref,
        rev,
        start,
        end,
        quote: text.slice(start, end),
        ...(op === 'formula' ? {} : target ? { target } : { from, to }),
        requires,
      },
    ]
  })
}
export function snapshotFor(data, adapter, actions = [], proposals = [], projection) {
  const ids = data.outline.map((b) => b.topicId)
  const rows = adapter.rows
  const index = evidenceIndex(rows)
  const payload = {
    schema: 2,
    serial: adapter.serial,
    sources: rows.map((r) => [
      r.sourceId,
      r.revision,
      r.topics.map((t) => t.id).filter((id) => ids.includes(id)),
    ]),
    actions: actions.map((a) => actionOnly(a, index)).filter(Boolean),
    candidates: packProposals(proposals, rows, ids),
  }
  const arrangement = packArrangement(data, projection)
  if (arrangement && readArrangement(data, payload.sources, arrangement)) payload.arrangement = arrangement
  if (projection?.bonds?.length && validBonds(projection.bonds)) payload.bonds = projection.bonds
  return { ...payload, checksum: checksum(data, payload) }
}
export function readSnapshot(data, snapshot) {
  try {
    if (
      snapshot?.schema !== 2 ||
      !Array.isArray(snapshot.sources) ||
      snapshot.sources.length !== data.records.length ||
      !Number.isSafeInteger(snapshot.serial) ||
      snapshot.serial < 0 ||
      snapshot.serial > 1e9 ||
      !Array.isArray(snapshot.candidates) ||
      snapshot.candidates.length > 300 ||
      !Array.isArray(snapshot.actions) ||
      snapshot.actions.length > 10000
    )
      return null
    const ids = data.outline.map((b) => b.topicId)
    const seen = new Set()
    const rows = snapshot.sources.map(([sourceId, revision, context], i) => {
      if (
        typeof sourceId !== 'string' ||
        !/^r[1-9]\d{0,9}$/.test(sourceId) ||
        seen.has(sourceId) ||
        Number(sourceId.slice(1)) > snapshot.serial ||
        !Number.isSafeInteger(revision) ||
        revision < 1 ||
        revision > 1e9 ||
        !Array.isArray(context) ||
        context.length > ids.length ||
        !context.every((id) => ids.includes(id))
      )
        throw Error('invalid source')
      seen.add(sourceId)
      return { ...data.records[i], sourceId, revision, topics: context.map((id) => ({ id })) }
    })
    const clean = snapshotFor(
      data,
      { rows, serial: snapshot.serial },
      snapshot.actions,
      unpackProposals(snapshot, rows),
    )
    if (snapshot.arrangement !== undefined) {
      if (!readArrangement(data, clean.sources, snapshot.arrangement)) return null
      const { checksum: prior, ...payload } = clean
      clean.arrangement = snapshot.arrangement
      clean.checksum = checksum(data, { ...payload, arrangement: clean.arrangement })
    }
    if (snapshot.bonds !== undefined) {
      if (!validBonds(snapshot.bonds)) return null
      const { checksum: prior, ...payload } = clean
      clean.bonds = snapshot.bonds
      clean.checksum = checksum(data, { ...payload, bonds: clean.bonds })
    }
    if (
      clean.checksum !== snapshot.checksum ||
      clean.actions.length !== snapshot.actions.length ||
      clean.candidates.length !== snapshot.candidates.length
    )
      return null
    return clean
  } catch {
    return null
  }
}
