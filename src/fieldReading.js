// One persistent HTML button per point. A change in reading distance changes
// the contents shown inside that button, never the point's measured box.
export function readingLevel(scale, width, height, previous, fit = false) {
  const target = Math.min(32, Math.max(16, Math.min(width / 52, height / 30)))
  const text = scale * 30
  if (fit || text < target * (previous === 'overview' ? 0.72 : 0.59)) return 'overview'
  if (text >= target * (previous === 'detail' ? 28 / 32 : 1)) return 'detail'
  return 'discussion'
}

function context(world, focusId) {
  const focus = world.byId.get(focusId)
  const near = new Set([focusId, focus?.owner, focus?.inside])
  if (focusId === world.activeId) for (const id of world.companions) near.add(id)
  for (const e of world.wires) {
    if (e.from === focusId) near.add(e.to)
    if (e.to === focusId) near.add(e.from)
  }
  // A peer's owning core gives a cross-topic link its immediate context.
  for (const id of [...near]) {
    const n = world.byId.get(id)
    if (n) near.add(n.owner)
  }
  return near
}
const overlaps = (a, b) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w + 12 && Math.abs(a.y - b.y) * 2 < a.h + b.h + 10

// At overview scale a title can borrow the space occupied by its collapsed
// evidence. Give larger cores precedence and never lay two titles atop one
// another. When the screen is full, leave a clickable mark at the real point.
function placeTitles(world, visible, scale, width, height, view, focusId) {
  const placed = []
  // A selected equation is still rendered in full at overview scale.
  // Neighbour titles may borrow space from collapsed notes, not this one.
  const focus = visible.find((n) => n.id === focusId && n.formula)
  if (focus)
    placed.push({
      x: width / 2 + (focus.x - view.x) * scale,
      y: height / 2 + (focus.y - view.y) * scale,
      w: focus.w * scale,
      h: focus.h * scale,
    })
  const labels = new Map()
  const minimum = Math.min(26, Math.max(14, width / 73))
  const hubs = visible.filter((n) => n.kind === 'core' || n.kind === 'group')
  const overview = hubs.length >= 14 && hubs.some((n) => n.collection)
  const bounds = new Map()
  for (const n of world.nodes) {
    const box = bounds.get(n.owner)
    const left = n.x - n.w / 2,
      right = n.x + n.w / 2
    if (box) {
      box.l = Math.min(box.l, left)
      box.r = Math.max(box.r, right)
    } else bounds.set(n.owner, { l: left, r: right })
  }
  const priority = (n) =>
    (n.id === focusId ? 10 : 0) +
    (n.collection ? 4 : n.priority ? 2 : 0) +
    (n.kind === 'group' ? -2 : 0) +
    (n.weight || 0) +
    Math.log2(1 + (n.count || 0)) / 10
  hubs.sort((a, b) => priority(b) - priority(a) || a.index - b.index)
  for (const n of hubs) {
    if (overview && !n.collection && !n.priority && n.id !== focusId &&
      (n.inCollection || n.compact || labels.size >= Math.max(8, Math.floor(width / 118)))) continue
    const zone = bounds.get(n.owner)
    const size =
      n.kind === 'group'
        ? Math.max(14, minimum * 0.82)
        : Math.max(minimum * (n.collection ? 1.36 : 1), Math.min(52, (n.font || 38) * scale))
    const span = Array.from(n.label || '').reduce((sum, c) => sum + (/[ -~]/.test(c) ? 0.64 : 1), 0)
    const w = Math.min(width - 16, Math.max(n.w * scale, (Math.min(10, span) + (n.count ? 3.6 : 1.7)) * size))
    const h = Math.max(size * 2.06, Math.min(n.h * scale, size * 3))
    const x = width / 2 + (n.x - view.x) * scale
    const y = height / 2 + (n.y - view.y) * scale
    const midpoint = ((zone.l + zone.r) / 2 - n.x) * scale
    const offsets = n.kind === 'group' ? [0] : [0, midpoint * 0.5, midpoint]
    if (scale < 0.48) offsets.push(n.side * (w / 2 + 8))
    choose: for (const dy of [0, h + 14, -h - 14])
      for (const dx of offsets) {
        const rect = {
          x: Math.max(w / 2 + 5, Math.min(width - w / 2 - 5, x + dx)),
          y: Math.max(h / 2 + 5, Math.min(height - h / 2 - 5, y + dy)),
          w,
          h,
        }
        if (placed.some((p) => overlaps(p, rect))) continue
        placed.push(rect)
        labels.set(n.id, { dx: (rect.x - x) / scale, dy: (rect.y - y) / scale, w, h, size })
        break choose
      }
  }
  return labels
}

export function readingPlan(world, view, scale, width, height, level, focusId, selected) {
  const area = { ...view, w: width / scale, h: height / scale }
  const visible = world.nodes.filter(
    (n) => Math.abs(area.x - n.x) * 2 < area.w + n.w && Math.abs(area.y - n.y) * 2 < area.h + n.h,
  )
  const labels =
    level === 'overview' ? placeTitles(world, visible, scale, width, height, view, focusId) : new Map()
  const compact = visible.length <= 24 && scale > 0.29
  const dense = level === 'overview' && !compact && scale < Math.min(0.52, Math.max(0.34, width / 3000))
  const captions = new Set()
  for (const [i, edge] of world.wires.entries()) {
    const n = edge.caption
    if (!n || dense) continue
    if (Math.abs(area.x - n.x) * 2 + n.w < area.w && Math.abs(area.y - n.y) * 2 + n.h < area.h)
      captions.add(i)
  }
  const near = context(world, focusId)
  const exploring = world.byId.get(focusId)?.collection && scale >= 0.39
  const states = new Map()
  for (const n of visible) {
    let state = level
    if (level === 'overview')
      state = labels.has(n.id) ? 'title' : n.kind === 'core' ? 'pin' : dense ? 'mark' : 'headline'
    if (level === 'discussion' && n.kind === 'note')
      state = !focusId || near.has(n.id) || selected.has(n.id) ? 'discussion' : 'mark'
    if (exploring && n.owner === focusId && n.kind === 'note' && level !== 'detail')
      state = 'headline'
    if (focusId === n.id || (selected.has(n.id) && level !== 'overview')) state = 'detail'
    if (n.id === focusId && n.collection && level === 'overview' && labels.has(n.id))
      state = 'title'
    states.set(n.id, state)
  }
  return { labels, states, dense, captions }
}

export function applyReading(layer, plan, level, scale) {
  layer.dataset.reading = level
  layer.dataset.dense = String(plan.dense)
  layer.style.setProperty('--read-scale', 1 / scale)
  for (const el of layer.querySelectorAll('[data-caption]')) {
    const clipped = !plan.captions.has(Number(el.dataset.wire))
    if (el.hasAttribute('data-clipped') !== clipped) el.toggleAttribute('data-clipped', clipped)
  }
  for (const el of layer.querySelectorAll('.field-node')) {
    const id = el.dataset.id
    const state = plan.states.get(id) || 'outside'
    if (el.dataset.read !== state) el.dataset.read = state
    if (state !== 'title') continue
    const label = plan.labels.get(id)
    for (const [key, value] of Object.entries(label)) el.style.setProperty('--read-' + key, value + 'px')
  }
}
