// Persist an arrangement, never a model request, transcript copy or permission.
// A caption is stored as an offset into a member's existing title or point.
const kinds = new Set(['action', 'case', 'method', 'question', 'subject', 'aside'])
const member = (row, n) => (n === -1 ? row.label : row.points[n])
function titleRef(rows, title) {
  if (typeof title !== 'string' || title.length < 2 || title.length > 48) return null
  for (const row of rows) {
    for (let n = -1; n < row.points.length; n++) {
      const i = member(row, n).indexOf(title)
      if (i >= 0) return [row.topicId, n, i, title.length]
    }
  }
  return null
}

export function packArrangement(data, projection) {
  const rows = projection?.architecture?.rows
  if (!data.routeBook || !rows?.length) return
  const index = new Map(data.outline.map((b) => [b.topicId, b]))
  const groups = new Map()
  for (const row of rows) {
    if (index.get(row.id)?.label !== row.label) continue
    if (!groups.has(row.owner)) groups.set(row.owner, [])
    groups.get(row.owner).push(row)
  }
  const result = []
  for (const [anchor, items] of groups) {
    if (!items.some((row) => row.id === anchor)) continue
    const title = items.find((r) => r.id === anchor).areaTitle
    const caption = titleRef(
      items.map((r) => index.get(r.id)),
      title,
    )
    result.push([
      anchor,
      items[0].kind,
      caption,
      items.map((row) => [row.id, row.at, data.routeBook[row.id]?.pair || []]),
    ])
  }
  return result.length ? result : undefined
}

// Recheck even a checksum-valid local snapshot. Routes cannot name an
// unrecorded point or replace the original evidence and visibility checks.
export function readArrangement(data, sources, groups) {
  if (!Array.isArray(groups) || !groups.length || groups.length > data.outline.length) return
  const index = new Map(data.outline.map((b) => [b.topicId, b]))
  const known = (id) => typeof id === 'string' && /^t\d{1,9}$/u.test(id) && index.has(id)
  const book = {}
  for (const group of groups) {
    if (!Array.isArray(group) || group.length !== 4) return
    const [anchor, kind, caption, items] = group
    if (
      !known(anchor) ||
      !kinds.has(kind) ||
      !Array.isArray(items) ||
      !items.length ||
      items.length > index.size
    )
      return
    const own = new Set()
    for (const item of items) {
      if (!Array.isArray(item) || item.length !== 3) return
      const [id, at, pair] = item
      if (
        !known(id) ||
        book[id] ||
        !Number.isInteger(at) ||
        at < 0 ||
        at >= sources.length ||
        !Array.isArray(pair) ||
        pair.length > 2 ||
        !pair.every(known)
      )
        return
      const row = data.records[at]
      if (
        !row ||
        row.private ||
        row.withdrawn ||
        row.partial ||
        row.draft ||
        row.speakerReview ||
        row.final === false
      )
        return
      const [source, rev] = sources[at]
      own.add(id)
      book[id] = {
        restored: true,
        id: source,
        version: rev,
        label: index.get(id).label,
        owner: id === anchor ? 'new' : anchor,
        kind,
        name: '',
        act: id === anchor ? 'open' : 'extend',
        pair: [...pair],
      }
    }
    if (!own.has(anchor)) return
    if (caption !== null) {
      if (!Array.isArray(caption) || caption.length !== 4) return
      const [id, n, start, count] = caption
      if (
        !own.has(id) ||
        ![n, start, count].every(Number.isInteger) ||
        n < -1 ||
        start < 0 ||
        count < 2 ||
        count > 48
      )
        return
      const text = member(index.get(id), n)
      if (typeof text !== 'string' || start + count > text.length) return
      book[anchor].name = text.slice(start, start + count)
    }
  }
  return book
}
