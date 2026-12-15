// Corrections are explicit and session-scoped. A plain term is only a decoding hint.
// No global phonetic replacements: "两组" can be an ordinary count.
export function glossary(input = '') {
  const items = String(input)
    .slice(0, 160)
    .split(/[,，、;；\n]/)
  const aliases = new Map()
  const names = new Set()
  for (const entry of items) {
    const [name, variants = ''] = entry.split(/[=＝]/, 2).map((v) => v.trim())
    if (!name || name.length > 36) continue
    names.add(name)
    if (!/^[\p{Script=Han}]{2,14}$/u.test(name)) continue
    for (const variant of variants.split(/[\/／]/).map((v) => v.trim())) {
      if (!/^[\p{Script=Han}]{2,14}$/u.test(variant) || name === variant) continue
      aliases.set(variant, aliases.has(variant) && aliases.get(variant) !== name ? null : name)
    }
  }
  const keys = [...aliases.keys()]
    .filter((k) => !names.has(k) && aliases.get(k))
    .sort((a, b) => b.length - a.length)
  const pattern = keys.length
    ? new RegExp(
        [...new Set([...keys, ...[...names].filter((n) => /^[\p{Script=Han}]{2,14}$/u.test(n))])]
          .sort((a, b) => b.length - a.length)
          .join('|'),
        'gu',
      )
    : null
  return {
    prompt: [...names].join('、'),
    correct: (text) =>
      pattern && text
        ? text.replace(pattern, (value) => (names.has(value) ? value : aliases.get(value) || value))
        : text,
  }
}

// A short isolated studio credit can be decoded over a musical interlude.
// This is a review flag, never a deletion or a ban on discussing songwriting.
export function creditLine(text) {
  const raw = String(text || '').trim()
  if (
    /^(?:作词曲|词曲|作词作曲|词曲创作|词曲编曲|中文字幕|字幕翻译|字幕制作|字幕组)[：:\s]+[\p{Script=Han}]{2,4}[。.]?$/u.test(
      raw,
    )
  )
    return true
  const s = raw.replace(/[\p{P}\s]/gu, '')
  return /^(?:(?:中文)?字幕志愿者[\p{Script=Han}]{0,4}|请不吝点赞订阅(?:转发)?(?:打赏支持明镜与点点?栏目)?|优优独播剧场YoYoTelevisionSeriesExclusive)$/iu.test(
    s,
  )
}

export function recordingGroups(records, indices) {
  const groups = []
  let size = 0
  for (const i of indices) {
    const n = records[i]?.text?.length
    if (!n) continue
    if (!groups.length || size + 1 + n > 12000) {
      groups.push([])
      size = 0
    }
    groups.at(-1).push(i)
    size += n + 1
  }
  return groups
}

// Labels double as edit keys. Disambiguate repeated topics on later pages
// without silently overwriting a branch or its source links.
export function appendRecording(before, incoming) {
  const seen = new Set(before.map((b) => b.label))
  return [
    ...before,
    ...incoming.map((b) => {
      let label = b.label
      // "姓名·2" is a private byline in legacy recordings. Never give an
      // ordinary field topic its shape or recycle its original speaker id.
      const field = Array.isArray(b.pointSources) && !b.from
      const width = field || Array.from(b.label).length > 6 ? 12 : 6
      for (let n = 2; seen.has(label); n++) {
        const suffix = field ? '（' + n + '）' : '·' + n
        label =
          Array.from(b.label)
            .slice(0, Math.max(1, width - suffix.length))
            .join('') + suffix
      }
      seen.add(label)
      return { ...b, label }
    }),
  ]
}
