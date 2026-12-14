// World units are shared by the presenter, the audience and the exported map.
// A branch is an island in its own right. The title is document metadata.
import { unreliable, disputed, isQuestion } from './statementChecks.js'
import { seriesFor } from './series.js'
import { excerptNumber } from './publicMap.js'
import { routeConnections } from './fieldWires.js'
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const glyphs = (s) => Array.from(s || '').reduce((n, c) => n + (/[ -~]/.test(c) ? 0.58 : 1), 0)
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
export function frameBox(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}
// Only literal, comparable quantities are eligible for automatic data marks.
// Do not assign meaning to IDs, dates, disclaimed values or an unlabelled pair.
const uncertain = (s) =>
  !s ||
  isQuestion(s) ||
  unreliable.test(s) ||
  disputed.test(s) ||
  /[?？]|没有|并非|有误|不到|上限|至少|小于|高于|未达|超过|大于|区间|范围|上下|左右|并不|不是|无法|约|疑似|近似|目标值|预期|预计|计划|不再/.test(
    s,
  )
export function factMark(s = '') {
  if (uncertain(s)) return null
  s = s.normalize('NFKC')
  if (/\d[,，]\d{3}|\d{7}|\.\d{3}|\d+\s*[-~～–—]\s*\d/.test(s)) return null
  const unit = '(分钟|小时|秒|天|公里|元|人|次|%)'
  const pair = s.match(
    new RegExp(
      '(?:^|[^\\d.负+-])(\\d+(?:\\.\\d+)?)\\s*' +
        unit +
        '?\\s*(减少了?到|下降了?到|降到|降至|增加了?到|升至|增至|升到|变成|变为|→|到|至)\\s*(\\d+(?:\\.\\d+)?)\\s*' +
        unit,
    ),
  )
  if (pair && pair[2] && pair[2] !== pair[5]) return null
  if (pair && !/^(到|至)$/.test(pair[3])) {
    const a = Number(pair[1]),
      b = Number(pair[4])
    if (
      !Number.isFinite(a + b) ||
      (pair[5] === '%' && (a > 100 || b > 100)) ||
      Math.max(String(a).length, String(b).length) > 6 ||
      Math.max(a, b) === 0 ||
      (/减|降/.test(pair[3]) && b > a) ||
      (/增|升/.test(pair[3]) && b < a)
    )
      return null
    return { kind: 'pair', a, b, unit: pair[5] }
  }
  const pc = s.match(/(?:^|[^\d.负+\-])(\d+(?:\.\d+)?)\s*%/)
  if (pc && +pc[1] <= 100 && s.split('%').length === 2 && !/涨|降|增|减|利率|波动/.test(s))
    return { kind: 'percent', value: +pc[1] }
  return null
}
function measureNote(item, bar, blocked) {
  const mark = blocked ? null : factMark(item.text)
  const width = 408
  const picture = item.image || mark
  const measure = glyphs(item.text)
  const font = measure > 42 ? 24 : measure > 24 ? 27 : 31
  const cols = Math.max(1, Math.floor((width - (picture ? 165 : 55)) / (font * 1.07)))
  const lines = Math.ceil(measure / cols)
  const room = font * 1.4 * (lines + (measure > 26 ? 0.32 : 0))
  return {
    ...item,
    label: item.text || '',
    kind: 'note',
    mark,
    bar,
    font,
    w: width,
    h: Math.max(picture ? 155 : 111, Math.ceil(room + (item.tag ? 64 : 42))),
  }
}
function makeIsland(b, weight) {
  // Distribute long lists between adjacent tracks. Never shrink the letters
  // or discard trailing items to satisfy a children-per-topic limit.
  const cols = []
  const units = []
  for (const [i, g] of b.groups.entries()) {
    const label = g.label || b.label
    const statements = g.items.map((t) => t.text)
    const blocked = uncertain(label)
    const series =
      blocked || statements.some(uncertain) || g.items.some((t) => t.image)
        ? null
        : seriesFor(statements, label)
    // A shared baseline is justified only if every item and unit matched.
    // Never make one bar per comma or one chart from two unrelated figures.
    const bars =
      series?.values.length === g.items.length && !series.values.some((v) => v.unit === '%')
        ? series.values
        : null
    const max = bars && Math.max(...bars.map((v) => v.count))
    const items = g.items.map((t, i) => measureNote(t, max ? bars[i].count / max : null, blocked))
    if (g.label)
      items.unshift({
        id: g.id,
        label: g.label,
        kind: 'group',
        w: 408,
        h: Math.max(73, Math.ceil(glyphs(g.label) / 12) * 40 + 26),
      })
    if (!items.length) continue
    const id = g.label ? g.id : b.id
    let last
    for (const n of items) {
      n.owner = b.id
      n.inside = g.label ? g.id : null
      n.linkTo = last || b.id
      if (n.kind === 'group') last = g.id
      units.push({ n, id, index: i })
    }
  }
  const tracks = Math.max(1, Math.ceil(Math.sqrt(units.length / 8)))
  const rows = Math.ceil(units.length / tracks)
  for (const { n } of units) {
    let col = cols.at(-1)
    if (!col || col.items.length >= rows || (n.kind === 'group' && col.items.length === rows - 1)) {
      col = { items: [], h: 0 }
      cols.push(col)
    }
    if (col.items.length) col.h += 36
    col.items.push(n)
    col.h += n.h
  }
  const hub = {
    id: b.id,
    label: b.label,
    kind: 'core',
    owner: b.id,
    w: 306 + Math.round(weight * 44),
    font: Math.round(37 + weight * 8),
    h:
      Math.max(100 + Math.round(weight * 27), Math.ceil(glyphs(b.label) / 6) * 55 + 31) +
      (b.subtitle ? Math.ceil(glyphs(b.subtitle) / 12) * 28 : 0),
    weight,
    subtitle: b.subtitle || '',
  }
  const nodes = [hub]
  hub.x = hub.y = 0
  for (const [j, col] of cols.entries()) {
    let y = -col.h / 2
    for (const [i, n] of col.items.entries()) {
      n.x =
        hub.w / 2 +
        119 +
        n.w / 2 +
        j * (n.w + 98) +
        (cols.length === 1 && !n.inside && col.items.length <= 4 && i % 2 === 1 ? 30 : 0)
      n.y = y + n.h / 2
      n.column = j
      y += n.h + 36
      nodes.push(n)
    }
  }
  const extent = enclose(nodes)
  return { id: b.id, hub, nodes, w: extent.w, h: extent.h, grouped: cols.length > 1 }
}
// Grow the grid around the first pair, adding columns in facing pairs and
// then filling the next rows. The first 4, 16, 36, … slots form squares.
// Slot coordinates never depend on how much of the meeting is still to come.
function slot(i) {
  const pair = Math.floor(i / 2)
  const ring = Math.floor(Math.sqrt(pair / 2))
  const k = pair - ring * ring * 2
  if (k < ring * 2) return { c: (k % ring) * 2 + (i % 2), r: ring * 2 + Math.floor(k / ring) }
  return { c: ring * 2 + (i % 2), r: k - ring * 2 }
}
// A new topic may select a vacant, near-by position. Existing topics keep
// their slots across renames and reordering; empty slots are reused by ID.
export function placeCores(graph, previous) {
  const ids = new Set(graph.branches.map((b) => b.id))
  const out = Object.create(null),
    occupied = new Set()
  for (const [id, k] of Object.entries(previous || {})) {
    if (
      ids.has(id) &&
      Number.isSafeInteger(k) &&
      k >= 0 &&
      !occupied.has(k) &&
      k < Math.max(8, ids.size * 2)
    ) {
      out[id] = k
      occupied.add(k)
    }
  }
  const owners = new Map()
  for (const b of graph.branches) {
    owners.set(b.id, b.id)
    for (const g of b.groups) {
      if (g.id) owners.set(g.id, b.id)
      for (const n of g.items) owners.set(n.id, b.id)
    }
  }
  const relatives = new Map()
  for (const e of graph.links || []) {
    const from = owners.get(e.from),
      to = owners.get(e.to)
    if (!from || !to || from === to) continue
    for (const [a, b] of [
      [from, to],
      [to, from],
    ]) {
      if (!relatives.has(a)) relatives.set(a, new Set())
      relatives.get(a).add(b)
    }
  }
  for (const id of ids) {
    if (Object.hasOwn(out, id)) continue
    let best,
      low = Infinity
    const known = [...(relatives.get(id) || [])].filter((k) => Object.hasOwn(out, k))
    for (let i = 0; i < ids.size; i++) {
      if (occupied.has(i)) continue
      const p = slot(i)
      let cost = i * 0.51
      for (const neighbor of known) {
        const q = slot(out[neighbor])
        cost += Math.hypot((p.c - q.c) * 1.4, p.r - q.r)
      }
      if (cost < low) {
        low = cost
        best = i
      }
    }
    out[id] = best
    occupied.add(best)
  }
  return out
}
// A chronological excerpt is not a newly discovered concept. Keep its
// source label small and place consecutive excerpts in adjacent cells,
// walking the outer edge of a growing square. Previously occupied cells
// never change row or column when another batch arrives.
function excerptBlock(b, index) {
  const ring = Math.floor(Math.sqrt(index))
  const step = index - ring * ring
  const u = Math.min(ring, step),
    v = Math.min(ring, 2 * ring - step)
  const labelWidth = Math.max(154, Math.ceil(glyphs(b.label) * 26) + 52)
  const hub = {
    id: b.id,
    owner: b.id,
    kind: 'core',
    compact: true,
    label: b.label,
    font: 25,
    w: labelWidth,
    h: 58,
    x: 0,
    y: 0,
  }
  const nodes = [hub]
  let top = hub.h / 2 + 18
  for (const item of b.groups.flatMap((g) => g.items)) {
    const n = measureNote(item, null, false)
    Object.assign(n, { x: 0, y: top + n.h / 2, owner: b.id, compact: true })
    top += n.h + 16
    nodes.push(n)
  }
  const bounds = enclose(nodes)
  for (const n of nodes) n.y -= bounds.y
  return { id: b.id, index, hub, nodes, w: bounds.w, h: bounds.h, c: ring % 2 ? v : u, r: ring % 2 ? u : v }
}
export function layoutField(graph) {
  const order = placeCores(graph, graph.slots)
  const excerpts =
    graph.branches.length > 0 &&
    graph.branches.every(
      (b) => (/^片段\s*\d+$/u.test(b.label) || excerptNumber(b.label)) && b.groups.every((g) => !g.label),
    )
  const blocks = graph.branches.map((b) => {
    if (excerpts) return excerptBlock(b, order[b.id])
    const weight = clamp(Number(graph.weights?.[b.id]) || 0, 0, 1)
    return { ...makeIsland(b, weight), ...slot(order[b.id]), index: order[b.id] }
  })
  const widths = [],
    heights = []
  for (const b of blocks) {
    widths[b.c] = Math.max(widths[b.c] || 0, b.w + (excerpts ? 90 : 186))
    heights[b.r] = Math.max(heights[b.r] || 0, b.h + (excerpts ? 88 : 120))
  }
  function prefix(s, i) {
    return s.slice(0, i).reduce((n, v) => n + (v || 0), 0)
  }
  const nodes = [],
    links = [],
    zones = []
  for (const b of blocks) {
    const side = b.c % 2 === 0 ? -1 : 1
    const anchor = excerpts
      ? prefix(widths, b.c) + widths[b.c] / 2
      : prefix(widths, b.c) + (side === -1 ? widths[b.c] - b.hub.w / 2 - 105 : b.hub.w / 2 + 105)
    const y = prefix(heights, b.r) + heights[b.r] / 2
    for (const n of b.nodes) {
      n.side = side
      n.index = b.index
      n.x = anchor + side * n.x
      n.y += y
      nodes.push(n)
      // A long list shares a single footprint. A line through the first
      // column would suggest a spurious dependency on its neighbours.
      if (!b.grouped && n.linkTo === b.id) links.push({ from: n.linkTo, to: n.id, kind: 'local', label: '' })
    }
    if (excerpts) zones.push({ id: 'clip-' + b.id, index: b.index, owner: b.id, ...enclose(b.nodes, 17) })
    if (b.grouped) {
      const frame = enclose(b.nodes.slice(1), 19)
      zones.push({ id: 'all-' + b.id, index: b.index, owner: b.id, ...frame })
      links.push({ from: b.id, to: b.nodes[1].id, kind: 'local', terminus: frame })
    }
    for (const id of new Set(b.nodes.map((n) => n.inside).filter(Boolean))) {
      const group = b.nodes.filter((n) => n.inside === id)
      for (const column of new Set(group.map((n) => n.column))) {
        const local = group.filter((n) => n.column === column)
        zones.push({ id: id + '-' + column, index: b.index, owner: id, ...enclose(local, 14) })
      }
    }
  }
  if (!nodes.length)
    nodes.push({
      id: 'root',
      label: graph.title || '现场记录',
      image: graph.cover,
      kind: 'core',
      owner: 'root',
      index: 0,
      x: 0,
      y: 0,
      w: 520,
      h: 166,
    })
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const known = new Set(),
    valid = []
  for (const e of [...links, ...(graph.links || [])]) {
    const key = e.from + '|' + e.to + '|' + e.kind
    if (e.from !== e.to && byId.has(e.from) && byId.has(e.to) && !known.has(key)) {
      known.add(key)
      valid.push(e)
    }
  }
  const wires = routeConnections(valid, nodes, byId)
  const extent = enclose([...nodes, ...zones, ...wires.flatMap((w) => w.bounds)], 26)
  const active = byId.get(graph.activeId)
  const newest =
    excerpts &&
    active?.kind === 'core' &&
    nodes.findLast((n) => n.kind === 'note' && n.owner === active.id && n.label)
  return { byId, nodes, wires, extent, zones, activeId: newest?.id || graph.activeId, order, excerpts }
}
