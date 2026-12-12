import { lakeAsset, rootAsset, coverFor } from './model.js'

// Only assets included with the app or explicitly added by the presenter can go on stage automatically.
export const houseArt = [
  {
    src: lakeAsset,
    caption: '落日、群山与小舟',
    tags: ['夕阳', '落日', '群山', '山脉', '小舟', '轻舟', '小船', '湖面', '湖水', '湖泊'],
    minimum: 2,
  },
  {
    src: rootAsset,
    caption: '古典雕塑与数字艺术',
    tags: ['古典雕塑', '石膏像', '数字艺术', '大理石', '雕塑', '像素'],
    minimum: 2,
  },
]
export const tagsFor = (text) =>
  [
    ...new Set(
      text
        .toLowerCase()
        .split(/[，、,；;\s_]+/u)
        .filter((w) => w.length >= 2 && w.length <= 20),
    ),
  ].slice(0, 10)
const literal = (t) =>
  t
    .trim()
    .replace(/[,，]/g, '，')
    .replace(/[。.]$/, '')
    .replace(/\s+/gu, '')
const sourceBatch = (s, label) =>
  Array.isArray(s.sources?.[label]) ? s.sources[label].map((i) => s.records?.[i]).filter(Boolean) : []
function quoteOf(b, records) {
  for (const [point, value] of b.points.entries()) {
    if (value.length < 12 || /[?？…]/.test(value)) continue
    const matches = records.filter((r) => literal(r.text) === literal(value))
    if (matches.length === 1) {
      const r = matches[0]
      return { point, name: r.speaker || '发言', time: r.at }
    }
  }
}

export function matchPhotos(s) {
  const selected = { ...s.photos }
  if (s.autoArt === false) return selected
  const assets = [...(s.library || []), ...houseArt]
  const chosen = new Set([coverFor(s), ...Object.values(selected).map((p) => p?.src)])
  const matches = []
  for (const b of s.outline) {
    // An explicit removal stays removed as the map grows.
    if (Object.hasOwn(selected, b.label)) continue
    const text = [b.label, ...b.points, ...sourceBatch(s, b.label).map((r) => r.text)]
      .join('\n')
      .toLowerCase()
    for (const a of assets) {
      const found = a.tags.filter(
        (t) =>
          text.includes(t) &&
          !['不要', '不放', '不展示', '不使用', '去掉'].some((prefix) => text.includes(prefix + t)),
      )
      if (found.length < (a.minimum || 1)) continue
      const score =
        found.reduce((sum, t) => sum + t.length + (b.label.includes(t) ? 5 : 0), 0) + (a.minimum ? 0 : 30)
      matches.push({ score, asset: a, label: b.label })
    }
  }
  for (const { label, asset } of matches.sort((a, b) => b.score - a.score)) {
    if (selected[label] || chosen.has(asset.src)) continue
    selected[label] = { src: asset.src, caption: asset.caption, automatic: true }
    chosen.add(asset.src)
  }
  return selected
}

// Keep transcript matching on the speaker's device. Only metadata for already visible words travels.
export function stageView(s) {
  if (!s) return null
  const citations = {}
  for (const b of s.outline) {
    const found = quoteOf(b, sourceBatch(s, b.label))
    if (found) citations[b.label] = found
  }
  return { ...s, photos: matchPhotos(s), citations }
}
