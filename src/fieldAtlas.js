// Reading positions are transient, relative to the centre of the viewport.
// They refer to existing interactive nodes, not a second copy of the graph.
const directed = new Set([
  'application',
  'cause',
  'condition',
  'support',
  'rebut',
  'contains',
  'example',
  'sequence',
  'progress',
  'purpose',
])
const length = (s) => Array.from(s || '').reduce((n, c) => n + (/[ -~]/.test(c) ? 0.64 : 1), 0)
const textHeight = (text, width, font) =>
  Math.ceil(length(text) / Math.max(1, Math.floor(width / font / 1.12))) * font * 1.42
const relationLabel = {
  application: '应用',
  cause: '导致',
  condition: '条件',
  support: '支持',
  rebut: '反驳',
  contains: '包含',
  example: '举例',
  sequence: '随后',
  progress: '递进',
  purpose: '为了',
  compare: '对照',
  parallel: '并列',
}
function linksFor(world, known) {
  const seen = new Set(),
    links = []
  for (const e of [world.bridge?.verified && world.bridge, ...(world.connections || []), ...world.wires]) {
    if (!e || !Object.hasOwn(relationLabel, e.kind) || e.verified === false) continue
    const a = world.byId.get(e.from),
      b = world.byId.get(e.to)
    if (!a || !b || a.owner === b.owner || !known.has(a.owner) || !known.has(b.owner)) continue
    const key = JSON.stringify([a.owner, b.owner].sort())
    if (seen.has(key)) continue
    seen.add(key)
    const label = e.label && length(e.label) <= 8 ? e.label : relationLabel[e.kind]
    links.push({
      from: a.owner,
      to: b.owner,
      label,
      verified: e.verified === true,
      statement: e.verified === true ? e.statement : null,
      kind: e.kind,
      directed: directed.has(e.kind),
      fromPoint: e.fromPoint || a.id,
      toPoint: e.toPoint || b.id,
    })
  }
  return links
}
function representative(hub, members) {
  const notes = members.filter(
    (n) =>
      n.kind === 'note' &&
      n.label &&
      n.label !== hub.label &&
      !n.formula &&
      !n.variable &&
      !n.mark &&
      !n.generated &&
      length(n.label) <= 38,
  )
  const terms = Array.from(hub.label.slice(1), (_, i) => hub.label.slice(i, i + 2))
  const rank = (n) =>
    terms.filter((t) => n.label.includes(t)).length +
    (n.role === 'decision' || n.role === 'goal' ? 3 : 0) +
    (n.role === 'question' && hub.label.includes('？') ? 2 : 0) -
    (n.role === 'example' || length(n.label) < 7 ? 2 : 0) -
    (/[?？]/u.test(n.label) && !/[?？]/u.test(hub.label) ? 4 : 0)
  return notes.sort((a, b) => rank(b) - rank(a))[0]
}
function routeEdges(links, rects, w, h, room) {
  const made = [],
    used = []
  const hits = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w + 6 && Math.abs(a.y - b.y) * 2 < a.h + b.h + 6
  const font = Math.min(27, Math.max(12, w / 62))
  const clip = (a, b) => {
    const dx = b.x - a.x,
      dy = b.y - a.y
    const t = Math.min(
      (a.w / 2 + 4) / Math.max(0.1, Math.abs(dx)),
      (a.h / 2 + 4) / Math.max(0.1, Math.abs(dy)),
    )
    return { x: a.x + dx * t, y: a.y + dy * t }
  }
  for (const link of links) {
    if (made.length >= room) break
    const a = rects.get(link.from),
      b = rects.get(link.to)
    const bars = [...rects.values(), ...used]
    const paths = [[clip(a, b), clip(b, a)]]
    // Reserve the gutters for relations that cannot pass between two
    // neighbouring captions. Test several ports instead of crossing a third.
    for (const key of ['x', 'y']) {
      const axis = key === 'x' ? 'y' : 'x'
      const dim = key === 'x' ? 'w' : 'h'
      if (Math.abs(a[axis] - b[axis]) < 35) continue
      const lanes = [
        (a[key] + b[key]) / 2,
        Math.min(a[key] - a[dim] / 2, b[key] - b[dim] / 2) - font * 1.35,
        Math.max(a[key] + a[dim] / 2, b[key] + b[dim] / 2) + font * 1.35,
      ]
      for (const v of lanes) {
        if (
          Math.abs(v) > (key === 'x' ? w : h) / 2 - 7 ||
          [a, b].some((q) => Math.abs(q[key] - v) < q[dim] / 2 + 10)
        )
          continue
        const p = { [key]: v, [axis]: a[axis] },
          q = { [key]: v, [axis]: b[axis] }
        paths.push([clip(a, p), p, q, clip(b, q)])
      }
    }
    for (const points of paths) {
      const legs = points.slice(1).map((end, i) => {
        const start = points[i]
        return {
          size: Math.hypot(end.x - start.x, end.y - start.y),
          pos: (t) => ({
            x: start.x * (1 - t) + end.x * t,
            y: start.y * (1 - t) + end.y * t,
          }),
        }
      })
      if (
        legs.some(
          ({ size, pos }) =>
            size < 5 ||
            Array.from({ length: 21 }, (_, i) => pos(i / 20)).some((p) =>
              bars.some((r) => hits({ ...p, w: 0, h: 0 }, r)),
            ),
        )
      )
        continue
      let caption
      for (const { pos } of legs.sort((p, q) => q.size - p.size)) {
        caption = [0.5, 0.34, 0.66]
          .map((t) => ({
            ...pos(t),
            w: (length(link.label) + 0.8) * font,
            h: font * 1.46,
          }))
          .find(
            (p) =>
              !bars.some((r) => hits(p, r)) && Math.abs(p.x) * 2 + p.w < w && Math.abs(p.y) * 2 + p.h < h,
          )
        if (caption) break
      }
      if (!caption) continue
      used.push(caption)
      made.push({ ...link, points, caption, font })
      break
    }
  }
  return made
}

