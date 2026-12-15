import { enclose, frameBox } from './fieldLayout.js'
import { applyReading, readingLevel, readingPlan } from './fieldReading.js'
import { atlasReading, sectionReading, exchangeReading, directoryReading, drawAtlas } from './fieldAtlas.js'
import {
  bindContinuousGestures,
  continuousScale,
  interpolateCamera,
  zoomContinuous,
} from './continuousCanvas.js'
const unit = (w, h) => Math.min(w / 1920, h / 1080) || 1
export function frameView(rect, w, h, margin = 0.91, limit = 6) {
  const k = Math.min(
    limit,
    (Math.min(w / Math.max(1, rect.w), h / Math.max(1, rect.h)) * margin) / unit(w, h),
  )
  return { x: rect.x, y: rect.y, k }
}
export function insideFrame(node, view, w, h, pad = 0.94) {
  const scale = continuousScale(view, w, h)
  return (
    (Math.abs(node.x - view.x) + node.w / 2) * scale <= (w / 2) * pad &&
    (Math.abs(node.y - view.y) + node.h / 2) * scale <= (h / 2) * pad
  )
}
export function fieldViewport(view, w, h) {
  const k = continuousScale(view, w, h)
  return { x: view.x, y: view.y, w: w / k, h: h / k }
}
function intersection(a, b) {
  const overlap = (x, y, w, h) => Math.max(0, Math.min(w, h, (w + h) / 2 - Math.abs(x - y)))
  return overlap(a.x, b.x, a.w, b.w) * overlap(a.y, b.y, a.h, b.h)
}
export function anchorForRegion(world, region, preferredId) {
  const linked = new Set()
  for (const e of world.wires) {
    if (e.from === preferredId) linked.add(e.to)
    if (e.to === preferredId) linked.add(e.from)
  }
  const candidates = []
  for (const node of world.nodes) {
    const area = intersection(region, node)
    if (!area) continue
    candidates.push({
      id: node.id,
      primary: node.id === preferredId,
      area,
      linked: linked.has(node.id),
      distance: Math.hypot(node.x - region.x, node.y - region.y),
    })
  }
  if (!candidates.length) return null
  candidates.sort(
    (a, b) => b.primary - a.primary || b.area - a.area || b.linked - a.linked || a.distance - b.distance,
  )
  const ids = candidates.map((n) => n.id)
  return { primaryId: ids[0], ids, padding: 0.13, revision: world.revision }
}
// Follow explicit public migrations only. Never infer identity from text or
// recover a missing selection by jumping to the latest speaker.
function liveId(world, id) {
  const seen = new Set()
  while (typeof id === 'string' && Object.hasOwn(world.aliases || {}, id)) {
    if (seen.has(id)) return null
    seen.add(id)
    id = world.aliases[id]
  }
  return world.byId.has(id) ? id : null
}
export function validateFieldView(world, view) {
  if (!view || world.engineVersion !== 2) return view
  if (typeof view !== 'object' || Array.isArray(view)) return { fit: true }
  if (view.anchor) {
    const a = view.anchor
    const list = Array.isArray(a.ids) ? a.ids : []
    const ids = [...new Set([a.primaryId, ...list].map((id) => liveId(world, id)).filter(Boolean))]
    if (!ids.length) return { fit: true }
    const padding = Number.isFinite(a.padding) ? Math.min(0.32, Math.max(0.06, a.padding)) : 0.13
    if (
      ids[0] === a.primaryId &&
      padding === a.padding &&
      ids.length === list.length &&
      ids.every((id, i) => list[i] === id)
    )
      return view
    return { anchor: { primaryId: ids[0], ids, padding, revision: a.revision } }
  }
  if ('focusId' in view) {
    const id = liveId(world, view.focusId)
    return !id ? { fit: true } : id === view.focusId ? view : { focusId: id }
  }
  if (view.fit) return view
  const r = view.region || view
  if (
    ![r.x, r.y, ...(view.region ? [r.w, r.h] : [r.k])].every(Number.isFinite) ||
    (view.region ? r.w <= 0 || r.h <= 0 : r.k <= 0)
  )
    return { fit: true }
  return view
}
const minimumType = (w, h) => Math.min(32, Math.max(16, Math.min(w / 52, h / 30)))
const readable = (node, view, w, h) => (node.font || 30) * continuousScale(view, w, h) >= minimumType(w, h)
function anchorView(world, anchor, w, h) {
  const focus = world.byId.get(anchor.primaryId)
  const limit = Math.min(6, Math.max(2.8, (h / w) * 2.6))
  const fit = (box) => frameView(box, w, h, 1 - anchor.padding, limit)
  let area = focus
  for (const id of anchor.ids) {
    if (id === focus.id) continue
    const next = enclose([area, world.byId.get(id)])
    if (readable(focus, fit(next), w, h)) area = next
  }
  return fit(area)
}
const spanLength = (s) => Array.from(s).reduce((total, c) => total + (/[ -~]/.test(c) ? 0.61 : 1), 0)
const textHeight = (s, size, width) =>
  (Math.ceil(spanLength(s) / Math.max(1, Math.floor(width / (1.13 * size)))) * 1.44 + 0.9) * size

