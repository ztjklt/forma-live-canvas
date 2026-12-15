import { projectKnowledge, screenSources } from '../../src/engine/project.js'
import { synthesisGraph } from '../../src/liveSynthesis.js'
import { privateTurn } from '../../server/topicEvents.js'
import { relationLabels } from '../../src/engine/proposals.js'

// Keep the recording writer's historic ids and short, checked image briefs.
// Use the same evidence, policy, metric, planner and camera as live display.
export function fieldFrame(state, journal, previous, now = 0) {
  const originals = journal.rows
  const records = originals.map((r) => (r.text && privateTurn(r.text) ? { ...r, private: true } : r))
  const {
    policy: { safe },
    masked: rows,
    metrics: measures,
    blocked,
  } = screenSources({ records, outline: [] }, originals)
  const known = new Map(rows.map((r) => [Number(r.sourceId.slice(1)), r]))
  // Validate the writer's links against the remaining evidence too. A link
  // may have lost its quote even if both endpoints still have other sources.
  const base = synthesisGraph(
    blocked.size
      ? {
          ...state,
          title: '现场记录',
          sources: Object.fromEntries(
            Object.entries(state.sources || {}).filter(([id]) => known.has(Number(id))),
          ),
        }
      : state,
  )
  const metrics = new Map()
  for (const [i, m] of measures)
    metrics.set(originals[i].sourceId, { ...m, origin: originals[m.origin].sourceId })
  const topics = [],
    media = new Map()
  let activeId = state.activeId
  for (const b of state.branches) {
    const points = []
    for (const p of b.points) {
      const ids = p.refs || [p.key]
      if (!ids.length || ids.some((i) => !known.has(i))) continue
      const refs = ids.map((i) => known.get(i).sourceId)
      if (refs.some((id) => metrics.has(id))) continue
      points.push({ id: p.id, text: p.text, refs })
      const source = known.get(p.key)
      media.set(p.id, {
        cue: source?.beginMs / 1000,
        image: p.image,
        generated: p.generated,
        detail: source?.text.length <= 45 && source.text.includes(p.text) ? source.text : undefined,
      })
    }
    if (points.length)
      topics.push({ id: b.id, label: b.label, points, refs: [...new Set(points.flatMap((p) => p.refs))] })
  }
  for (const [source, m] of metrics) {
    const id = 'number:' + m.origin
    topics.push({
      id: 'metric:' + m.origin,
      label: m.label,
      refs: [source],
      points: [{ id, text: m.text, refs: [source] }],
    })
    const r = rows.find((r) => r.sourceId === source)
    media.set(id, { mark: m.mark, deltaLabel: m.deltaLabel, cue: r.beginMs / 1000 })
    if (source === rows.at(-1)?.sourceId) activeId = id
  }
  const result = projectKnowledge({ rows, topics, media, base, activeId, now, safe }, previous)
  // Existing writer links have already passed exact-quote validation in
  // reviseRelations. Never reintroduce a hidden endpoint or an unconfirmed case.
  const present = new Set(
    result.knowledge.nodes.filter((n) => n.status === 'confirmed' && n.role !== 'example').map((n) => n.id),
  )
  const allowed = new Set(
    result.graph.branches.flatMap((b) => [
      b.id,
      ...b.groups.flatMap((g) => [g.id, ...g.items.map((p) => p.id)]),
    ]),
  )
  const links = [...result.graph.links]
  for (const e of base.links || []) {
    if (!present.has(e.from) || !present.has(e.to) || !Object.hasOwn(relationLabels, e.kind)) continue
    const from = result.publicIds.get(e.from),
      to = result.publicIds.get(e.to)
    if (!allowed.has(from) || !allowed.has(to) || links.some((l) => l.from === from && l.to === to)) continue
    links.push({ from, to, kind: e.kind, label: relationLabels[e.kind] })
  }
  const graph = { ...result.graph, links, revision: (previous?.graph?.revision || 0) + 1 }
  return { ...result, graph }
}
