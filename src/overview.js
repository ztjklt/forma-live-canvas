import { branches } from './model.js'
import { symbolFor } from './visuals.js'

// Keep the original slot when an earlier heading is removed, or a speaker
// rearranges their notes. Compact sparse legacy ids instead of zooming out
// to an almost empty canvas.
function topicSlots(outline) {
  const occupied = new Set()
  const slots = outline.map(({ topicId }) => {
    const i = /^t[1-9]\d{0,8}$/.test(topicId) ? Number(topicId.slice(1)) - 1 : -1
    if (i < 0 || i >= Math.max(8, outline.length + 4) || occupied.has(i)) return null
    occupied.add(i)
    return i
  })
  let next = 0
  return slots.map((i) => {
    if (i != null) return i
    while (occupied.has(next)) next++
    return next++
  })
}

function landscapeSlot(i) {
  // The first four headings retain the quadrants of the detail view. Fill
  // the space between them before extending either column above or below.
  const radius = i < 4 ? 1.5 : i < 8 ? 0.5 : Math.floor(i / 4) + 0.5
  return { x: (i % 2 ? 1 : -1) * 306, y: (i % 4 < 2 ? -1 : 1) * radius * 118 }
}

function portraitSlot(lane, row) {
  // Keep the outer rail at ±266 inside the camera's 14 px side padding.
  return { x: (lane % 2 ? 1 : -1) * 153, y: (lane < 2 ? -1 : 1) * (194 + 114 * row), spine: true }
}

// For a fixed column the nearest available position is either the original
// coordinate or the edge of a forbidden interval. Reserve unaffected slots
// before moving any blocked cards so a collision cannot cascade down a lane.
const gutter = 14
const near = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gutter
const distance = (a, b) => (a.h + b.h) / 2 + gutter
function allocate(placed, candidates) {
  const blocked = []
  for (const n of candidates) {
    if (placed.some((b) => near(n, b) && Math.abs(n.y - b.y) < distance(n, b))) blocked.push(n)
    else placed.push(n)
  }
  for (const n of blocked) {
    const neighbors = placed.filter((b) => near(n, b))
    const edges = neighbors.flatMap((b) => [b.y - distance(n, b), b.y + distance(n, b)])
    n.y = edges
      .sort((a, b) => Math.abs(a - n.y) - Math.abs(b - n.y))
      .find((y) => neighbors.every((b) => Math.abs(y - b.y) >= distance(n, b) - 1e-6))
    placed.push(n)
  }
}

function landscape(root, topics, children, positions, slotOf) {
  const placed = [root]
  const manual = []
  const free = []
  for (const n of topics) {
    if (n.topicIndex == null && !n.section) n.banner = true
    const p = positions[n.id]
    if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) {
      // A saved position can never change a node's id, text, group or size.
      Object.assign(n, { x: p.x, y: p.y })
      manual.push(n)
    } else free.push(n)
  }
  allocate(placed, manual)
  const trunks = free.filter((n) => !n.parentId)
  for (const hub of trunks) {
    if (hub.banner) Object.assign(hub, { x: 0, y: -root.h / 2 - 77 })
    else if (hub.section) {
      // A confirmed parent may borrow a vacated middle slot, keeping the
      // group compact even when its title was added much later than its items.
      const slots = children.get(hub).map((n) => landscapeSlot(slotOf(n)))
      slots.sort((a, b) => a.x - b.x || a.y - b.y)
      const { x } = slots[Math.floor(slots.length / 2)]
      const side = slots.filter((n) => n.x === x)
      const mid = Math.floor(side.length / 2)
      Object.assign(hub, { x, y: (side[mid].y + side[side.length - 1 - mid].y) / 2 })
    } else Object.assign(hub, landscapeSlot(slotOf(hub)))
  }
  allocate(
    placed,
    trunks.filter((n) => !n.section),
  )
  allocate(
    placed,
    trunks.filter((n) => n.section),
  )
  for (const [hub, members] of children) {
    const side = hub.x < 0 ? -1 : 1
    const x = side * Math.max(588, Math.abs(hub.x) + 282)
    // A spoken list can mention the same siblings in any order. Keep their
    // relative reading order when expanding them to a column beside the hub.
    const reading = [...members].sort((a, b) => landscapeSlot(slotOf(a)).y - landscapeSlot(slotOf(b)).y)
    for (const [i, n] of reading.entries()) {
      if (free.includes(n)) Object.assign(n, { x, y: hub.y + (i - (members.length - 1) / 2) * 110 })
    }
  }
  allocate(
    placed,
    free.filter((n) => n.parentId),
  )
}