// On a deliberate return, preserve the geographic extent of the entire
// topic. Show its beginning and its most recent sections at reading size
// when fitting all its notes would reduce them to unrecognisable dots.
export function arcReading(world, w, h) {
  const hub = world.byId.get(world.activeId)
  if (!hub?.arc || hub.kind !== 'core' || w < 260 || h < 235) return null
  const family = world.nodes.filter((n) => n.owner === hub.id)
  const view = frameView(enclose(family), w, h, 0.76, 1.7)
  if (family.every((n) => readable(n, view, w, h))) return null
  const groups = family.filter((n) => n.kind === 'group')
  if (!groups.length) return null
  const portrait = w < h * 0.88
  const width = Math.min(w * 0.87, h * (portrait ? 1 : 1.84))
  const gap = Math.min(w, h) * 0.03
  const limit = h - Math.max(60, h * 0.17)
  for (const detail of [true, false]) {
    const shown = groups.length > 3 ? [groups[0], ...groups.slice(-2)] : groups
    const count = portrait ? 1 : shown.length
    const colw = (width - gap * (count - 1)) / count
    const groupsAndNotes = shown.map((g) => {
      const items = family.filter(
        (n) => n.kind === 'note' && n.inside === g.id && !n.formula && !n.variable && !n.mark,
      )
      const note = detail && items.find((n) => n.label && n.label !== g.label && n.label.length <= 42)
      return { g, note }
    })
    if (detail && groupsAndNotes.every((r) => !r.note)) continue
    for (let font = Math.floor(Math.min(colw / 10, h / 19)); font >= Math.min(16, h / 22); font--) {
      const top = font * 1.25
      const head = textHeight(hub.label, top, width - 2 * top)
      const boxes = [{ id: hub.id, role: 'index', x: 0, y: head / 2, w: width, h: head, font: top }]
      const band = Math.max(...shown.map((g) => textHeight(g.label, font, colw - 1.2 * font)))
      const noteHeight = Math.max(
        0,
        ...groupsAndNotes.map(({ note }) =>
          note ? textHeight(note.label, font * 0.91, colw - 1.2 * font) : 0,
        ),
      )
      let last = head + gap
      for (const [i, { g, note }] of groupsAndNotes.entries()) {
        const x = portrait ? 0 : (i - (count - 1) / 2) * (colw + gap)
        const y = portrait ? last : head + gap
        boxes.push({ id: g.id, role: 'heading', x, y: y + band / 2, w: colw, h: band, font })
        if (note)
          boxes.push({
            id: note.id,
            role: 'support',
            x,
            y: y + band + noteHeight / 2 + gap / 3,
            w: colw,
            h: noteHeight,
            font: font * 0.91,
          })
        last = Math.max(last, y + band + (note ? noteHeight + gap / 3 : 0) + gap)
      }
      if (last > limit) continue
      for (const box of boxes) box.y += Math.max(28, h * 0.05) - last / 2
      return { boxes, view }
    }
  }
  return null
}
// A meeting of two themes is a semantic zoom over the actual public objects.
// Keep geometry, public ids and audio on those same objects. The projection
// only lays out their labels at reading size, like an overview title. A pan,
// crop, manual focus or revision that drops an endpoint cancels this lens.
export function bridgeReading(world, w, h) {
  const bridge = world.bridge
  if (!bridge || bridge.focus !== world.activeId || w < 260 || h < 235) return null
  const left = world.byId.get(bridge.from),
    right = world.byId.get(bridge.to)
  if (!left || !right || left === right) return null
  const active = world.byId.get(bridge.focus)
  if (!active || active.formula || active.variable || active.mark) return null
  const statement = active.kind === 'note' ? active : null
  const sample = (hub, suggested) => {
    const available = world.nodes.filter(
      (n) =>
        n.owner === hub.id &&
        n.kind === 'note' &&
        n !== statement &&
        !n.formula &&
        !n.variable &&
        !n.mark &&
        n.role !== 'question' &&
        n.label &&
        n.label !== hub.label &&
        n.label.length <= 48,
    )
    return available.find((n) => n.id === suggested)
  }
  const duo = [sample(left, bridge.fromPoint), sample(right, bridge.toPoint)]
  if (!duo.every(Boolean)) duo.fill(null)
  const portrait = w < h * 0.88
  const W = Math.min(w * 0.89, h * (portrait ? 1 : 1.87))
  const pad = Math.max(10, Math.min(w, h) * 0.023)
  const column = portrait ? W : (W - 0.12 * W) / 2
  const height = h - Math.max(68, h * 0.15)
  for (const detail of [true, false]) {
    const a = detail ? duo[0] : null,
      b = detail ? duo[1] : null
    let size = Math.floor(Math.min(column / 10.5, h / 20))
    for (; size >= Math.min(16, h / 22); size--) {
      const boxes = []
      const push = (node, role, x, y, width, height, font) => {
        if (node) boxes.push({ id: node.id, role, x, y: y + height / 2, w: width, h: height, font })
      }
      const head = size * 1.2
      const main = size * 1.11
      const titles = [left.label, right.label]
      if (bridge.verified) {
        titles[0] = bridge.fromTitle || titles[0]
        titles[1] = bridge.toTitle || titles[1]
      }
      const caseH = Math.max(...titles.map((text) => textHeight(text, head, column - 2 * head)))
      const support = Math.max(
        0,
        ...[a, b].filter(Boolean).map((n) => textHeight(n.label, size, column - 1.15 * size)),
      )
      const citation = statement
        ? textHeight((bridge.verified && bridge.statement) || statement.label, main, W - 1.15 * main) + pad
        : 0
      const label = Math.min(size * 0.92, (portrait ? W : 0.67 * W) / (spanLength(bridge.label) + 2))
      if (label < 12) continue
      const bar = label * 2.16
      const remaining =
        height - citation - bar - pad * 2 - (caseH + (a || b ? support + pad : 0)) * (portrait ? 2 : 1)
      const artSpace = (remaining - pad) / (portrait ? 2 : 1)
      const art = bridge.verified && artSpace >= 54 ? Math.min(column * 0.39, h * 0.235, artSpace) : 0
      let y = 0
      if (statement) {
        push(statement, 'statement', 0, y, W, citation, main)
        y += citation + pad
      }
      const add = (hub, note, x) => {
        push(hub, 'heading', x, y, column, caseH + art, head)
        boxes.at(-1).drawing = art
        push(note, 'support', x, y + caseH + art + pad * 0.5, column, support, size)
        return caseH + art + (note ? pad * 0.5 + support : 0)
      }
      if (portrait) y += add(left, a, 0) + pad * 0.6
      const caption = { x: 0, y: y + bar / 2, w: W, h: bar, font: label }
      y += bar + pad * 0.6
      if (portrait) y += add(right, b, 0)
      else y += Math.max(add(left, a, -W * 0.263), add(right, b, W * 0.263))
      if (y > height) continue
      for (const box of [...boxes, caption]) box.y += Math.max(28, h * 0.038) - y / 2
      return {
        boxes,
        mode: bridge.verified ? 'relation' : 'pair',
        caption,
        view: frameView(enclose([left, right, active, ...[a, b].filter(Boolean)]), w, h, 0.79, 1.65),
      }
    }
  }
  return null
}
function applyBridge(layer, plan, lens, cam, scale) {
  if (!lens && layer.dataset.bridge == null) return
  if (lens) layer.dataset.bridge = ''
  else delete layer.dataset.bridge
  if (lens) layer.dataset.lens = lens.mode || 'return'
  else delete layer.dataset.lens
  if (lens?.edges) drawAtlas(layer, lens, cam, scale)
  const place = (el, box) => {
    if (!box) {
      el.removeAttribute('data-pair')
      el.removeAttribute('data-tier')
      el.removeAttribute('data-index-count')
      el.removeAttribute('data-speaking')
      el.removeAttribute('data-route')
      return
    }
    el.dataset.pair = box.role || 'caption'
    el.toggleAttribute('data-speaking', !!box.current)
    if (box.ordinal) el.dataset.route = box.ordinal
    else el.removeAttribute('data-route')
    if (box.tier) el.dataset.tier = box.tier
    else el.removeAttribute('data-tier')
    if (box.meta) el.setAttribute('data-index-count', box.meta)
    else el.removeAttribute('data-index-count')
    const style = el.style
    for (const [key, px] of Object.entries({
      x: cam.x + (box.x - box.w / 2) / scale,
      y: cam.y + (box.y - box.h / 2) / scale,
      w: box.w,
      h: box.h,
      font: box.font,
      drawing: box.drawing || 0,
    }))
      style.setProperty('--pair-' + key, px + 'px')
  }
  const slots = new Map(lens?.boxes.map((b) => [b.id, b]))
  if (lens) {
    plan.states.clear()
    plan.captions.clear()
    for (const id of slots.keys()) plan.states.set(id, 'detail')
  }
  for (const el of layer.querySelectorAll('.field-node')) place(el, slots.get(el.dataset.id))
  const caption = layer.querySelector('.field-bridge')
  if (caption) {
    place(caption, lens?.caption)
    if (lens?.caption)
      caption.toggleAttribute(
        'data-stacked',
        layer.parentElement.clientWidth < layer.parentElement.clientHeight * 0.88,
      )
  }
}
// Prefer the whole paragraph on a projector. On a phone, or when a section
// has grown past the reading distance, resolve the smallest relevant pair.
function composedView(world, focus, w, h, automatic) {
  const owner = world.byId.get(focus.owner)
  const family = world.nodes.filter((n) => n.owner === focus.owner)
  const margin = automatic && w > h ? 0.76 : focus.arc && w <= h ? 0.92 : 0.86
  const fit = (items, limit = 2.02) => {
    const view = frameView(enclose(items), w, h, margin, limit)
    if (automatic && w > h) view.y -= (h * 0.024) / continuousScale(view, w, h)
    return view
  }
  if (focus === owner) {
    const all = fit(family)
    if (!owner.arc || readable(owner, all, w, h)) return all
    const sections = family.filter((n) => n.kind === 'group')
    const front = sections.filter((n) => n.y <= Math.min(...sections.map((g) => g.y)) + 10)
    const context = [owner, ...front]
    return context.every((n) => readable(n, fit(context), w, h)) ? fit(context) : fit([owner])
  }
  const semantic = world.wires
    .filter((e) => e.kind !== 'reference' && e.kind !== 'local' && (e.from === focus.id || e.to === focus.id))
    .map((e) => world.byId.get(e.from === focus.id ? e.to : e.from))
  const group = focus.inside && world.byId.get(focus.inside)
  const row = family.filter((n) => n.kind === 'note' && (group ? n.inside === group.id : n.row === focus.row))
  const whole = fit(family)
  const enough = (list, view) => list.every((n) => readable(n, view, w, h))
  if (focus.arc && group) {
    const groupFrame = fit([group, ...row])
    if (enough([group, ...row], groupFrame)) return groupFrame
    const pair = row.filter((n) => n.row === focus.row)
    const pairFrame = fit(pair, w > h ? 2.25 : 5.5)
    if (pair.length && enough(pair, pairFrame)) return pairFrame
  }
  // Keep an explicit cross-topic explanation together whenever it fits.
  const cross = semantic.find((n) => n.owner !== owner.id)
  if (cross && automatic) {
    const both = fit([...family, ...world.nodes.filter((n) => n.owner === cross.owner)])
    if (enough([focus, cross], both)) return both
  }
  if (automatic && enough([focus, ...row], whole)) return whole
  for (const set of [
    ...(group
      ? [
          [group, ...row],
          [group, focus],
        ]
      : []),
    ...(semantic.length
      ? [
          [owner, focus, semantic[0]],
          [focus, semantic[0]],
        ]
      : []),
    ...(automatic ? [[owner, ...row], row] : []),
    [owner, focus],
  ]) {
    if (!set.includes(focus)) continue
    const result = fit(set, automatic ? 2.25 : 2.7)
    if (enough(set, result)) return result
  }
  return fit([focus], w > h ? 2.85 : 5.5)
}
// Score crops, not templates. A legible nearby explanation or a core is
// usually worth more than another distant detail. Never crop the target.
export function fieldFocus(world, id, w, h, automatic = false) {
  const focus = world.byId.get(id)
  const global = frameView(world.extent, w, h, 0.94, 1.65)
  const modern = world.engineVersion === 2
  if (modern && focus?.composition) return composedView(world, focus, w, h, automatic)
  if (
    !focus ||
    (automatic && global.k >= 1.07 && world.nodes.length <= 18 && (!modern || readable(focus, global, w, h)))
  )
    return global
  if (modern && focus.collection)
    return frameView(
      enclose(
        world.nodes.filter((n) => n.owner === focus.id),
        36,
      ),
      w,
      h,
      0.9,
      1.7,
    )
  const companions = automatic ? world.companions || [] : []
  const related = new Set([focus.owner, focus.inside, ...companions])
  for (const e of world.wires) {
    if (e.terminus) continue
    if (e.from === id) related.add(e.to)
    if (e.to === id) related.add(e.from)
  }
  const near = world.nodes
    .filter((n) => n !== focus && (n.owner === focus.owner || related.has(n.id)))
    .sort(
      (a, b) =>
        Number(companions.includes(b.id)) - Number(companions.includes(a.id)) ||
        Number(related.has(b.id)) - Number(related.has(a.id)) ||
        Math.hypot(a.x - focus.x, a.y - focus.y) - Math.hypot(b.x - focus.x, b.y - focus.y),
    )
    .slice(0, 12)
  const cluster = focus.kind === 'core' || focus.kind === 'group'
  const vertical = Math.min(1.7, Math.max(1, h / w))
  const limit = vertical * (cluster ? 2.12 : automatic ? 1.84 : 2.72)
  const canRead = modern && readable(focus, frameView(focus, w, h, cluster ? 0.85 : 0.8, limit), w, h)
  const options = [[focus]]
  for (const n of near) {
    options.push([focus, n])
    if (focus.owner !== focus.id) options.push([focus, n, world.byId.get(focus.owner)])
  }
  for (let j = 2; j <= near.length; j++) options.push([focus, ...near.slice(0, j + 1)])
  let best,
    top = -Infinity
  for (const set of options) {
    const area = enclose(set)
    const v = frameView(area, w, h, cluster ? 0.85 : 0.8, limit)
    if (!insideFrame(focus, v, w, h) || (canRead && !readable(focus, v, w, h))) continue
    const visible = near.filter((n) => insideFrame(n, v, w, h, 0.965))
    let score = Math.log(v.k) * 2.4
    for (const n of visible) {
      if (companions.includes(n.id)) score += 3
      if (n.id === focus.owner) score += 2.5
      else if (n.id === focus.inside) score += 1.45
      else if (n.owner === focus.owner) score += cluster ? 0.89 : 0.23
      else if (related.has(n.id)) score += 0.48
    }
    score -= Math.hypot(((focus.x - v.x) * v.k) / 1920, ((focus.y - v.y) * v.k) / 1080) * 1.8
    // Measure readability at the projected resolution. A portrait phone
    // needs a different crop from a 16:9 projector.
    const targetSize = Math.min(36, Math.max(19, w / 51))
    const pixels = continuousScale(v, w, h) * (focus.font || 30)
    score -= Math.max(0, 1.1 - v.k) * 20 + Math.max(0, targetSize - pixels) * 0.51
    if (score > top) {
      top = score
      best = v
    }
  }
  return best || global
}
export function resolveFieldView(world, requested, w, h, last) {
  requested = validateFieldView(world, requested)
  if (requested?.anchor && world.engineVersion === 2) return anchorView(world, requested.anchor, w, h)
  if (requested?.region) return frameView(requested.region, w, h, 0.96, 12)
  if (requested?.fit) return frameView(world.extent, w, h, 0.95, 1.65)
  if (requested?.focusId && world.byId.has(requested.focusId))
    return fieldFocus(world, requested.focusId, w, h)
  if (requested && [requested.x, requested.y, requested.k].every(Number.isFinite) && requested.k > 0)
    return requested
  const bridge = !requested && (bridgeReading(world, w, h) || arcReading(world, w, h))
  if (bridge) return bridge.view
  const point = world.byId.get(world.activeId)
  if (point?.collection || point?.composition) return fieldFocus(world, world.activeId, w, h, true)
  if (
    !requested &&
    last &&
    point &&
    last.k >= 1.1 &&
    last.k <= 2.1 &&
    insideFrame(point, last, w, h, world.engineVersion === 2 ? 0.9 : 0.78) &&
    (world.engineVersion !== 2 ||
      (readable(point, last, w, h) &&
        world.companions.every((id) => insideFrame(world.byId.get(id), last, w, h))))
  )
    return last
  if (world.excerpts && point && world.nodes.length > 5) {
    // Leave room for the next line. Stay until a line actually approaches
    // the safe edge. Automatic crops still guarantee visible foreground text.
    const group = world.nodes.filter((n) => n.owner === point.owner)
    const compact = frameView(enclose(group), w, h, 0.82, w > h ? 1.18 : 2.15)
    if (insideFrame(point, compact, w, h) && (world.engineVersion !== 2 || readable(point, compact, w, h)))
      return compact
  }
  return fieldFocus(world, world.activeId, w, h, true)
}

