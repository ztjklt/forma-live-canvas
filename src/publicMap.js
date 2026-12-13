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
    result.outline.push({ label, points: b.points })
    for (const field of ['photos', 'citations', 'reactions', 'emphasis']) {
      if (!Object.hasOwn(live[field] || {}, key)) continue
      let value = live[field][key]
      if (hidden && field === 'citations') value = { point: value.point, name: '发言', time: value.time }
      if (byline && field === 'emphasis' && (value.term === key || b.from?.includes(value.term)))
        value = { ...value, term: label }
      Object.defineProperty(result[field], label, { value, enumerable: true, configurable: true })
    }
  }
  return result
}