// Preserve the public identity of the evidence as well as that of the
// anchors. No nearby, latest or otherwise unrelated fact can fill a gap.
function evidence(world, item, owner) {
  const point = world.byId.get(item)
  return point &&
    point.kind === 'note' &&
    point.owner === owner &&
    point.label &&
    !point.formula &&
    !point.variable &&
    !point.mark &&
    point.role !== 'question' &&
    !point.generated
    ? point
    : null
}
const order = (a, b) =>
  a.start - b.start || String(a.hub.id).localeCompare(String(b.hub.id), 'en', { numeric: true })
const steps = new Set(['progress', 'sequence', 'cause'])
function leadGroup(world, entries, links, w, h) {
  const index = new Map(entries.map((e) => [e.hub.id, e]))
  const speaker = world.byId.get(world.speakerId || world.activeId)
  const group = (edge) => {
    const left = index.get(edge.from),
      right = index.get(edge.to)
    const source = evidence(world, edge.fromPoint, edge.from)
    const target = evidence(world, edge.toPoint, edge.to)
    const claim =
      edge.verified &&
      edge.statement &&
      world.nodes.find(
        (n) =>
          n.kind === 'note' &&
          n.label === edge.statement &&
          !n.mark &&
          !n.formula &&
          !n.variable &&
          !n.generated &&
          n !== source &&
          n !== target,
      )
    // A direct, documented comparison outranks simple co-occurrence. Don't
    // chase the currently speaking point on each revision of the overview.
    const speaking = !!speaker && (speaker === claim || speaker === source || speaker === target)
    const current = !!speaker && (speaker.owner === edge.from || speaker.owner === edge.to)
    const evidenceRank =
      (claim ? 9 : 0) +
      (source && target ? 6 : 0) +
      (edge.kind === 'compare' ? 3 : edge.directed ? 2 : 0) +
      Number(!!left.hub.priority) +
      Number(!!right.hub.priority)
    const rank = (edge.verified ? 100 : 0) + (speaking ? 60 : current ? 30 : 0) + evidenceRank
    const cue = Math.max(...[claim, source, target].map((n) => n?.cue || 0))
    return { edge, rank, claim, left, right, source, target, cue }
  }
  const options = links
    .map(group)
    .sort((a, b) => b.rank - a.rank || b.cue - a.cue || order(a.left, b.left) || order(a.right, b.right))
  const talking = index.get(speaker?.owner)
  const onTopic = options.find((o) => o.claim === speaker || o.left === talking || o.right === talking)
  if (!options.length || (talking?.hub.priority && !onTopic)) {
    const priority = entries.filter((e) => e.hub.priority)
    const prominent = priority.length ? priority : entries
    const items = prominent.slice(0, 2)
    if (talking?.hub.priority && !items.includes(talking)) items[items.length - 1] = talking
    const place = items.indexOf(talking)
    const current = speaker && evidence(world, speaker.id, speaker.owner)
    if (place >= 0 && current?.label && length(current.label) <= 38)
      items[place] = { ...talking, note: current }
    return { items: items.sort(order), ties: [] }
  }
  const { left, right, source, target, claim, edge } = onTopic?.edge.verified ? onTopic : options[0]
  const items = [
    { ...left, note: source },
    { ...right, note: target },
  ]
  const ties = [edge]
  if (edge.verified && steps.has(edge.kind) && w >= 780 && w >= h * 1.18) {
    const next = options.find(
      (a) =>
        a.edge.verified &&
        a.edge.kind === edge.kind &&
        a.edge.from === edge.to &&
        a.edge.to !== edge.from &&
        !a.claim,
    )
    if (next && !claim) {
      items.push({ ...next.right, note: next.target })
      ties.push(next.edge)
    } else if (!claim) {
      const previous = options.find(
        (a) =>
          a.edge.verified &&
          a.edge.kind === edge.kind &&
          a.edge.to === edge.from &&
          a.edge.from !== edge.to &&
          !a.claim,
      )
      if (previous) {
        items.unshift({ ...previous.left, note: previous.source })
        ties.unshift(previous.edge)
      }
    }
  }
  return { items, ties, claim }
}

