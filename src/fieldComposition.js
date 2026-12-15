// The layout of one public topic. All marks, including the title and group
// labels, are ordinary world objects. No viewport-sized copies of the text.
const glyphs = (s) => Array.from(s || '').reduce((n, c) => n + (/[ -~]/.test(c) ? 0.61 : 1), 0)
const lines = (s, size, width) => Math.ceil(glyphs(s) / Math.max(1, Math.floor(width / (size * 1.1))))
const dual = new Set(['compare', 'parallel', 'rebut', 'progress', 'condition', 'cause', 'support', 'purpose'])
const reverseOrder = new Set(['rebut'])
const relationRank = ['rebut', 'compare', 'condition', 'cause', 'progress', 'support', 'purpose', 'parallel']

// Arrange an explicitly connected pair in reading order. With no edge, keep
// the speaker's order. A spatially adjacent pair alone implies no chronology.
function pairs(items, links) {
  const todo = new Map(items.map((n) => [n.id, n]))
  const edges = links
    .filter((e) => dual.has(e.kind) && todo.has(e.from) && todo.has(e.to) && e.from !== e.to)
    .sort((a, b) => relationRank.indexOf(a.kind) - relationRank.indexOf(b.kind))
  const rows = []
  function mate(id) {
    return edges.find((e) => (e.from === id || e.to === id) && todo.has(e.from) && todo.has(e.to))
  }
  while (todo.size) {
    const first = todo.values().next().value
    const edge = mate(first.id)
    if (edge) {
      const row = [todo.get(edge.from), todo.get(edge.to)]
      if (reverseOrder.has(edge.kind)) row.reverse()
      rows.push({ items: row, kind: edge.kind })
      todo.delete(edge.from)
      todo.delete(edge.to)
    } else {
      todo.delete(first.id)
      const second = todo.values().next().value
      if (second && !mate(second.id)) {
        todo.delete(second.id)
        rows.push({ items: [first, second] })
      } else rows.push({ items: [first] })
    }
  }
  return rows
}

function title(b, weight, count) {
  const font = b.core ? 51 : 46
  const w = Math.max(360, Math.min(682, Math.ceil(glyphs(b.label) * font * 1.08) + 90))
  const h =
    42 +
    Math.max(1, lines(b.label, font, w - 64)) * Math.ceil(font * 1.24) +
    (b.subtitle ? 32 * lines(b.subtitle, 20, w - 65) + 8 : 0)
  return {
    id: b.id,
    kind: 'core',
    owner: b.id,
    label: b.label,
    weight,
    priority: !!b.core,
    count,
    subtitle: b.subtitle || '',
    collection: !!b.collection,
    revisit: !!b.revisit,
    font,
    w,
    h,
    x: 0,
    y: h / 2,
    composition: 'heading',
  }
}

export function composeTopic(b, weight, links, measure) {
  const groups = b.groups.filter((g) => g.label || g.items.length)
  const total = groups.reduce((sum, g) => sum + g.items.length, 0)
  if (!total || groups.some((g) => g.items.some((n) => !n.visual || n.formula || n.variable))) return null
  const hub = title(b, weight, b.collection ? groups.length : total)
  const nodes = [hub]
  function point(item, owner, inside, ordinal) {
    const n = measure(item)
    return { ...n, owner, inside, linkTo: inside || owner, ordinal, inCollection: !!b.collection }
  }
  const top = hub.h + 52
  let bottom = top
  let width = hub.w
  if (groups.some((g) => g.label)) {
    // Every member remains a single column with its own source title.
    // A later group is appended to the shallower column.
    const cols = Math.min(2, groups.length)
    const cursor = Array(cols).fill(top)
    width = Math.max(width, 480 * cols + 124 * (cols - 1))
    for (const g of groups) {
      const column = cursor.indexOf(Math.min(...cursor))
      const x = (column - (cols - 1) / 2) * 604
      const inside = g.label ? g.id : null
      function add(n) {
        const y = cursor[column] + n.h / 2
        nodes.push({ ...n, column, x, y, composition: 'section' })
        cursor[column] += n.h + 29
      }
      if (g.label) {
        add({
          id: g.id,
          label: g.label,
          kind: 'group',
          w: 480,
          h: lines(g.label, 32, 432) * 44 + 28,
          owner: b.id,
          inside,
          linkTo: b.id,
          inCollection: !!b.collection,
          font: 32,
        })
      }
      g.items.forEach((item, i) => add(point(item, b.id, inside, i + 1)))
      cursor[column] += 52
    }
    bottom = Math.max(...cursor) - 81
  } else {
    const items = groups.flatMap((g) => g.items)
    const rows = pairs(items, links)
    let ordinal = 0
    for (const [row, entry] of rows.entries()) {
      const cards = entry.items.map((item) => point(item, b.id, null, ++ordinal))
      const pair = cards.length > 1
      const gap = entry.kind ? 142 : 54
      if (!pair && !cards[0].mark) {
        const n = cards[0]
        n.w = 686
        n.font = glyphs(n.label) <= 22 ? 38 : 34
        // A late image and an early text-only version must fit the same box.
        n.h =
          Math.max(222, 102 + lines(n.label, n.font, 480) * Math.ceil(n.font * 1.37)) +
          (n.hasNotes ? 72 : 0) +
          (n.detail ? 26 + 31 * lines(n.detail, 21, 620) : 0)
      }
      const h = Math.max(...cards.map((n) => n.h))
      const w = pair ? 2 * cards[0].w + gap : cards[0].w
      width = Math.max(width, w)
      for (const [column, card] of cards.entries()) {
        const x = pair ? (column - 0.5) * (card.w + gap) : 0
        nodes.push({
          ...card,
          h,
          x,
          y: bottom + h / 2,
          column,
          row,
          composition: entry.kind || (pair ? 'pair' : 'single'),
        })
      }
      bottom += h + 68
    }
    bottom -= 68
  }
  for (const n of nodes) n.y -= bottom / 2
  return { id: b.id, hub, nodes, w: width, h: bottom, composed: true }
}