export function selectedFieldId(world, requested) {
  const view = validateFieldView(world, requested)
  const id = view?.anchor?.primaryId || view?.focusId || (!view && world.activeId)
  return world.byId.has(id) ? id : null
}

// On a distant return pull back far enough to see where the two sections
// live in relation to each other, then move into the destination paragraph.
export function sceneFlight(from, to, t, w, h) {
  if (t <= 0) return from
  if (t >= 1) return to
  const start = fieldViewport(from, w, h),
    end = fieldViewport(to, w, h)
  if (
    Math.abs(from.x - to.x) < (start.w + end.w) * 0.47 &&
    Math.abs(from.y - to.y) < (start.h + end.h) * 0.47
  )
    return interpolateCamera(from, to, t)
  const joint = frameView(enclose([start, end]), w, h, 0.93)
  // Translate in proportion to the visible world width. Moving by a full
  // screen while still zoomed in makes distant text race across the room.
  const a = t < 0.5 ? from : to
  const progress = t < 0.5 ? 2 * t : 2 * (1 - t)
  const k = interpolateCamera(a, joint, progress, false).k
  const f = (1 / k - 1 / a.k) / (1 / joint.k - 1 / a.k)
  return { x: a.x + (joint.x - a.x) * f, y: a.y + (joint.y - a.y) * f, k }
}

