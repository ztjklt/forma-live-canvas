// Presenter review only. Reuse each public point as-is and vary only the
// disputed membership. Never give a private source text to InfiniteStage.
import { placeCores } from '../../src/fieldLayout.js'
import { items, owner } from './replay-events.mjs'

export function proposal(graph, points, priorSlots) {
  const move = new Map(points.filter((p) => p.action !== 'agree').map((p) => [p.point, p]))
  if (!move.size) return graph
  const additions = new Map()
  const branches = graph.branches
    .map((b) => ({
      ...b,
      groups: b.groups.map((g) => ({
        ...g,
        items: g.items.filter((n) => {
          const hint = move.get(n.id)
          if (!hint) return true
          const label = hint.proposed || '案例待核'
          const id = 'review-' + hint.topic
          if (!additions.has(id)) additions.set(id, { id, label, groups: [{ items: [] }] })
          additions.get(id).groups[0].items.push(n)
          return false
        }),
      })),
    }))
    .filter((b) => items(b).length)
  branches.push(...additions.values())
  const valid = new Set(branches.flatMap((b) => [b.id, ...items(b).map((p) => p.id)]))
  const links = graph.links.filter((e) => valid.has(e.from) && valid.has(e.to))
  const next = { ...graph, branches, links }
  return { ...next, slots: placeCores(next, { ...priorSlots, ...graph.slots }) }
}

export function reviewFrames(ticks) {
  let slots, agreedAt
  return ticks.map(({ at, graph, active, points }) => {
    const next = proposal(graph, points, slots)
    slots = next.slots
    const sample = points[0]
    if (sample?.action === 'agree') agreedAt ??= at
    const tracking = sample && (sample.action !== 'agree' || at - agreedAt < 4000)
    const label = owner(graph, graph.activeId)?.label || '等待提炼'
    const mode = tracking ? sample.action : (!sample && active?.action) || 'pass'
    const target = active?.target?.label
    const legacy = tracking ? sample.legacy : label
    const proposed = tracking ? sample.proposed || '案例待核' : target && mode !== 'pass' ? target : label
    let reason = '沿用已有整理'
    if (mode === 'resume') reason = '讲者明确回访，结束上一段的语境'
    if (mode === 'introduce') reason = '介绍参与者，保留此前的讨论背景'
    if (mode === 'hold') reason = sample ? '保留案例，等讲者解释其含义' : '听到新案例，等待整理结果'
    if (mode === 'explain') reason = '前后都提到“' + proposed + '”，案例有了归属'
    if (mode === 'agree') reason = '历史画布已修正，保留原有要点'
    const focus = tracking ? points.at(-1).point : (!sample && active?.revisit) || graph.activeId
    const group = tracking ? points.map((p) => p.point) : []
    // Hand the browser an explicit whitelist. The input event log stays local.
    return {
      at: at / 1000,
      mode,
      legacy,
      proposed,
      reason,
      focus,
      group,
      graph,
      ...(graph !== next ? { next } : {}),
    }
  })
}