// Reserve the bottom of the viewport for direct routes back to the remaining
// subjects. Keep durable topics before minor sections. Preserve speech order
// within each tier even when a new fact changes one subject's weight.
function topicIndex(entries, links, affinities, w, h) {
  if (!entries.length) return { boxes: [], height: 0, edges: [] }
  const pairOrder = entries.slice()
  const paired = new Set()
  for (const e of [...links, ...affinities]) {
    if (!e || e.from === e.to) continue
    if (paired.has(e.from) || paired.has(e.to)) continue
    const a = pairOrder.findIndex((b) => b.hub.id === e.from),
      b = pairOrder.findIndex((b) => b.hub.id === e.to)
    if (a === -1 || b === -1) continue
    const first = pairOrder[a],
      second = pairOrder[b]
    pairOrder.splice(Math.max(a, b), 1)
    pairOrder.splice(Math.min(a, b), 1, first, second)
    paired.add(e.from)
    paired.add(e.to)
  }
  const available = w * 0.95
  const min = w < 500 ? 12 : Math.min(17, Math.max(12, w / 90))
  // A short split view can still fit one or two rows at the minimum size.
  // Let the measured row budget decide before falling back to the raw map.
  const max = Math.max(Math.ceil(min), Math.min(34, Math.max(15, w / 50), h * 0.043))
  const budget = h * (w < h ? 0.43 : 0.355)
  const margin = Math.max(5, h * 0.015)
  const count = entries.length
  for (let base = Math.round(max); base >= min; base--) {
    const cols = Math.min(count, Math.max(1, Math.min(5, Math.floor(available / Math.max(113, base * 8.4)))))
    const nrows = Math.ceil(count / cols)
    const rows = []
    let y = margin * 1.35,
      start = 0
    for (let i = 0; i < nrows; i++) {
      const n = Math.ceil((count - start) / (nrows - i))
      const span = Math.min(available / n, w * 0.54)
      const row = pairOrder.slice(start, start + n)
      const cells = row.map(({ hub }, j) => {
        const major = !!hub.priority
        const font = Math.max(min, base * (major ? 1 : 0.79))
        const textW = span * 0.94
        const body = textHeight(hub.label, textW - font * 0.8, font)
        const meta = !!hub.count && nrows <= 2 && h > 475 && w > 460
        return {
          id: hub.id,
          role: 'landmark',
          tier: major ? 'topic' : 'minor',
          x: (j - (n - 1) / 2) * span,
          w: textW,
          h: Math.max(30, body + 0.4 * font + (meta ? 1.29 * font : 0)),
          font,
          meta: meta ? hub.count + ' 个小节' : '',
        }
      })
      const height = Math.max(...cells.map((b) => b.h))
      rows.push(...cells.map((cell) => ({ ...cell, y: y + height / 2 })))
      y += height + margin
      start += n
    }
    if (y > budget) continue
    for (const b of rows) b.y += h / 2 - y
    // Retain other independent, collision-free edges without drawing a line
    // through the main relationship or adding an implicit parent.
    const rects = new Map(
      rows.map((b) => [
        b.id,
        {
          ...b,
          w: Math.min(b.w, (length(entries.find((e) => e.hub.id === b.id).hub.label) + 0.75) * b.font),
        },
      ]),
    )
    const others = links.filter((e) => rects.has(e.from) && rects.has(e.to))
    const edges = routeEdges(others, rects, w, h, 3).filter((e) => e.points.every((p) => p.y > h / 2 - y))
    return { boxes: rows, height: y, edges }
  }
}

