import { screenSources } from './engine/project.js'
import { fastMetric } from './engine/metrics.js'

// Keep provenance on the presenter. Never copy row ids into a public frame.
export function currentSources(frame, live, projection, rows, origins) {
  const scene = frame?.quote?.scene
  const sourceRows = origins?.get(scene)
  if (sourceRows) {
    const ids = sourceRows.map((row) => live.records.indexOf(row))
    return ids.includes(-1) ? [] : ids
  }
  const graph = frame?.infinite?.graph
  if (scene?.text) return live.records.flatMap((r, i) => (r.text === scene.text ? [i] : []))
  if (scene) return live.sources?.[scene.label] || []
  const view = frame?.infinite?.view
  const focus = view?.focusId || view?.anchor?.primaryId || (!view && (graph?.shortFocus || graph?.activeId))
  if (!focus || !projection?.publicIds || graph?.engineVersion !== 2) return []
  const refs = projection.knowledge.nodes.find((n) => projection.publicIds.get(n.id) === focus)?.refs || []
  return [
    ...new Set(
      refs
        .map((ref) => rows.findIndex((r) => r.sourceId === ref.sourceId && r.revision === ref.revision))
        .filter((i) => i >= 0),
    ),
  ]
}

// A candidate belongs to one exact snapshot, including the surrounding context.
// A later edit, split, undo or replacement invalidates even a textually equal reply.
export function repairTicket(session, index) {
  return { id: session.id, records: session.records, index, text: session.records[index].text }
}
export function freshRepair(ticket, session) {
  return (
    ticket.id === session.id &&
    ticket.records === session.records &&
    ticket.text === session.records[ticket.index]?.text
  )
}
export function repairPreview(ticket, session, projection) {
  if (!freshRepair(ticket, session) || projection?.failed) return null
  const { index, text } = ticket
  const { blocked } = screenSources(session, session.records)
  if (blocked.has(index) || projection?.blocked?.has(index) || Array.from(text).length > 100) return null
  const metric = fastMetric({ text })
  return { kind: 'quote', source: '校对原话', text, metric: metric?.mark?.kind === 'pair' ? metric : null }
}
