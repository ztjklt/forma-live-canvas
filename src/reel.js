// Keep original archive indices as IDs. Reordering and muting never alter the archive.
export function timelineFor(order, omit, seconds, overrides = new Map()) {
  const frames = []
  let total = 0
  order.forEach((id, position) => {
    if (omit.has(id)) return
    const duration = 1000 * (overrides.get(id) ?? seconds)
    frames.push({ id, position, duration, start: total, end: total + duration })
    total += duration
  })
  return { frames, total }
}

export function seek({ frames, total }, elapsed) {
  if (!frames.length) return null
  const time = Math.max(0, Math.min(total, elapsed))
  let left = 0,
    right = frames.length - 1
  while (left < right) {
    const mid = Math.floor((left + right) / 2)
    if (frames[mid].end <= time) left = mid + 1
    else right = mid
  }
  const frame = frames[left]
  return { id: frame.id, offset: time - frame.start }
}

export function clock(time) {
  const seconds = Math.floor(Math.max(0, time) / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export const screenTimes = [3, 5, 8]
export function fadeOpacity(ms) {
  const x = Math.min(1, Math.max(0, ms / 300))
  return x * x * (3 - 2 * x)
}

// History is append-only. Retain the archive position and an identity check
// for each edit so a missing/corrupt frame cannot reassign another frame's
// timing or visibility. Never save scenes, names or stale-frame approvals.
function tagFor(shot) {
  let hash = 2166136261
  // Keep embedded images out of autosave work. A turn's identity and
  // substantive text, including questions and poll results, are sufficient.
  const { kind, theme, text, label, points, bars, items, speaker, host, question, options, count, source } =
    shot.scene
  const data = JSON.stringify([
    shot.at,
    shot.version,
    shot.ids,
    kind,
    theme,
    text,
    label,
    points,
    bars,
    items,
    speaker,
    host,
    question,
    options,
    count,
    source,
  ])
  for (const c of data) hash = Math.imul(hash ^ c.codePointAt(0), 16777619)
  return hash >>> 0
}

export function safeReel(value, history = []) {
  if (!history.length || !Array.isArray(value?.entries)) return null
  const entries = []
  const tags = history.map(tagFor)
  const byTag = new Map()
  tags.forEach((tag, id) => byTag.set(tag, byTag.has(tag) ? null : id))
  const used = new Set()
  let current
  for (const row of value.entries) {
    if (
      !Number.isSafeInteger(row?.id) ||
      row.id < 0 ||
      row.id >= Math.max(value.entries.length, history.length)
    )
      continue
    // A corrupt earlier shot may have been filtered out by safeHistory.
    // Follow a shifted shot only when its identity is unambiguous.
    const id = row.id < history.length && tags[row.id] === row.tag ? row.id : byTag.get(row.tag)
    if (id == null || used.has(id)) continue
    entries.push({
      id,
      tag: tags[id],
      ...(row.omit === true ? { omit: true } : {}),
      ...(screenTimes.includes(row.seconds) ? { seconds: row.seconds } : {}),
    })
    if (value.current === row.id && !current) current = entries.at(-1)
    used.add(id)
  }
  const seconds = screenTimes.includes(value.seconds) ? value.seconds : 3
  for (const [id, tag] of tags.entries()) if (!used.has(id)) entries.push({ id, tag })
  const offset =
    current && !current.omit && Number.isInteger(value.offset)
      ? Math.max(0, Math.min(value.offset, (current.seconds || seconds) * 1000))
      : 0
  return {
    seconds,
    entries,
    current: current?.id ?? entries[0].id,
    offset,
    hideNames: value.hideNames === true,
  }
}

export function savedCut(history, { order, omit, overrides, seconds, selection, hideNames }) {
  const entries = order.map((id) => ({
    id,
    tag: tagFor(history[id]),
    ...(omit.has(id) ? { omit: true } : {}),
    ...(overrides.has(id) ? { seconds: overrides.get(id) } : {}),
  }))
  return { entries, seconds, current: selection.id, offset: Math.round(selection.offset), hideNames }
}

export function restoreCut(history, value, initialHideNames = false) {
  const cut = safeReel(value, history)
  const entries = cut?.entries ?? history.map((_, id) => ({ id }))
  return {
    order: entries.map(({ id }) => id),
    omit: new Set(entries.filter((e) => e.omit).map((e) => e.id)),
    overrides: new Map(entries.filter((e) => e.seconds).map((e) => [e.id, e.seconds])),
    seconds: cut?.seconds ?? 3,
    selection: { id: cut?.current ?? 0, offset: cut?.offset ?? 0 },
    hideNames: initialHideNames || !!cut?.hideNames,
  }
}