// The focal band is a semantic zoom over the same node buttons. Only
// an evidenced relationship earns a connector and shared heading.
function focalBand(lead, w, h, top, bottom) {
  const { items, ties, claim } = lead
  const count = items.length
  const diagonal = ties[0]?.directed
  const height = bottom - top
  const narrow = w < 550
  const gap = diagonal ? Math.max(w * 0.08, Math.min(85, w * 0.18)) : w * 0.025
  const span = (w * 0.948 - gap * (count - 1)) / count
  const width = Math.min(span, h * 1.75)
  const titleWidth = w * 0.92
  const minimum = narrow ? 14 : Math.max(15, Math.min(21, w / 72))
  const max = Math.floor(Math.min(64, Math.max(18, width / 10.9), height / 8.8))
  const margin = Math.max(4, height * 0.018)
  for (const detail of [true, false]) {
    for (let size = max; size >= minimum; size--) {
      const label = Math.max(12, Math.min(30, size * 0.58))
      const badge = ties.length && !diagonal ? label * 2.1 : 0
      const body = Math.max(12, size * 0.705)
      const main = Math.min(size * 1.18, w / 13)
      const heading = claim ? textHeight(claim.label, titleWidth - main * 1.2, main) + main * 0.3 : 0
      const title =
        Math.max(...items.map(({ hub }) => textHeight(hub.label, width - size * 0.82, size))) + size * 0.39
      const facts = detail
        ? Math.max(
            ...items.map(({ note }) =>
              note ? textHeight(note.label, width - body * 1.12, body) + body * 0.52 : 0,
            ),
          )
        : 0
      const room = height - heading - badge - title - facts - margin * (claim ? 5 : 4)
      if (room < 0 || (room < height * 0.322 && size > minimum + 1)) continue
      const drawing = room > 36 ? Math.min(width * 0.46, room, height * 0.48) : 0
      const total = heading + badge + drawing + title + facts + margin * (claim ? 3 : 2)
      const boxes = [],
        edges = []
      let y = (top + bottom - total) / 2
      if (claim) {
        boxes.push({
          id: claim.id,
          role: 'dimension',
          x: 0,
          y: y + heading / 2,
          w: titleWidth,
          h: heading,
          font: main,
        })
        y += heading + margin
      }
      const line = y + badge / 2
      y += badge + margin
      for (const [i, { hub, note }] of items.entries()) {
        const x = (i - (count - 1) / 2) * (span + gap)
        boxes.push({
          id: hub.id,
          role: 'landmark',
          tier: 'lead',
          x,
          y: y + (title + drawing) / 2,
          w: width,
          h: title + drawing,
          font: size,
          drawing,
        })
        if (facts && note)
          boxes.push({
            id: note.id,
            role: 'summary',
            tier: 'evidence',
            x,
            y: y + title + drawing + facts / 2,
            w: width,
            h: facts,
            font: body,
          })
      }
      for (const [i, edge] of ties.entries()) {
        const a = boxes.find((b) => b.id === edge.from),
          b = boxes.find((b) => b.id === edge.to)
        const x = (a.x + b.x) / 2
        const font = diagonal ? Math.min(label, gap / (length(edge.label) + 0.75)) : label
        if (diagonal && font < 10) continue
        const ordinate = diagonal ? y + drawing * 0.68 + title * 0.25 : line
        const caption = {
          x,
          y: ordinate,
          w: (length(edge.label) + 1.65) * font,
          h: font * 1.82,
        }
        const points = diagonal
          ? [
              { x: x - gap * 0.49, y: ordinate + font },
              { x: x + gap * 0.49, y: ordinate + font },
            ]
          : [
              { x: a.x, y: y + margin * 0.35 },
              { x: a.x, y: line },
              { x: b.x, y: line },
              { x: b.x, y: y + margin * 0.35 },
            ]
        edges.push({ ...edge, featured: true, points, caption, font })
      }
      if (edges.length === ties.length) return { boxes, edges }
    }
  }
}

