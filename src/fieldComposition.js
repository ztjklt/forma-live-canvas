// The root, section headings and statements are all real world objects.
// Branches connect only to their own parent. A shared row is not evidence
// of a relationship, even when two cards happen to be adjacent.
const glyphs = (s) => Array.from(s || '').reduce((n, c) => n + (/[ -~]/.test(c) ? 0.61 : 1), 0)
const lines = (s, size, width) => Math.ceil(glyphs(s) / Math.max(1, Math.floor(width / (size * 1.1))))
const relationRank = [
  'rebut',
  'compare',
  'condition',
  'cause',
  'progress',
  'sequence',
  'support',
  'purpose',
  'parallel',
]
const arcLabels = {
  case: '案例',
  method: '方法',
  action: '行动',
  question: '议题',
  aside: '背景',
  subject: '主题',
}
const gap = 146
const rowGap = 74
const seriesKinds = new Set(['parallel', 'progress', 'sequence', 'cause', 'condition'])

// A chain of three or more statements is a single generation of the tree.
// Pairing just the first two would strand the next item on the opposite wing.
function hasSeries(items, links) {
  if (items.length < 3) return false
  const ids = new Set(items.map((n) => n.id))
  const neighbour = new Map()
  for (const { kind, from, to } of links) {
    if (!seriesKinds.has(kind) || !ids.has(from) || !ids.has(to) || from === to) continue
    if (
      (neighbour.has(from) && neighbour.get(from) !== to) ||
      (neighbour.has(to) && neighbour.get(to) !== from)
    )
      return true
    neighbour.set(from, to)
    neighbour.set(to, from)
  }
  return false
}

// Keep explicitly related statements on one line, in reading order. In
// interviews the source order takes precedence, with only a confirmed
// response becoming a child of its question.
function rowsFor(items, links, mode, compact) {
  const todo = new Map(items.map((n) => [n.id, n]))
  const edges = links
    .filter((e) => relationRank.includes(e.kind) && todo.has(e.from) && todo.has(e.to) && e.from !== e.to)
    .sort((a, b) => relationRank.indexOf(a.kind) - relationRank.indexOf(b.kind))
  const mate = (id) => edges.find((e) => (e.from === id || e.to === id) && todo.has(e.from) && todo.has(e.to))
  const rows = []
  while (todo.size) {
    const first = todo.values().next().value
    const edge = mate(first.id)
    const cards = [first]
    let kind
    if (edge && mode !== 'interview' && mode !== 'debate' && mode !== 'talk') {
      kind = edge.kind
      cards[0] = todo.get(edge.from)
      cards.push(todo.get(edge.to))
      if (kind === 'rebut') cards.reverse()
      todo.delete(edge.from)
      todo.delete(edge.to)
    } else {
      todo.delete(first.id)
      const next = todo.values().next().value
      if (mode === 'interview' && next?.replyTo === first.id) {
        next.linkTo = first.id
        cards.push(next)
        kind = 'response'
        todo.delete(next.id)
      } else if (compact && next && !mate(next.id)) {
        cards.push(next)
        todo.delete(next.id)
      }
    }
    rows.push({ cards, kind, h: Math.max(...cards.map((n) => n.h)) })
  }
  return rows
}

export function topicTitle(b, weight, count) {
  const font = b.core ? 51 : 44 + Math.round(weight * 4)
  // Keep a permanent illustration slot, including while the image is loading.
  const w = Math.max(
    388 + Math.round(46 * weight),
    Math.min(766, Math.ceil(glyphs(b.label) * font * 1.1) + 206),
  )
  const h =
    54 +
    Math.max(1, lines(b.label, font, w - 194)) * Math.ceil(font * 1.3) +
    (b.subtitle ? 32 * lines(b.subtitle, 20, w - 194) + 8 : 0)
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
    ...(b.arc ? { arc: true, level: b.level } : {}),
    font,
    w,
    h: Math.max(148, h),
    x: 0,
    y: 0,
    composition: 'heading',
  }
}