function directionCue(world, mode, cam, w, h) {
  const away = (mode?.anchor?.ids || [])
    .map((id) => world.byId.get(id))
    .filter((n) => !insideFrame(n, cam, w, h, 1))
  if (!away.length) return ''
  const angle = Math.atan2(away[0].y - cam.y, away[0].x - cam.x)
  const direction = '→↘↓↙←↖↑↗'[(Math.round(angle / (Math.PI / 4)) + 8) % 8]
  return direction + ' ' + away[0].label + (away.length > 1 ? ' · 共 ' + away.length + ' 项在画面外' : '')
}

export function fieldController(
  root,
  layer,
  selection,
  { interactive, onChange, onSelect, onFocus, onAudio, onSettled, onDirection, overviewLayout },
) {
  let world,
    cam,
    source,
    target,
    mode = null,
    motion = true,
    raf = 0,
    start = 0,
    duration = 0
  let selecting = false,
    drag = null,
    w = 0,
    h = 0,
    gesture = false
  let lastTap = '',
    hitId = '',
    reading,
    settling = 0,
    choice,
    lastDirection = ''
  const stack = []
  function renderDetails(k, settled) {
    const focusId = selectedFieldId(world, mode)
    const next = readingLevel(k, w, h, reading, mode?.fit)
    if (!settled && reading === next && next === 'detail' && !world.byId.get(focusId)?.composition) return
    reading = next
    const plan = readingPlan(world, cam, k, w, h, reading, focusId, new Set(mode?.anchor?.ids))
    const focus = world.byId.get(focusId)
    const owner = focus && world.byId.get(focus.owner)
    const auto = !mode && focus?.composition && owner
    layer.dataset.context = auto && !insideFrame(owner, cam, w, h, 0.98) ? 'remote' : 'near'
    // A crop can cut through the neighbouring chapter. Preserve its real
    // location but never leave half a sentence looking like a new claim.
    if (auto && settled) {
      const reserve =
        layer.dataset.context === 'remote' || world.nodes.some((n) => n.priority)
          ? Math.min(h * 0.13, Math.max(55, h * 0.1))
          : 0
      for (const id of plan.states.keys()) {
        const node = world.byId.get(id)
        if (
          focus.arc &&
          focus.inside &&
          node.owner === focus.owner &&
          node.inside !== focus.inside &&
          node !== owner
        ) {
          plan.states.delete(id)
          continue
        }
        const top = h / 2 + (node.y - node.h / 2 - cam.y) * k
        if (id !== focusId && (top < reserve || !insideFrame(node, cam, w, h, 0.99))) plan.states.delete(id)
      }
      for (const index of plan.captions) {
        const edge = world.wires[index]
        if (!plan.states.has(edge.from) || !plan.states.has(edge.to)) plan.captions.delete(index)
      }
    }
    const lens =
      settled && !selecting
        ? mode?.fit
          // Optional presenter layout, never a function deserialized from the public graph.
          ? overviewLayout?.(world, w, h, mode) ?? atlasReading(world, w, h)
          : !mode
            ? bridgeReading(world, w, h) ||
              arcReading(world, w, h) ||
              sectionReading(world, w, h) ||
              exchangeReading(world, w, h)
            : mode.focusId
              ? directoryReading(world, mode.focusId, w, h)
              : null
        : null
    applyBridge(layer, plan, lens, cam, k)
    if (lens) layer.dataset.context = 'pair'
    if (settled && auto && focus.arc && focus.inside && !lens) layer.dataset.section = ''
    else delete layer.dataset.section
    // Don't leave a detached line between two notes that fell outside a
    // local reading crop. The route remains available on the overview.
    if (settled && layer.dataset.section != null) {
      for (const group of layer.querySelectorAll('[data-path]')) {
        const edge = world.wires[Number(group.dataset.path)]
        group.toggleAttribute('data-trimmed', !plan.states.has(edge.from) || !plan.states.has(edge.to))
      }
    }
    applyReading(layer, plan, reading, k)
    if (!settled) return
    const direction = directionCue(world, mode, cam, w, h)
    if (direction !== lastDirection) onDirection?.(direction)
    lastDirection = direction
    if (!onSettled || selecting) return
    const visibleIds = [...plan.states]
      .filter(([, state]) => state !== 'mark' && state !== 'pin')
      .map(([id]) => id)
    // A pending camera or newer revision cancels this callback. No stale
    // image requests for every intermediate frame of a flight across the map.
    settling = requestAnimationFrame(() =>
      onSettled({ visibleIds, focusId, width: w, height: h, view: cam, mode, graphRevision: world.revision }),
    )
  }
  function paint(now) {
    raf = 0
    const f = duration ? Math.min(1, (now - start) / duration) : 1
    cam =
      f >= 1
        ? target
        : world.engineVersion === 2 && !mode
          ? sceneFlight(source, target, Math.max(0, f), w, h)
          : interpolateCamera(source, target, Math.max(0, f))
    const k = continuousScale(cam, w, h)
    const x = w / 2 - cam.x * k,
      y = h / 2 - cam.y * k
    layer.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + k + ')'
    const reduced = world.engineVersion !== 2 && world.nodes.length > 22 && k < 0.42
    layer.classList.toggle('field-overview', reduced)
    if (world.engineVersion === 2) renderDetails(k, f >= 1)
    const step = 42 * k * 2 ** Math.floor(Math.log2(1 / k))
    root.style.backgroundPosition = x + 'px ' + y + 'px'
    root.style.backgroundSize = step + 'px ' + step + 'px'
    if (f < 1) raf = requestAnimationFrame(paint)
  }
  function go(to, animated = true) {
    cancelAnimationFrame(raf)
    cancelAnimationFrame(settling)
    start = performance.now()
    target = to
    source = cam || target
    const d = Math.hypot(source.x - to.x, source.y - to.y)
    const moved = d > 0.05 || Math.abs(source.k - to.k) > 0.0001
    const active = world?.byId.get(world.activeId)
    const explicitReturn = !mode && (active?.collection || active?.revisit)
    duration =
      motion && animated && cam && moved && !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? Math.min(
            explicitReturn ? 880 : world.engineVersion === 2 ? 1100 : 1350,
            (world.engineVersion === 2 ? 310 : 490) + d * 0.38 + Math.abs(Math.log(to.k / source.k)) * 160,
          )
        : 0
    paint(start)
  }
  function stopSelect(resume = true) {
    selecting = false
    drag = null
    selection.hidden = true
    root.classList.remove('weaving-box')
    onSelect(false)
    if (resume && world?.engineVersion === 2) go(resolveFieldView(world, mode, w, h))
  }
  function remember() {
    const view =
      mode ||
      (world.engineVersion === 2 && world.byId.has(world.activeId) ? { focusId: world.activeId } : { ...cam })
    stack.push({ view, choice })
    if (stack.length > 32) stack.shift()
  }
  function commit(next, animate = true, save = false, savedChoice) {
    if (!world) return
    if (save) remember()
    const preferred = mode?.anchor?.primaryId || mode?.focusId
    mode = validateFieldView(world, next)
    choice =
      world.engineVersion === 2 && mode?.region
        ? savedChoice !== undefined
          ? savedChoice
          : anchorForRegion(world, mode.region, preferred)
        : undefined
    gesture = false
    if (selecting) stopSelect(false)
    const to = resolveFieldView(world, mode, w, h)
    go(to, animate)
    onChange(mode)
  }
  function back() {
    if (selecting) {
      stopSelect()
      return true
    }
    if (!stack.length && (!mode || mode.fit)) return false
    const last = stack.pop()
    commit(last?.view || { fit: true }, true, false, last?.choice)
    return true
  }
  function followContent(id) {
    const anchor = mode?.anchor || choice
    if (!anchor) return false
    const next = anchor.ids.includes(id) ? { ...anchor, primaryId: id } : anchor
    commit({ anchor: next }, true, true)
    return true
  }
  function fixRegion() {
    if (!mode?.anchor) return false
    const region = fieldViewport(cam, w, h)
    region.w *= 0.96
    region.h *= 0.96
    commit({ region }, false, true, mode.anchor)
    return true
  }
  function focus(id, play = false) {
    if (!world?.byId.has(id)) return
    if (play && world.engineVersion === 2) {
      onAudio?.(id)
      return
    }
    if (
      choice?.ids.includes(id) ||
      (mode?.anchor && mode.anchor.primaryId !== id && mode.anchor.ids.includes(id))
    ) {
      followContent(id)
      onFocus?.(id)
      return
    }
    if (mode?.focusId !== id) commit({ focusId: id }, true, true)
    onFocus?.(id)
    if (play) onAudio?.(id)
  }
  function change(v) {
    if (!gesture) remember()
    commit(v, false)
    gesture = true
  }
  function tap(pt) {
    const hit =
      world.byId.get(hitId) ||
      world.nodes.findLast((n) => Math.abs(n.x - pt.x) <= n.w / 2 && Math.abs(n.y - pt.y) <= n.h / 2)
    if (hit) focus(hit.id, lastTap === hit.id)
    lastTap = ''
    hitId = ''
  }
  function resize() {
    if (w === root.clientWidth && h === root.clientHeight) return
    w = root.clientWidth
    h = root.clientHeight
    if (world && w && h) go(resolveFieldView(world, mode, w, h), false)
  }
  const observe = new ResizeObserver(resize)
  observe.observe(root)
  resize()
  const xy = (e) => {
    const r = root.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const worldPoint = (q) => ({
    x: cam.x + (q.x - w / 2) / continuousScale(cam, w, h),
    y: cam.y + (q.y - h / 2) / continuousScale(cam, w, h),
  })
  function begin() {
    if (!interactive) return
    selecting = true
    cancelAnimationFrame(settling)
    if (world?.engineVersion === 2) cancelAnimationFrame(raf)
    root.classList.add('weaving-box')
    onSelect(true)
    if (cam && layer.dataset.bridge != null) renderDetails(continuousScale(cam, w, h), true)
  }
  function capture(e) {
    if (e.type === 'pointerdown' && !selecting) {
      const guide = e.target.closest('[data-guide]')
      if (guide) {
        e.stopImmediatePropagation()
        return
      }
    }
    if (e.type === 'pointerdown' && !drag) {
      gesture = false
      hitId = e.target.closest('.field-node')?.dataset.id || ''
      lastTap = e.target.closest('[data-sound]')?.dataset.sound || ''
      if (!selecting && !e.shiftKey) return
      if (e.button > 0 || !cam) return
      begin()
      cancelAnimationFrame(raf)
      drag = { point: xy(e), pointer: e.pointerId }
      root.setPointerCapture(e.pointerId)
    }
    if (!drag) return
    e.stopImmediatePropagation()
    if (e.pointerId !== drag.pointer) return
    e.preventDefault()
    if (e.type === 'pointermove') {
      const v = frameBox(drag.point, xy(e))
      selection.hidden = false
      Object.assign(selection.style, {
        left: v.x - v.w / 2 + 'px',
        top: v.y - v.h / 2 + 'px',
        width: v.w + 'px',
        height: v.h + 'px',
      })
    }
    if (e.type === 'pointerup') {
      const a = drag.point,
        b = xy(e)
      const region = frameBox(worldPoint(a), worldPoint(b))
      if (Math.abs(a.x - b.x) > 12 && Math.abs(a.y - b.y) > 12) commit({ region }, true, true)
      else stopSelect()
    } else if (e.type === 'pointercancel' || e.type === 'lostpointercapture') stopSelect()
  }
  function wheel(e) {
    if (selecting) {
      e.stopImmediatePropagation()
      e.preventDefault()
    }
  }
  const names = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']
  if (interactive) {
    for (const n of names) root.addEventListener(n, capture, true)
    root.addEventListener('wheel', wheel, { passive: false, capture: true })
  }
  const detach = interactive ? bindContinuousGestures(root, () => cam, change, tap) : null
  return {
    update(next, view, animated) {
      motion = animated !== false
      const changed = world !== next
      const own = interactive && mode === view
      if (!changed && own) return
      const last = world,
        oldMode = mode
      world = next
      const modern = world.engineVersion === 2
      if (last?.engineVersion !== world.engineVersion || world.revision < last?.revision) {
        stack.length = 0
        reading = undefined
        choice = undefined
        if (lastDirection) onDirection?.('')
        lastDirection = ''
      }
      mode = validateFieldView(world, view)
      if (modern) {
        // Clean every saved target now: an ID later reused in a different
        // context must not revive a withdrawn selection through Escape.
        const clean = (anchor) => anchor && (validateFieldView(world, { anchor }).anchor || null)
        if (changed) {
          for (const entry of stack) {
            entry.view = validateFieldView(world, entry.view)
            entry.choice = clean(entry.choice)
          }
          if (lastDirection) onDirection?.('')
          lastDirection = ''
        }
        choice = !mode?.region
          ? undefined
          : choice !== undefined && oldMode?.region === mode.region
            ? clean(choice)
            : anchorForRegion(world, mode.region)
        if (interactive && mode !== view) onChange(mode)
        if (selecting && cam) {
          go(cam, false)
          return
        }
      }
      if (!w || !h) return
      const following = changed && oldMode === null && mode === null && last
      const v = resolveFieldView(world, mode, w, h, following ? target : null)
      if (!changed && mode === oldMode) return
      // Unrelated speech events can arrive many times in one flight. Keep
      // travelling on the original clock if the actual destination is stable.
      if (following && raf && target && v.x === target.x && v.y === target.y && v.k === target.k && motion)
        return
      const withdrawn = modern && mode !== view && mode?.fit
      // Re-project settled overview labels in place. Animating the world
      // camera first would flash all hidden, tiny notes on every revision.
      const sameMap = modern && mode?.fit && oldMode?.fit && layer.dataset.lens === 'atlas'
      go(
        v,
        !!last &&
          !withdrawn &&
          !sameMap &&
          (!mode || !!(mode.fit || mode.region || mode.focusId || mode.anchor)),
      )
    },
    zoom(factor) {
      change(zoomContinuous(cam, w, h, { x: w / 2, y: h / 2 }, factor))
    },
    select() {
      if (selecting) stopSelect()
      else begin()
    },
    fit() {
      if (world.engineVersion !== 2) stack.length = 0
      commit({ fit: true }, true, world.engineVersion === 2 && !mode?.fit)
    },
    follow() {
      stack.length = 0
      commit(null)
    },
    back,
    focus,
    followContent,
    fixRegion,
    get current() {
      return { world, view: cam, mode, selecting, choice, reading }
    },
    destroy() {
      detach?.()
      observe.disconnect()
      cancelAnimationFrame(raf)
      cancelAnimationFrame(settling)
      for (const n of names) root.removeEventListener(n, capture, true)
      root.removeEventListener('wheel', wheel, true)
    },
  }
}
