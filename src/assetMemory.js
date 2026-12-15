// Session-only usage. Hash a bounded sample to keep lookup cheap even for a 6 MB GIF.
// This ID affects ranking only. We always compare the image itself for deduplication.
export function materialId(src) {
  let hash = 2166136261
  const stride = Math.max(1, Math.floor(src.length / 240))
  for (let i = 0; i < src.length; i += stride) hash = Math.imul(hash ^ src.charCodeAt(i), 16777619)
  return src.length.toString(36) + '-' + (hash >>> 0).toString(36)
}

export function usageFor(stage, src) {
  if (!stage?.artHistory?.length || typeof src !== 'string') return []
  const id = materialId(src)
  return Array.isArray(stage?.artHistory) ? stage.artHistory.filter((p) => p?.id === id) : []
}

// One record per asset and actual location, not per render or per repeated utterance.
export function retainUsage(stage, field) {
  const prior = Array.isArray(stage?.artHistory) ? stage.artHistory : []
  const added = []
  const note = (src, topic) => {
    if (!src || typeof src !== 'string') return
    const id = materialId(src)
    if (prior.some((p) => p?.id === id && p.topic === topic)) return
    added.push({ id, topic, turn: stage.records?.length || 0 })
  }
  if (field) {
    for (const { label, text } of field.visible) {
      const i = stage.outline.findIndex((row) => row.label === label && row.points.includes(text))
      if (i < 0) continue
      const row = stage.outline[i],
        photo = stage.photos?.[label]
      if (photo && (!photo.anchor || photo.anchor === text))
        note(photo.src, /^t\d{1,9}$/.test(row.topicId) ? row.topicId : 'slot' + i)
    }
  } else if (field === undefined) note(stage.cover, 'cover')
  if (field === undefined && !stage.overview) {
    const start = (stage.page || 0) * 4
    for (let i = start; i < Math.min(stage.outline.length, start + 4); i++) {
      const row = stage.outline[i]
      note(stage.photos?.[row.label]?.src, /^t\d{1,9}$/.test(row.topicId) ? row.topicId : 'slot' + i)
    }
  }
  // A large imported meeting may outlive this recent history. Never rotate out
  // an already visible item while recording replacements in the same render.
  if (!added.length) return prior
  return [...prior, ...added].slice(-256)
}

export function assetMetadata({ style, aspect, placement, generatedTheme }) {
  return {
    ...(typeof style === 'string' && style.trim() ? { style: style.trim().slice(0, 12) } : {}),
    ...(Number.isFinite(aspect) && aspect > 0 ? { aspect } : {}),
    ...(['point', 'cover'].includes(placement) ? { placement } : {}),
    ...(typeof generatedTheme === 'string' && generatedTheme ? { generatedTheme } : {}),
  }
}
