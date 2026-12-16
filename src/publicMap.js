import { stageMode } from './stageScenes.js'

// Labels in local excerpts used to carry a shortened speaker followed by a
// middle dot and a serial. A legacy replay may only have the rendered label.
export function excerptNumber(label) {
  return Number(label?.match(/^.{1,4}·([1-9]\d?)$/u)?.[1]) || undefined
}
export function publicMap(live, hidden) {
  if (!live) return null
  const { title, subtitle, cover, page } = live
  const result = {
    title,
    subtitle,
    cover,
    page,
    sceneMode: stageMode(live.sceneMode),
    showReactions: live.showReactions !== false && !live.needsReview,
    outline: [],
    photos: {},
    citations: {},
    reactions: {},
    emphasis: {},
  }
  for (const [i, b] of live.outline.entries()) {
    const key = b.label
    const byline = hidden && (b.from || excerptNumber(key))
    const label = byline ? '片段 ' + (i + 1) : key
    result.outline.push({
      label,
      points: b.points,
      ...(/^t\d{1,9}$/.test(b.topicId) ? { topicId: b.topicId } : {}),
    })
    for (const field of ['photos', 'citations', 'reactions', 'emphasis']) {
      if (!Object.hasOwn(live[field] || {}, key)) continue
      let value = live[field][key]
      if (hidden && field === 'citations') value = { point: value.point, name: '发言', time: value.time }
      if (byline && field === 'emphasis' && (value.term === key || b.from?.includes(value.term)))
        value = { ...value, term: label }
      Object.defineProperty(result[field], label, { value, enumerable: true, configurable: true })
    }
  }
  const visible = (i) => result.outline[i]?.label === live.outline[i]?.label
  if (live.structure?.decisions?.length) result.decisions = live.structure.decisions.filter(visible)
  if (live.overview && live.structure) {
    result.overview = true
    // No source indices, speaker-side controls or report text on the wire.
    const { groups, focus, revisit, spotlight } = live.structure
    result.structure = {
      groups: groups
        .filter((g) => (g.head < 0 || visible(g.head)) && g.children.every(visible))
        .map(({ head, children, label, count }) => ({ head, children: [...children], label, count })),
      ...(focus ? { focus: { label: focus.label, count: focus.count } } : {}),
      ...(spotlight &&
      (spotlight.index < 0 || visible(spotlight.index)) &&
      spotlight.children.every(visible) &&
      (!hidden || !live.records?.some((r) => r.speaker && spotlight.label.includes(r.speaker)))
        ? {
            spotlight: {
              label: spotlight.label,
              index: spotlight.index,
              children: [...spotlight.children],
              explicit: spotlight.explicit,
              count: spotlight.count,
              relation: spotlight.relation,
            },
          }
        : {}),
      ...(revisit && visible(revisit.topic)
        ? { revisit: { topic: revisit.topic, point: revisit.point } }
        : {}),
    }
  }
  return result
}
