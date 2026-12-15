// World units are shared by the presenter, the audience and the exported map.
// A branch is an island in its own right. The title is document metadata.
import { unreliable, disputed, isQuestion } from './statementChecks.js'
import { seriesFor } from './series.js'
import { excerptNumber } from './publicMap.js'
import { routeConnections } from './fieldWires.js'
import { composeTopic } from './fieldComposition.js'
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
// The planner, not the renderer, decides what can be drawn in v2. Reserve the
// same media column for a late illustration and for a text-only fallback.
// Measured bounds are a function of public text, never of image load state.
function measureFormula(item, width) {
  const { variables, values, central, result } = item.formula
  const entries = (variables || [])
    .filter((name) => values && Object.hasOwn(values, name) && values[name] != null)
    .map((name) => name + ' = ' + values[name])
  const bindings = entries.join('　·　')
  const label = item.text || ''
  const lines = (text, size) => Math.ceil(glyphs(text) / Math.floor((width - 60) / (size * 1.12)))
  const body = Math.max(central ? 132 : 108, lines(label, 26) * 38)
  const footer =
    (bindings ? lines(bindings, 21) * 32 + 16 : 0) +
    (result != null ? lines('按公式计算　' + result + (item.formula.unit || ''), 26) * 38 + 16 : 0)
  return {
    ...item,
    label,
    bindings,
    equationHeight: body,
    kind: 'note',
    panel: true,
    w: width,
    h: body + 80 + footer,
    font: clamp(Math.floor((width - 64) / Math.max(1, glyphs(label))), 26, central ? 60 : 47),
  }
}
function measurePanel(item) {
  const width = 480
  if (item.visual === 'formula' && item.formula) return measureFormula(item, width)
  const label = item.text || ''
  const size = glyphs(label)
  const font = size > 32 ? 27 : size > 18 ? 29 : 32
  const series = item.mark?.kind === 'series' ? item.mark.values : null
  const lines = Math.ceil(size / Math.floor((series ? 432 : 282) / (1.08 * font)))
  const body = Math.max(132, Math.ceil(lines * font * 1.35 + 43)) + (series ? 12 + series.length * 33 : 0)
  const detail = typeof item.detail === 'string' && item.detail !== label ? item.detail : ''
  const extra = detail ? 24 + Math.ceil(glyphs(detail) / 18) * 30 : 0
  return {
    ...item,
    label,
    detail,
    kind: 'note',
    panel: true,
    mark: item.mark || null,
    bar: null,
    font,
    w: width,
    h: body + extra + 47 + (item.hasNotes ? 65 : 0),
  }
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

// The result and its equation keep their own public ids and share a column.
// New inputs join the equation directly, without moving the formula or
// suggesting that each variable is a separate child of the topic heading.
function formulaIsland(b, weight) {
  const [equation, ...inputs] = b.groups[0].items
  const formula = measureFormula(equation, 632)
  const hub = {
    id: b.id,
    owner: b.id,
    kind: 'core',
    label: b.label,
    weight,
    priority: true,
    count: inputs.length + 1,
    font: 39,
    w: clamp(126 + 44 * glyphs(b.label), 232, 516),
    h: Math.max(94, 34 + Math.ceil(glyphs(b.label) / 10) * 52),
    x: 0,
    y: -(formula.h + 56) / 2,
  }
  Object.assign(formula, { x: 0, y: (hub.h + 56) / 2, owner: b.id, linkTo: b.id })
  const nodes = [hub, formula]
  for (let col = 0; col * 4 < inputs.length; col++) {
    const stack = inputs.slice(col * 4, col * 4 + 4).map((item) => {
      const n = measurePanel(item)
      const lines = Math.ceil(glyphs(n.label) / Math.floor(354 / (1.08 * n.font)))
      const header = Math.max(1, Math.ceil(glyphs(n.visualLabel) / 14)) * 27
      const detail = n.detail ? 24 + Math.ceil(glyphs(n.detail) / 15) * 30 : 0
      return {
        ...n,
        owner: b.id,
        linkTo: formula.id,
        w: 410,
        x: formula.w / 2 + 160 + 205 + col * 540,
        h: Math.max(138, 59 + header + detail + Math.ceil(lines * n.font * 1.35)),
      }
    })
    let y = -(stack.reduce((sum, n) => sum + n.h, 0) + 44 * (stack.length - 1)) / 2
    for (const n of stack) {
      n.y = y + n.h / 2
      y += n.h + 44
      nodes.push(n)
    }
  }
  const { w, h } = enclose(nodes)
  return { id: b.id, nodes, hub, w, h, equation: formula.id }
}
const arcLabels = {
  case: '案例',
  method: '方法',
  action: '行动',
  question: '议题',
  aside: '背景',
  subject: '主题',
}
// Topic growth is append-only on the common path. A section is the unit of
// placement, so a paired argument never breaks apart across two columns.
// Reuse the exact same layout primitive as an independent point of interest.
function arcScene(b, weight, links) {
  if (!b.groups.length || b.groups.some((g) => !g.label || !g.id || !g.items.length)) return null
  const parts = b.groups.map((g) =>
    composeTopic({ id: g.id, label: g.label, groups: [{ items: g.items }] }, 0, links, measurePanel),
  )
  if (parts.some((p) => !p)) return null
  const hub = {
    id: b.id,
    owner: b.id,
    label: b.label,
    kind: 'core',
    composition: 'heading',
    collection: true,
    arc: true,
    level: b.level,
    weight,
    priority: !!b.core,
    count: parts.length,
    subtitle: b.subtitle || '',
    font: 46,
    w: 780,
    x: 0,
    h: 50 + Math.ceil(glyphs(b.label) / 14) * 60 + (b.subtitle ? Math.ceil(glyphs(b.subtitle) / 32) * 31 : 0),
  }
  hub.y = hub.h / 2
  const nodes = [hub]
  // Start at a fixed corner and append to the shortest lane. A hard bound
  // on columns is *not* a bound on sections, labels, or supporting notes.
  const ncols = Math.min(3, parts.length)
  const cursors = Array(ncols).fill(hub.h + 88)
  for (const [index, section] of parts.entries()) {
    // Single notes have their own row. Cap it at eighteen em so that even
    // long body text remains legible on narrow phones. Always reserve the
    // extra space for a potential late picture, regardless of network state.
    for (const n of section.nodes) {
      if (n.composition !== 'single') continue
      n.w = Math.min(n.w, 18 * n.font)
      const lines = Math.ceil(glyphs(n.label) / Math.floor((n.w - 206) / (1.1 * n.font)))
      const old = Math.ceil(glyphs(n.label) / Math.floor(480 / (1.1 * n.font)))
      const extra = Math.max(0, lines - old) * Math.ceil(n.font * 1.37)
      n.h += extra
      section.h += extra
      for (const next of section.nodes) if (next !== n) next.y += next.row > n.row ? extra / 2 : -extra / 2
    }
    const column = cursors.indexOf(Math.min(...cursors))
    const x = (column - (ncols - 1) / 2) * 1260
    const y = cursors[column] + section.h / 2
    for (const n of section.nodes) {
      const header = n === section.hub
      if (header) {
        n.kind = 'group'
        n.composition = 'section'
        n.count = 0
        n.font = 40
        n.linkTo = hub.id
        n.sectionCaption = [
          Object.hasOwn(arcLabels, b.category) ? arcLabels[b.category] : '',
          parts.length > 1 ? String(index + 1).padStart(2, '0') : '',
        ]
          .filter(Boolean)
          .join(' · ')
      }
      Object.assign(n, {
        arc: true,
        owner: b.id,
        inside: section.id,
        inCollection: true,
        x: x + n.x,
        y: y + n.y,
        column,
      })
      nodes.push(n)
    }
    cursors[column] += section.h + 136
  }
  const box = enclose(nodes)
  for (const node of nodes) {
    node.x -= box.x
    node.y -= box.y
  }
  return { id: b.id, hub, nodes, w: box.w, h: box.h, composed: true, arc: true }
}
function makeIsland(b, weight, modern, links) {
  if (
    modern &&
    b.groups.length === 1 &&
    !b.groups[0].label &&
    b.groups[0].items[0]?.visual === 'formula' &&
    b.groups[0].items[0].formula?.central &&
    b.groups[0].items.slice(1).every((item) => item.visual === 'variable')
  )
    return formulaIsland(b, weight)
  if (modern) {
    if (b.arc) {
      const arc = arcScene(b, weight, links || [])
      if (arc) return arc
    }
    const scene = composeTopic(b, weight, links || [], measurePanel)
    if (scene) return scene
  }
  // Distribute long lists between adjacent tracks. Never shrink the letters
  // or discard trailing items to satisfy a children-per-topic limit.
  const cols = []
  const units = []
  for (const [i, g] of b.groups.entries()) {
    const label = g.label || b.label
    const statements = g.items.map((t) => t.text)
    const blocked = uncertain(label)
    const series =
      modern || blocked || statements.some(uncertain) || g.items.some((t) => t.image)
        ? null
        : seriesFor(statements, label)
    // A shared baseline is justified only if every item and unit matched.
    // Never make one bar per comma or one chart from two unrelated figures.
    const bars =
      series?.values.length === g.items.length && !series.values.some((v) => v.unit === '%')
        ? series.values
        : null
    const max = bars && Math.max(...bars.map((v) => v.count))
    const items = modern
      ? g.items.map(measurePanel)
      : g.items.map((t, i) => measureNote(t, max ? bars[i].count / max : null, blocked))
    if (g.label)
      items.unshift({
        id: g.id,
        label: g.label,
        kind: 'group',
        w: modern ? 480 : 408,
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
  if (b.collection) {
    // Keep each original heading with all its own notes. A newly returned
    // topic occupies the shortest strip without re-sorting earlier peers.
    const count = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(units.length / 2.5))))
    for (let i = 0; i < count; i++) cols.push({ items: [], h: 0 })
    for (const g of b.groups) {
      const col = cols.reduce((a, c) => (a.h <= c.h ? a : c))
      for (const { n } of units.filter((u) => u.id === g.id)) {
        if (col.items.length) col.h += 36
        col.items.push(n)
        col.h += n.h
      }
    }
  } else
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
  if (modern) {
    hub.priority = !!b.core
    if (b.revisit) hub.revisit = true
    if (b.collection) {
      hub.collection = true
      for (const { n } of units) n.inCollection = true
    }
    hub.count = units.filter(({ n }) => n.kind === 'note').length
    if (b.collection) hub.count = b.groups.length
    hub.w = 366 + Math.round(weight * 32)
    hub.h =
      Math.max(114, Math.ceil(glyphs(b.label) / 7) * Math.ceil(hub.font * 1.3) + 35) +
      (b.subtitle ? Math.ceil(glyphs(b.subtitle) / 13) * 30 : 0)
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
    if (graph.engineVersion === 2 && (e.kind === 'reference' || e.kind === 'local')) continue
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
function excerptBlock(b, index, modern) {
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
    const n = modern ? measurePanel(item) : measureNote(item, null, false)
    Object.assign(n, { x: 0, y: top + n.h / 2, owner: b.id, compact: true })
    top += n.h + 16
    nodes.push(n)
  }
  const bounds = enclose(nodes)
  if (modern) hub.count = nodes.length - 1
  for (const n of nodes) n.y -= bounds.y
  return { id: b.id, index, hub, nodes, w: bounds.w, h: bounds.h, c: ring % 2 ? v : u, r: ring % 2 ? u : v }
}
function buildBlocks(graph) {
  const modern = graph.engineVersion === 2
  const order = placeCores(graph, graph.slots)
  const chronological = (b) =>
    (/^片段\s*\d+$/u.test(b.label) || excerptNumber(b.label)) && b.groups.every((g) => !g.label)
  const excerpts = graph.branches.length > 0 && graph.branches.every(chronological)
  const blocks = graph.branches.map((b) => {
    // A single newly recognised concept must not reclassify every earlier
    // chronological excerpt or restart the presenter's spatial sequence.
    if (excerpts || (modern && chronological(b))) return excerptBlock(b, order[b.id], modern)
    const weight = clamp(Number(graph.weights?.[b.id]) || 0, 0, 1)
    return { ...makeIsland(b, weight, modern, graph.links), ...slot(order[b.id]), index: order[b.id] }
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
  for (const b of blocks) {
    const side = b.c % 2 === 0 ? -1 : 1
    const anchor =
      b.hub.compact || b.composed
        ? prefix(widths, b.c) + widths[b.c] / 2
        : prefix(widths, b.c) + (side === -1 ? widths[b.c] - b.hub.w / 2 - 105 : b.hub.w / 2 + 105)
    const y = prefix(heights, b.r) + heights[b.r] / 2
    b.place = { x: anchor, y, side, w: b.w, h: b.h }
    if (b.arc) {
      // Store only a geometric reference for the start of this section.
      b.place.startX = b.nodes[1].x
      b.place.startY = b.nodes[1].y
    }
  }
  return { order, blocks, excerpts }
}

// Relative constraints in world coordinates. A relation on a note still
// belongs to that note. Only its influence on the layout is lifted to the two
// surrounding regions. Repeated evidence must not turn into a stronger force.
const horizontal = new Set(['compare', 'parallel', 'rebut'])
const ordered = new Set(['progress', 'sequence', 'cause', 'condition'])
const upwards = new Set(['example', 'purpose', 'support', 'input'])
function neighbourhood(blocks, links) {
  const owners = new Map()
  for (const b of blocks) {
    if (b.hub.compact) continue
    for (const n of b.nodes) owners.set(n.id, b.id)
  }
  const around = new Map()
  const goals = new Map()
  for (const { from, to, kind } of links || []) {
    const source = owners.get(from),
      goal = owners.get(to)
    if (kind !== 'purpose' || !source || !goal || source === goal) continue
    if (!goals.has(goal)) goals.set(goal, new Set())
    goals.get(goal).add(source)
  }
  function attach(id, peer, dx, dy) {
    if (!around.has(id)) around.set(id, new Map())
    const key = JSON.stringify([peer, dx, dy])
    around.get(id).set(key, { peer, dx, dy })
  }
  for (const { from, to, kind } of links || []) {
    const a = owners.get(from),
      b = owners.get(to)
    if (!a || !b || a === b) continue
    // A single action reads towards its purpose. Several joint actions fan
    // out below the one shared goal, never a clique across all of them.
    const dx = ordered.has(kind) || (kind === 'purpose' && goals.get(b)?.size === 1) ? 1 : 0
    const dy = kind === 'contains' ? 1 : upwards.has(kind) && !dx ? -1 : 0
    if (!dx && !dy && !horizontal.has(kind)) continue
    attach(a, b, -dx, -dy)
    attach(b, a, dx, dy)
  }
  return around
}

// Sample the available sides of the referenced islands, as well as nearby
// free edges in the same row or column (siblings of a shared goal). Reject
// overlaps first. Then weigh reading order, alignment, occluded paths and
// how much new peripheral space the camera would need to include.
function placeLinked(base, header, occupied, neighbours, free) {
  const { x, y, w, h } = base
  const gapX = (p) => (p.w + w) / 2 + 152
  const gapY = (p) => (p.h + h) / 2 + 128
  const bounds = enclose(occupied)
  let best,
    low = Infinity
  function consider(cx, cy) {
    if (!free(cx, cy)) return
    const dw = Math.max(0, Math.abs(cx - bounds.x) + (w - bounds.w) / 2)
    const dh = Math.max(0, Math.abs(cy - bounds.y) + (h - bounds.h) / 2)
    const span = Math.max(bounds.w + dw, (bounds.h + dh) * 1.6)
    let cost = 0
    for (const { p, dx, dy } of neighbours) {
      const u = (cx - p.x) / gapX(p),
        v = (cy - p.y) / gapY(p)
      const level = (cy + header - p.title) / gapY(p)
      cost += Math.hypot(u, v)
      if (dy) {
        cost += (dy * v < 0.9 ? 4 : 0) + Math.abs(u) * 0.48
      } else {
        cost += Math.min(3, Math.abs(level) * 2.8)
        // A long directed path can turn downwards at the end of a row.
        // Never prefer a backwards or upwards jump to a legible forward step.
        if (dx && dx * u < 0.9 && dx * v < 0.9) cost += 4
      }
      // Sample the open interval, not the endpoints of a shared fan.
      for (const q of occupied) {
        if (q === p) continue
        const t = clamp(
          ((q.x - p.x) * (cx - p.x) + (q.y - p.y) * (cy - p.y)) / ((cx - p.x) ** 2 + (cy - p.y) ** 2),
          0,
          1,
        )
        if (Math.abs(q.x - p.x - (cx - p.x) * t) < q.w / 2 && Math.abs(q.y - p.y - (cy - p.y) * t) < q.h / 2)
          cost += 1.8
      }
    }
    cost = cost / neighbours.length + (span - Math.max(bounds.w, bounds.h * 1.6)) / Math.max(500, w, h)
    if (occupied.length >= 3) cost += Math.max(0, (bounds.w + dw) / (bounds.h + dh) - 3.5) * 0.6
    cost += 0.025 * Math.hypot((cx - x) / w, (cy - y) / h)
    if (cost < low) {
      low = cost
      best = { x: cx, y: cy }
    }
  }
  consider(x, y)
  for (const { p, dy } of neighbours) {
    for (const sign of [-1, 1]) {
      consider(p.x + sign * gapX(p), p.title - header)
      consider(p.x, p.y + sign * gapY(p))
    }
    if (!dy) continue
    const row = p.y + dy * gapY(p)
    const adjacent = occupied
      .filter((q) => Math.abs(q.y - row) < (q.h + h) / 2)
      .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))
      .slice(0, 6)
    for (const q of adjacent) {
      for (const sign of [-1, 1]) consider(q.x + sign * gapX(q), row)
    }
  }
  return best
}

// Preserve exact positions, not just row/column indices. A taller island
// should not move the rest of its row. If an island grows into its neighbour,
// consider the nearest free edge in each direction, with presenter locks first.
function stablePlaces(blocks, previous, lockedIds, links) {
  const places = Object.create(null)
  const occupied = []
  const settled = new Map()
  const ties = neighbourhood(blocks, links)
  const locked = new Set(lockedIds)
  const ranked = blocks.map((b) => {
    const old = previous?.[b.id]
    const known = old && [old.x, old.y].every(Number.isFinite) && Math.abs(old.side) === 1
    const base = known ? { ...b.place, x: old.x, y: old.y, side: old.side } : b.place
    if (known && b.arc && Number.isFinite(old.startX) && Number.isFinite(old.startY)) {
      base.x += old.startX - b.place.startX
      base.y += old.startY - b.place.startY
    }
    const rank = !known ? 3 : b.nodes.some((n) => locked.has(n.id)) ? 0 : old.w >= b.w && old.h >= b.h ? 1 : 2
    return { b, base, rank, degree: ties.get(b.id)?.size || 0 }
  })
  ranked.sort((a, b) => a.rank - b.rank || (a.rank === 3 ? b.degree - a.degree : 0) || a.b.index - b.b.index)
  // In a fresh batch extend already placed components before seeding
  // another. Equal-degree topics in transcript order may be far apart in
  // the actual sequence. Earlier versions and presenter locks still win.
  const frontier = new Set()
  for (let i = 0; i < ranked.length; i++) {
    if (ranked[i].rank === 3 && ranked[i].degree && frontier.size && !frontier.has(ranked[i].b.id)) {
      let j = i + 1
      while (j < ranked.length && ranked[j].degree && !frontier.has(ranked[j].b.id)) j++
      if (j < ranked.length && ranked[j].degree) ranked.splice(i, 0, ...ranked.splice(j, 1))
    }
    const { b, base, rank } = ranked[i]
    frontier.delete(b.id)
    for (const { peer } of ties.get(b.id)?.values() || []) if (!settled.has(peer)) frontier.add(peer)
    const { x, y, side, w, h } = base
    const offset = (b.composed ? 1 : side) * enclose(b.nodes).x
    const center = x + offset
    const free = (cx, cy) =>
      !occupied.some(
        (p) => Math.abs(p.x - cx) < (p.w + w) / 2 + 76 && Math.abs(p.y - cy) < (p.h + h) / 2 + 76,
      )
    const neighbours = []
    if (rank === 3)
      for (const tie of ties.get(b.id)?.values() || []) {
        const p = settled.get(tie.peer)
        if (p) neighbours.push({ ...tie, p })
      }
    // All relations remain in the public map. Bound the number of candidate
    // alignments for a very large fan so live layout cannot stall a frame.
    const linked =
      neighbours.length &&
      placeLinked({ ...base, x: center }, b.hub.y, occupied, neighbours.slice(0, 12), free)
    let best = linked || { x: center, y }
    if (!linked && !free(center, y)) {
      let cost = Infinity
      const tryPlace = (cx, cy) => {
        const distance = Math.hypot(cx - center, cy - y)
        if (distance < cost && free(cx, cy)) {
          best = { x: cx, y: cy }
          cost = distance
        }
      }
      for (const p of occupied) {
        for (const sign of [-1, 1]) {
          tryPlace(p.x + sign * ((p.w + w) / 2 + 104), y)
          tryPlace(center, p.y + sign * ((p.h + h) / 2 + 104))
        }
      }
    }
    places[b.id] = { ...base, x: best.x - offset, y: best.y }
    const p = { ...best, w, h, title: best.y + b.hub.y }
    occupied.push(p)
    settled.set(b.id, p)
  }
  return places
}

// A confirmed group can later be undone. Remember the last independent
// coordinates of its members and parent on the presenter only. Every entry
// expires with the group's public identity, and contains no labels or text.
const groupedPlaces = new WeakMap()
// Publish only geometry for the *current* public IDs. Receivers can render
// the exact same world without having observed any of its earlier revisions.
export function stabilizeField(graph, previous, { lockedIds = [] } = {}) {
  if (graph?.engineVersion !== 2) return graph
  const prior = previous?.engineVersion === 2 ? previous : null
  const saved = groupedPlaces.get(prior) || new Map()
  const pending = new Map()
  const slots = Object.assign(Object.create(null), prior?.slots || graph.slots)
  const places = Object.assign(Object.create(null), prior?.placements || graph.placements)
  for (const b of graph.branches) {
    for (const g of b.groups) {
      if (!g.label) continue
      if (saved.has(g.id)) pending.set(g.id, saved.get(g.id))
      else if (places[g.id])
        pending.set(g.id, { slot: slots[g.id], place: places[g.id], parent: b.id, parentPlace: places[b.id] })
    }
  }
  for (const b of graph.branches) {
    const restored = saved.get(b.id)
    if (!restored) continue
    slots[b.id] = restored.slot
    places[b.id] = restored.place
    if (restored.parentPlace) places[restored.parent] = restored.parentPlace
  }
  const { order, blocks } = buildBlocks({ ...graph, slots })
  const next = { ...graph, slots: order, placements: stablePlaces(blocks, places, lockedIds, graph.links) }
  if (pending.size) groupedPlaces.set(next, pending)
  return next
}
export function layoutField(graph) {
  const { order, blocks, excerpts } = buildBlocks(graph)
  const modern = graph.engineVersion === 2
  const placements = modern && (graph.placements || stablePlaces(blocks, null, [], graph.links))
  const nodes = [],
    links = [],
    zones = []
  for (const b of blocks) {
    const { side, x: anchor, y } = placements?.[b.id] || b.place
    for (const n of b.nodes) {
      n.side = side
      n.index = b.index
      n.x = anchor + (b.composed ? 1 : side) * n.x
      n.y += y
      nodes.push(n)
      // A long list shares a single footprint. A line through the first
      // column would suggest a spurious dependency on its neighbours.
      if (b.composed && n.linkTo && !b.hub.collection)
        links.push({ from: n.linkTo, to: n.id, kind: 'local', label: '', implicit: true })
      else if (
        !b.composed &&
        !b.hub.collection &&
        !b.grouped &&
        (n.linkTo === b.id || (b.equation && n.linkTo === b.equation))
      )
        links.push({ from: n.linkTo, to: n.id, kind: 'local', label: '' })
    }
    if (b.hub.compact)
      zones.push({ id: 'clip-' + b.id, index: b.index, owner: b.id, ...enclose(b.nodes, 17) })
    if (b.composed) {
      zones.push({
        id: 'scene-' + b.id,
        index: b.index,
        owner: b.id,
        composition: true,
        priority: b.hub.priority,
        ...enclose(b.nodes, 30),
      })
    } else if (b.grouped || b.hub.collection) {
      const frame = enclose(b.nodes.slice(1), 19)
      zones.push({ id: 'all-' + b.id, index: b.index, owner: b.id, ...frame })
      links.push({
        from: b.id,
        to: b.nodes[1].id,
        kind: b.hub.collection ? 'reference' : 'local',
        terminus: frame,
      })
    }
    for (const id of new Set(b.nodes.map((n) => n.inside).filter(Boolean))) {
      const group = b.nodes.filter((n) => n.inside === id)
      for (const column of new Set(group.map((n) => n.column))) {
        const local = group.filter((n) => n.column === column)
        zones.push({
          id: id + '-' + column,
          index: b.index,
          owner: id,
          composition: b.composed,
          section: b.composed,
          ...(b.arc ? { arc: true } : {}),
          ...enclose(local, b.arc ? 29 : 14),
        })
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
      w: modern ? 940 : 520,
      h: modern ? 150 + Math.max(1, Math.ceil(glyphs(graph.title) / 14)) * 84 : 166,
      ...(modern ? { opening: true, font: 60 } : {}),
    })
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const known = new Set(),
    valid = []
  // An explicit relationship carries more information than an island's
  // implicit spoke, even when the semantic arrow points back to the core.
  const pair = (a, b) => JSON.stringify(a < b ? [a, b] : [b, a])
  const semantic = new Set()
  const inputs = new Set()
  const captions = new Set()
  if (modern)
    for (const e of graph.links || []) {
      const source = byId.get(e.from),
        target = byId.get(e.to)
      if (!source || !target || e.kind === 'local') continue
      semantic.add(pair(e.from, e.to))
      if (
        source.owner === target.owner &&
        source.visual === 'variable' &&
        target.formula &&
        (e.kind === 'input' || e.kind === 'example')
      )
        inputs.add(e.from)
    }
  for (const e of [...links, ...(graph.links || [])]) {
    if (e.kind === 'local' && (semantic.has(pair(e.from, e.to)) || (!e.terminus && inputs.has(e.to))))
      continue
    const key = e.from + '|' + e.to + '|' + e.kind
    if (e.from !== e.to && byId.has(e.from) && byId.has(e.to) && !known.has(key)) {
      known.add(key)
      // A bundle of inputs converges on the same side of the equation.
      // Keep every dependency, but label a shared operation only once.
      if (inputs.has(e.from) && byId.get(e.to).formula) {
        const operation = e.to + '|' + e.label
        const caption = byId.get(e.to).formula.central && !captions.has(operation)
        valid.push(caption ? e : { ...e, label: '' })
        captions.add(operation)
      } else valid.push(e)
    }
  }
  const wires = routeConnections(valid, nodes, byId)
  const extent = enclose([...nodes, ...zones, ...wires.flatMap((w) => w.bounds)], 26)
  const active = byId.get(graph.activeId)
  const compact = excerpts || (modern && !!active?.compact)
  const newest =
    compact &&
    active?.kind === 'core' &&
    nodes.findLast((n) => n.kind === 'note' && n.owner === active.id && n.label)
  const world = {
    byId,
    nodes,
    wires,
    extent,
    zones,
    activeId: newest?.id || graph.activeId,
    order,
    excerpts: compact,
  }
  if (modern) {
    world.engineVersion = 2
    world.revision = graph.revision
    world.aliases = graph.aliases
    world.companions = (graph.companions || []).filter((id) => byId.has(id))
    const bridge = graph.bridge
    if (
      bridge?.focus &&
      bridge.focus === world.activeId &&
      byId.has(bridge.focus) &&
      bridge.from !== bridge.to &&
      [bridge.from, bridge.to].every((id) => byId.get(id)?.kind === 'core') &&
      typeof bridge.label === 'string' &&
      bridge.label.length <= 24 &&
      bridge.label.trim()
    )
      world.bridge = bridge
  }
  return world
}