export function atlasReading(world, w, h) {
  if (w < 250 || h < 190) return
  const all = world.nodes.filter((n) => n.kind === 'core')
  if (all.length === 1 && all[0].arc) {
    const groups = world.nodes.filter((n) => n.kind === 'group' && n.owner === all[0].id)
    if (groups.length === 1) {
      const activeId = world.speakerId || world.activeId
      const selected =
        world.byId.get(activeId)?.kind === 'note'
          ? activeId
          : world.nodes.find((n) => n.kind === 'note' && n.inside === groups[0].id)?.id
      const first = { ...world, activeId: selected }
      return exchangeReading(first, w, h) || sectionReading(first, w, h)
    }
    if (groups.length > 1) return directoryReading(world, all[0].id, w, h)
  }
  // Reject only if even minimum-height return targets cannot fit. A large
  // projector can accommodate more sections than a portrait handset.
  const capacity = 3 + Math.min(5, Math.floor(w / 113)) * Math.floor((h * 0.43) / 30)
  if (all.length < 2 || all.length > capacity || !all.every((n) => n.arc && n.label)) return
  const links = linksFor(world, new Set(all.map((n) => n.id)))
  const entries = all
    .map((hub) => {
      const members = world.nodes.filter((n) => n.owner === hub.id)
      const start = Math.min(...members.map((n) => (Number.isFinite(n.cue) ? n.cue : Infinity)))
      return { hub, start, note: representative(hub, members) }
    })
    .sort((a, b) => Number(!!b.hub.priority) - Number(!!a.hub.priority) || order(a, b))
  const lead = leadGroup(world, entries, links, w, h)
  const others = entries.filter((e) => !lead.items.some((a) => a.hub === e.hub))
  const rail = topicIndex(others, links, Array.isArray(world.affinities) ? world.affinities : [], w, h)
  if (!rail) return
  const separator = rail.height ? h / 2 - rail.height : null
  const main = focalBand(lead, w, h, -h * 0.482, separator ?? h * 0.482)
  if (!main) return
  const speaker = world.byId.get(world.speakerId || world.activeId)
  const boxes = [...main.boxes, ...rail.boxes]
  if (speaker) for (const box of boxes) if (box.id === speaker.owner) box.current = true
  return {
    boxes,
    mode: 'atlas',
    edges: [...main.edges, ...rail.edges],
    separator,
  }
}

