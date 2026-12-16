export function enclose(items, pad = 0) {
  if (!items.length) return { x: 0, y: 0, w: 1, h: 1 }
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (const n of items) {
    l = Math.min(l, n.x - n.w / 2)
    r = Math.max(r, n.x + n.w / 2)
    t = Math.min(t, n.y - n.h / 2)
    b = Math.max(b, n.y + n.h / 2)
  }
  return { x: (r + l) / 2, y: (t + b) / 2, w: r - l + pad * 2, h: b - t + pad * 2 }
}

// Each rectangle is a whole mind map, or a set of linked maps that already
// have a reading direction. Move them as a unit, without scaling the content.
const aspect = 16 / 9
const gapX = 112
const gapY = 96

function components(blocks, occupied, ties) {
  const seen = new Set()
  const groups = []
  for (const b of blocks) {
    if (seen.has(b.id)) continue
    const ids = new Set([b.id])
    for (const id of ids) {
      seen.add(id)
      for (const { peer } of ties.get(id)?.values() || []) ids.add(peer)
    }
    const box = enclose(Array.from(ids, (id) => occupied.get(id)))
    groups.push({ ids, ...box, width: box.w + gapX, height: box.h + gapY })
  }
  return groups
}

// A skyline segment is the bottom of the occupied space over one interval.
// Test both ends of each ledge so a narrow tree can fill either side of a
// tall one. Swapping axes stacks into columns without rotating any cards.
function arrange(order, limit, across) {
  let skyline = [{ l: 0, r: limit, bottom: 0 }]
  const result = []
  for (const group of order) {
    const size = across ? group.width : group.height
    const depth = across ? group.height : group.width
    let start = 0
    let floor = Infinity
    for (const edge of skyline) {
      for (const left of [edge.l, edge.r - size]) {
        if (left < 0 || left + size > limit) continue
        let y = 0
        for (const span of skyline) if (span.l < left + size && span.r > left) y = Math.max(y, span.bottom)
        if (y < floor || (y === floor && left < start)) {
          start = left
          floor = y
        }
      }
    }
    const end = start + size
    const next = []
    for (const span of skyline) {
      if (span.l >= end || span.r <= start) next.push(span)
      else {
        if (span.l < start) next.push({ ...span, r: start })
        if (span.r > end) next.push({ ...span, l: end })
      }
    }
    next.push({ l: start, r: end, bottom: floor + depth })
    skyline = next
    const { w, h } = group
    result.push({ group, x: (across ? start : floor) + w / 2, y: (across ? floor : start) + h / 2, w, h })
  }
  return result
}

export function packTrees(blocks, occupied, ties, places) {
  const groups = components(blocks, occupied, ties)
  if (groups.length < 3) return
  const area = groups.reduce((sum, g) => sum + g.width * g.height, 0)
  const frame = enclose([...occupied.values()])
  const span = (box) => Math.max(box.w, box.h * aspect)
  // Preserve an already efficient grid and the order of equally sized trees.
  if (area > frame.w * frame.h * 0.85) return
  let best
  let score = span(frame) * 0.96
  for (const across of [true, false]) {
    const target = Math.sqrt(area * (across ? aspect : 1 / aspect))
    const min = Math.max(...groups.map((g) => (across ? g.width : g.height)))
    const order = groups
      .slice()
      .sort((a, b) =>
        across ? b.height - a.height || b.width - a.width : b.width - a.width || b.height - a.height,
      )
    for (const slack of [1, 1.04, 1.08, 1.14, 1.2, 1.3, 1.4]) {
      const limit = Math.max(min, Math.ceil(target * slack))
      const layout = arrange(order, limit, across)
      const bounds = enclose(layout)
      const cost = span(bounds)
      if (cost < score) {
        score = cost
        best = layout
      }
    }
  }
  if (!best) return
  for (const { group, x, y } of best) {
    for (const id of group.ids) {
      places[id].x += x - group.x
      places[id].y += y - group.y
    }
  }
}

// A new core may arrive after the original grid has already been packed.
// Reuse a gap or extend a nearby edge. Existing trees never move here.
export function fitAddition(best, w, h, occupied, free) {
  const frame = enclose(occupied)
  const cost = (x, y) => {
    const width = frame.w + Math.max(0, w - frame.w, Math.abs(x - frame.x) + (w - frame.w) / 2)
    const height = frame.h + Math.max(0, h - frame.h, Math.abs(y - frame.y) + (h - frame.h) / 2)
    return Math.max(width, height * aspect) + (width + height) * 0.08
  }
  let min = cost(best.x, best.y)
  const consider = (x, y) => {
    const score = cost(x, y)
    if (score < min && free(x, y)) {
      best = { x, y }
      min = score
    }
  }
  for (const p of occupied) {
    for (const sign of [-1, 1]) {
      const x = p.x + sign * ((w + p.w) / 2 + gapX)
      const y = p.y + sign * ((h + p.h) / 2 + gapY)
      for (const align of [0, -0.5, 0.5]) {
        consider(x, p.y + align * (h - p.h))
        consider(p.x + align * (w - p.w), y)
      }
    }
  }
  return best
}