export function composeTopic(b, weight, links, measureGroup, mode) {
  const groups = b.groups.filter((g) => g.label || g.items.length)
  const total = groups.reduce((sum, g) => sum + g.items.length, 0)
  const hub = topicTitle(b, weight, b.collection ? groups.length : total)
  const nodes = [hub]
  const chronological = mode === 'interview' || mode === 'talk'
  // Tall chapters can reuse a second column for ordinary sibling notes.
  // Keep the existing spacing for small topics and named indexes.
  const dense = b.arc && groups.length >= 8
  const branchGap = dense ? 86 : gap
  const cursors = [0, 0]
  function wing(label) {
    if (chronological) return 1
    if (mode === 'debate') {
      if (label === '正方') return 0
      if (label === '反方') return 1
    }
    return cursors[0] < cursors[1] ? 0 : 1
  }
  function addRow({ cards, kind, h }, parent, column, row, top) {
    const sign = column ? 1 : -1
    // Reserve label space even for links that do not control reading order.
    const [left, right] = cards
    const labelled =
      right &&
      dense &&
      links.some(
        (e) =>
          e.label && ((e.from === left.id && e.to === right.id) || (e.from === right.id && e.to === left.id)),
      )
    const room = dense && !kind && !labelled ? 32 : gap
    let edge = parent.x + sign * (parent.w / 2 + branchGap)
    // Never mirror the reading order of a comparison on the left wing.
    const ordered = sign < 0 ? cards.slice().reverse() : cards
    for (const [i, n] of ordered.entries()) {
      n.x = edge + (sign * n.w) / 2
      n.y = top + h / 2
      n.h = h
      n.column = column
      n.row = row
      n.composition = kind || (cards.length > 1 ? 'pair' : 'single')
      n.treeAxis = 'x'
      // A sibling behind another card needs the clear lane between rows.
      if (i && n.linkTo === parent.id) n.treeBypass = true
      edge += sign * (n.w + room)
      nodes.push(n)
    }
  }
  for (const [index, g] of groups.entries()) {
    const inside = g.label ? g.id : null
    const common = {
      inside,
      owner: b.id,
      inCollection: !!b.collection,
      ...(b.arc ? { arc: true } : {}),
    }
    const cards = measureGroup(g).map((item, i) => ({
      ...item,
      ...common,
      linkTo: inside || b.id,
      ordinal: i + 1,
    }))
    const series = mode !== 'debate' && hasSeries(cards, links)
    const balance = !chronological && mode !== 'debate' && !series
    const short = balance && mode !== 'brainstorm' && !inside && groups.length === 1 && total <= 2
    const compact = balance && (short || (inside ? dense || cards.length >= 4 : cards.length >= 14))
    const rows = rowsFor(cards, series ? [] : links, mode, compact)
    // Keep an existing comparison below its fork when the speaker adds
    // one clarification. A full two-wing reshuffle would move both values
    // and can push this entire branch past its neighbours.
    const followUp =
      balance &&
      !inside &&
      groups.length === 1 &&
      total === 3 &&
      rows[0]?.kind === 'compare' &&
      rows[1]?.cards.length === 1
    if (short || followUp) {
      // Small independent topics pack tightly next to each other. Fan out
      // below the heading to leave the sides free for links to other roots.
      const { cards, kind, h } = rows[0]
      if (followUp) {
        const note = rows[1].cards[0]
        hub.x = (note.w + gap) / 2
        note.x = -(hub.w + gap) / 2
        note.y = 0
        note.column = 0
        note.row = 1
        note.composition = 'single'
        note.treeAxis = 'x'
      }
      for (const [column, n] of cards.entries()) {
        n.x = (column - (cards.length - 1) / 2) * (n.w + gap)
        n.y = Math.max(hub.h, followUp ? rows[1].h : 0) / 2 + 94 + h / 2
        n.h = h
        n.column = column
        n.row = 0
        n.composition = kind || (cards.length === 2 ? 'pair' : 'single')
        n.treeAxis = 'y'
        nodes.push(n)
      }
      if (followUp) nodes.push(rows[1].cards[0])
    } else if (!inside) {
      const lane = series && wing(cards[0].sceneLabel)
      for (const [row, entry] of rows.entries()) {
        const column = series ? lane : wing(entry.cards[0].sceneLabel)
        addRow(entry, hub, column, row, cursors[column])
        cursors[column] += entry.h + rowGap
      }
    } else {
      // The section is the unit of placement. Append it to the shorter
      // wing without rebalancing any of the previously placed sections.
      const column = wing(cards[0]?.sceneLabel)
      const font = b.arc ? 38 : 34
      const w = 412
      const h = Math.max(98, lines(g.label, font, w - 60) * Math.ceil(font * 1.3) + (b.arc ? 70 : 38))
      const gutter = dense && !series ? 52 : rowGap
      const height = Math.max(
        h,
        rows.reduce((sum, r) => sum + r.h + gutter, -gutter),
      )
      const section = {
        ...common,
        kind: 'group',
        id: g.id,
        label: g.label,
        linkTo: b.id,
        treeAxis: 'x',
        column,
        composition: 'section',
        font,
        w,
        h,
        x: (column ? 1 : -1) * ((hub.w + w) / 2 + branchGap),
        y: cursors[column] + height / 2,
      }
      if (b.arc) {
        section.sectionCaption = [
          Object.hasOwn(arcLabels, b.category) ? arcLabels[b.category] : '',
          groups.length > 1 ? String(index + 1).padStart(2, '0') : '',
        ]
          .filter(Boolean)
          .join(' · ')
      }
      nodes.push(section)
      let top = cursors[column]
      for (const [row, entry] of rows.entries()) {
        addRow(entry, section, column, row, top)
        top += entry.h + gutter
      }
      // A second leaf may route 35 units below its row; a paired row
      // in the next section may use another 35 units above its cards.
      const clearance = rows.at(-1)?.cards.length === 2 ? 86 : 64
      cursors[column] += height + (dense ? clearance : 116)
    }
  }
  if (cursors.some(Boolean)) {
    const bottom = Math.max(...nodes.slice(1).map((n) => n.y + n.h / 2))
    hub.y = bottom / 2
  }
  return { id: b.id, hub, nodes, composed: true, arc: !!b.arc }
}