// Opening a dense subject should expose every chapter title before the user
// chooses one, rather than cropping the nearest two at the edge of the world.
export function directoryReading(world, id, w, h) {
  const hub = world.byId.get(id)
  if (!hub?.arc || hub.kind !== 'core' || world.resources?.[id]?.length || w < 280 || h < 275) return
  const groups = world.nodes.filter((n) => n.owner === id && n.kind === 'group')
  if (groups.length < 2 || groups.length > 28 || groups.some((n) => !n.label)) return
  const width = w * 0.92
  for (let font = Math.floor(Math.min(44, w / 18, h / 12)); font >= 13; font--) {
    const title = Math.min(61, font * 1.48)
    const head = textHeight(hub.label, width - 1.2 * title, title) + title * 0.68
    const columns = Math.min(w < 530 ? 2 : 4, groups.length, Math.max(1, Math.floor(width / (font * 11))))
    const count = Math.ceil(groups.length / columns)
    const step = width / columns
    const boxes = []
    let y = 0
    for (let i = 0; i < count; i++) {
      const row = groups.slice(i * columns, (i + 1) * columns)
      const height = Math.max(
        32,
        ...row.map((n) => textHeight(n.label, step - font * 3.55, font) + font * 0.74),
      )
      row.forEach((n, j) =>
        boxes.push({
          id: n.id,
          role: 'chapterLink',
          x: (j - (columns - 1) / 2) * step,
          y: y + height / 2,
          w: step * 0.985,
          h: height,
          font,
          ordinal: String(i * columns + j + 1).padStart(2, '0'),
        }),
      )
      y += height
    }
    const available = h * 0.92 - head - y
    if (available < 0) continue
    const drawing = available < 58 ? 0 : Math.min(h * 0.26, available)
    const start = (head + drawing - y) / 2
    for (const b of boxes) b.y += start
    boxes.push({
      id,
      role: 'chapter',
      w: width,
      h: head + drawing,
      font: title,
      drawing,
      x: 0,
      y: -y / 2,
    })
    return { boxes, mode: 'directory' }
  }
}