function portrait(topics, children, slotOf) {
  const heights = [0, 0, 0, 0]
  for (const n of topics) {
    if (n.parentId || n.section || n.topicIndex == null) continue
    const i = slotOf(n)
    const lane = i % 4
    const row = Math.floor(i / 4)
    Object.assign(n, portraitSlot(lane, row))
    heights[lane] = Math.max(heights[lane], row + 1)
  }
  // A family stays on the same side of the spine. Choose a free extension
  // rather than shuffling all other columns when one family gets larger.
  for (const n of topics) {
    if (n.parentId || n.spine) continue
    const family = [n, ...(children.get(n) || [])]
    const costs = heights.map(
      (height, lane) => height * (family.length + 1) + family.filter((b) => slotOf(b) % 4 !== lane).length,
    )
    const lane = costs.indexOf(Math.min(...costs))
    for (const item of family) Object.assign(item, portraitSlot(lane, heights[lane]++))
  }
}

function applySpotlight(spot, lead, topics) {
  const related = [...new Set(spot.children || [])].map((i) => topics[i]).filter((n) => n && n !== lead)
  const relation = ['共同目的', '对比', '关联'].includes(spot.relation) ? spot.relation : '关联'
  lead.cue = 'lead'
  lead.h = 96
  if (!lead.note && !lead.section)
    lead.note = related.length
      ? relation + ' · ' + related.length + ' 项'
      : spot.explicit
        ? '讲者强调'
        : '当前重点'
  for (const n of related) {
    // Parallel relationships are annotations, never hierarchy changes.
    // The parent, structural hue and permanent links remain untouched.
    n.cue = 'related'
    if (!n.note && !n.section) {
      n.note = (relation === '共同目的' ? '为了' : relation + ' · ') + spot.label
      n.h = 90
    }
  }
}

// This projection contains no transcript, model confidence or evidence ids.
export function overviewNodes(session, root, positions = {}, narrow = false) {
  const { outline, structure = {} } = session
  const slots = topicSlots(outline)
  const topics = outline.map(({ label, topicId }, i) => {
    const id = 'topic-' + (topicId || i)
    const hue = branches[slots[i] % 4]
    const emphasis = Object.hasOwn(session.emphasis || {}, label) ? session.emphasis[label] : undefined
    const returning = structure.revisit?.topic === i
    const point = returning ? outline[i].points?.[structure.revisit.point] : null
    const decision = (structure.decisions || session.decisions)?.includes(i)
    const note = decision
      ? '有会议决定'
      : point && Array.from(point).length <= 12
        ? point
        : point
          ? '已补充 · 查看详情'
          : returning
            ? '回到这一议题'
            : null
    const excerpt = /^(片段|原文片段|记录)\s*\d+$/.test(label) || /·\d+$/.test(label)
    return {
      id,
      group: id,
      hue,
      label,
      topicIndex: i,
      kind: 'branch',
      symbol: symbolFor(label, hue),
      headline: excerpt && emphasis ? emphasis.term : label,
      emphasis,
      note,
      decision,
      ...(returning ? { cue: 'return' } : {}),
      w: 206,
      h: emphasis?.level === 2 || note ? 96 : emphasis ? 78 : 66,
    }
  })
  const byIndex = [...topics]
  const children = new Map()
  function subject(label, index) {
    const found =
      byIndex[index] || topics.find((n) => n.label === label) || topics.find((n) => n.headline === label)
    if (found) return found
    const id = 'subject-' + label
    const node = {
      id,
      group: id,
      hue: 'idea',
      label,
      kind: 'branch',
      symbol: symbolFor(label, 'idea'),
      w: 214,
      h: 96,
    }
    topics.push(node)
    return node
  }
  for (const group of [...(structure.groups || []), ...(structure.focus ? [structure.focus] : [])]) {
    const parent = subject(group.label, group.head)
    const linked = (group.children || []).map((i) => byIndex[i]).filter((n) => n && n !== parent)
    if (linked.length) {
      children.set(parent, linked)
      parent.section = linked.length
      parent.h = 96
      for (const child of linked) {
        child.parentId = parent.id
        child.group = parent.id
        child.hue = parent.hue
      }
    }
    if (group.count >= 2 && !parent.emphasis) {
      parent.emphasis = { term: parent.label, level: group.count >= 4 ? 2 : 1, count: group.count }
      parent.h = 96
    }
  }
  const spot = structure.spotlight
  if (spot?.label) {
    const lead = subject(spot.label, spot.index)
    applySpotlight(spot, lead, byIndex)
  }
  const next = Math.max(-1, ...slots) + 1
  const slotOf = (n) => slots[n.topicIndex] ?? next + topics.indexOf(n) - outline.length
  if (narrow) portrait(topics, children, slotOf)
  else landscape(root, topics, children, positions, slotOf)
  return [root, ...topics]
}