// Plain-text, two-point arguments have their own source order. Keep an
// objection on the receiving side of its reply arrow, including on phones.
export function exchangeReading(world, w, h) {
  const focus = world.byId.get(world.activeId)
  if (!focus?.arc || !focus.inside || focus.kind !== 'note' || w < 280 || h < 290) return
  const group = world.byId.get(focus.inside)
  const pair = world.nodes.filter((n) => n.kind === 'note' && n.inside === focus.inside)
  if (
    !group?.label ||
    pair.length !== 2 ||
    pair.some(
      (n) =>
        !n.label ||
        n.mark ||
        n.formula ||
        n.variable ||
        n.image ||
        n.detail ||
        world.resources?.[n.id]?.length,
    )
  )
    return
  const ids = new Set(pair.map((n) => n.id))
  const links = world.wires.filter(
    (e) => e.from !== e.to && ids.has(e.from) && ids.has(e.to) && Object.hasOwn(relationLabel, e.kind),
  )
  if (links.length !== 1) return
  const [link] = links
  const forward = directed.has(link.kind)
  const label = link.label && length(link.label) <= 6 ? link.label : relationLabel[link.kind]
  const portrait = w < h * 1.02 || w < 560
  const area = h - Math.max(56, h * 0.15) - 12
  const width = w * 0.915
  const gap = Math.max(74, w * 0.126)
  const col = portrait ? width : (width - gap) / 2
  const order = [world.byId.get(link.from), world.byId.get(link.to)]
  for (
    let font = Math.floor(Math.min(50, col / (portrait ? 14 : 12), area / (portrait ? 16 : 10)));
    font >= 14;
    font--
  ) {
    const head = font * 1.32
    const title = textHeight(group.label, width - head * 1.18, head) + head * 0.34
    const mark = Math.min(font * 0.81, Math.max(13, (portrait ? width * 0.65 : gap) / (length(label) + 1.2)))
    if (mark < 11) continue
    const band = mark * 2.91
    const heights = order.map((n) => textHeight(n.label, col - font * 1.18, font) + font * 0.5)
    const body = portrait ? heights[0] + heights[1] + band : Math.max(...heights)
    const pad = font * 0.64
    const spare = area - title - body - pad * 2
    if (spare < 0) continue
    const drawing = spare < 58 ? 0 : Math.min(spare, area * 0.38, width * 0.28)
    const content = title + drawing + body + pad
    const start = (h - area - content) / 2
    const top = start + title + drawing + pad
    const boxes = [
      {
        id: group.id,
        role: 'chapter',
        x: 0,
        y: start + (title + drawing) / 2,
        w: width,
        h: title + drawing,
        font: head,
        drawing,
      },
    ]
    order.forEach((n, i) =>
      boxes.push({
        id: n.id,
        role: 'argument',
        x: portrait ? 0 : (i - 0.5) * (col + gap),
        y: portrait ? top + (i ? heights[0] + band : 0) + heights[i] / 2 : top + body / 2,
        w: col,
        h: heights[i],
        font,
      }),
    )
    const y = portrait ? top + heights[0] + band / 2 : top + body / 2
    const radius = portrait ? width * 0.36 : gap * 0.47
    const x = portrait && forward ? (-(length(label) + 1) * mark) / 2 : 0
    const points =
      portrait && forward
        ? [
            { x: -x - 2, y: y - band * 0.4 },
            { x: -x - 2, y: y + band * 0.4 },
          ]
        : [
            { x: -radius, y: y + (forward ? mark : 0) },
            { x: radius, y: y + (forward ? mark : 0) },
          ]
    const caption = { x, y, w: (length(label) + 0.9) * mark, h: mark * 1.59 }
    return {
      mode: 'exchange',
      boxes,
      edges: [{ ...link, points, caption, label, directed: forward, font: mark }],
    }
  }
}

// A chapter crop should show the name, role and supported text together.
// Fall back to the original camera for figures, media, references and math.
export function sectionReading(world, w, h) {
  const focus = world.byId.get(world.activeId)
  if (!focus?.arc || !focus.inside || focus.kind !== 'note' || h < 274 || w < 280) return
  const group = world.byId.get(focus.inside)
  const shown = world.nodes.filter((n) => n.kind === 'note' && n.inside === focus.inside)
  if (
    !group ||
    !group.label ||
    !shown.length ||
    shown.length > 4 ||
    shown.some(
      (n) =>
        !n.label ||
        n.mark ||
        n.formula ||
        n.variable ||
        n.image ||
        n.detail ||
        world.resources?.[n.id]?.length,
    )
  )
    return
  // Honour the actual arrangement if the original scene contains a chart,
  // ordered contrast or a directional relation among its constituent points.
  if (
    world.wires.some(
      (e) =>
        e.kind !== 'local' &&
        e.kind !== 'reference' &&
        shown.some((n) => n.id === e.from) &&
        shown.some((n) => n.id === e.to),
    )
  )
    return
  const narrow = w < h * 0.98
  const width = Math.min(w * (narrow ? 0.9 : 0.8), h * 2.1)
  const n = shown.length
  const gap = Math.min(25, Math.max(7, h * 0.018))
  const available = h - Math.max(54, h * 0.125) - 22
  for (
    let size = Math.floor(Math.min(width / (narrow ? 10 : 14), h / (narrow ? 16 : 13), 78));
    size >= Math.min(16, h / 22);
    size--
  ) {
    const font = size * (n > 1 ? 0.72 : 0.91)
    const title = textHeight(group.label, width - size * 1.3, size) + size * 1.05
    const rows = shown.map((p) => textHeight(p.label, width - font * 2.4, font) + font * 0.76)
    const text = title + rows.reduce((s, v) => s + v, 0) + n * gap
    if (text > available * 0.92) continue
    const art =
      available * 0.96 - text >= Math.min(78, available * 0.18)
        ? Math.min(available * 0.96 - text, available * 0.33, width * 0.48)
        : 0
    const top = -(text + art) / 2 + Math.max(23, h * 0.04)
    const boxes = [
      {
        id: group.id,
        x: 0,
        y: top + (title + art) / 2,
        w: width,
        h: title + art,
        font: size,
        role: 'chapter',
        drawing: art,
      },
    ]
    let y = top + art + title
    shown.forEach((item, i) => {
      y += gap
      boxes.push({
        id: item.id,
        role: n > 1 ? 'line' : 'lead',
        x: 0,
        y: y + rows[i] / 2,
        w: width,
        h: rows[i],
        font,
      })
      y += rows[i]
    })
    return { boxes, mode: 'chapter' }
  }
}

export function drawAtlas(layer, lens, cam, scale) {
  const svg = layer.querySelector('.field-atlas-links')
  if (!svg) return
  svg.replaceChildren()
  const el = (name, props) => {
    const child = document.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [k, v] of Object.entries(props)) child.setAttribute(k, v)
    svg.append(child)
    return child
  }
  const r = layer.parentElement
  const { clientWidth: w, clientHeight: h } = r
  Object.assign(svg.style, {
    left: cam.x - w / 2 / scale + 'px',
    top: cam.y - h / 2 / scale + 'px',
    width: w + 'px',
    height: h + 'px',
  })
  svg.setAttribute('viewBox', [-w / 2, -h / 2, w, h].join(' '))
  if (lens.separator != null)
    el('line', {
      x1: -0.448 * w,
      x2: 0.448 * w,
      y1: lens.separator,
      y2: lens.separator,
      stroke: 'var(--f-divider)',
      'stroke-width': 1.4,
    })
  for (const { points, caption: box, label, font, directed, featured } of lens.edges) {
    if (featured && !directed) {
      const [a, left, right, b] = points
      const r = Math.min(font * 1.25, a.y - left.y)
      el('path', {
        d:
          'M' +
          a.x +
          ' ' +
          a.y +
          ' Q' +
          a.x +
          ' ' +
          left.y +
          ' ' +
          (a.x + r) +
          ' ' +
          left.y +
          ' H' +
          (b.x - r) +
          ' Q' +
          b.x +
          ' ' +
          right.y +
          ' ' +
          b.x +
          ' ' +
          b.y,
        stroke: 'currentColor',
        fill: 'none',
        'stroke-width': Math.max(1.3, font * 0.065),
      })
      for (const point of [a, b])
        el('circle', {
          cx: point.x,
          cy: point.y,
          r: Math.max(2, font * 0.11),
          fill: 'currentColor',
        })
    }
    const end = points.at(-1),
      start = points.at(-2)
    if (!featured || directed)
      el('polyline', {
        points: points.map((p) => p.x + ',' + p.y).join(' '),
        fill: 'none',
        'stroke-linejoin': 'round',
        stroke: 'currentColor',
        'stroke-width': Math.max(1.5, font * 0.085),
      })
    if (directed) {
      const a = (Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI
      el('path', {
        d: 'M-8 -5L0 0L-8 5',
        transform: 'translate(' + end.x + ' ' + end.y + ') rotate(' + a + ')',
        stroke: 'currentColor',
        'stroke-width': 2,
        fill: 'none',
      })
    }
    el('rect', {
      x: box.x - box.w / 2,
      y: box.y - box.h / 2,
      width: box.w,
      height: box.h,
      rx: featured ? box.h / 2 : 6,
      fill: featured && !directed ? 'var(--f-ink)' : 'var(--f-paper)',
    })
    el('text', {
      x: box.x,
      y: box.y,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      'font-size': font,
      'font-weight': 620,
      fill: featured && !directed ? 'var(--f-paper)' : 'var(--f-ink)',
    }).textContent = label
  }
}
