import { enclose, frameBox } from './fieldLayout.js'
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
// Score crops, not templates. A legible nearby explanation or a core is
// usually worth more than another distant detail. Never crop the target.
export function fieldFocus(world, id, w, h, automatic = false) {
  const focus = world.byId.get(id)
  const global = frameView(world.extent, w, h, 0.94, 1.65)
  if (!focus || (automatic && global.k >= 1.07 && world.nodes.length <= 18)) return global
  const related = new Set([focus.owner, focus.inside])
  for (const e of world.wires) {
    if (e.terminus) continue
    if (e.from === id) related.add(e.to)
    if (e.to === id) related.add(e.from)
  }
  const near = world.nodes
    .filter((n) => n !== focus && (n.owner === focus.owner || related.has(n.id)))
    .sort(
      (a, b) =>
        Number(related.has(b.id)) - Number(related.has(a.id)) ||
        Math.hypot(a.x - focus.x, a.y - focus.y) - Math.hypot(b.x - focus.x, b.y - focus.y),
    )
    .slice(0, 12)
  const cluster = focus.kind === 'core' || focus.kind === 'group'
  const vertical = Math.min(1.7, Math.max(1, h / w))
  const limit = vertical * (cluster ? 2.12 : automatic ? 1.84 : 2.72)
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
    if (!insideFrame(focus, v, w, h)) continue
    const visible = near.filter((n) => insideFrame(n, v, w, h, 0.965))
    let score = Math.log(v.k) * 2.4
    for (const n of visible) {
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
  if (requested?.region) return frameView(requested.region, w, h, 0.96, 12)
  if (requested?.fit) return frameView(world.extent, w, h, 0.95, 1.65)
  if (requested?.focusId && world.byId.has(requested.focusId))
    return fieldFocus(world, requested.focusId, w, h)
  if (requested && [requested.x, requested.y, requested.k].every(Number.isFinite) && requested.k > 0)
    return requested
  const point = world.byId.get(world.activeId)
  if (!requested && last && point && last.k >= 1.1 && last.k <= 2.1 && insideFrame(point, last, w, h, 0.78))
    return last
  if (world.excerpts && point && world.nodes.length > 5) {
    // Leave room for the next line. Stay until a line actually approaches
    // the safe edge. Automatic crops still guarantee visible foreground text.
    const group = world.nodes.filter((n) => n.owner === point.owner)
    const compact = frameView(enclose(group), w, h, 0.82, w > h ? 1.18 : 2.15)
    if (insideFrame(point, compact, w, h)) return compact
  }
  return fieldFocus(world, world.activeId, w, h, true)
}
export function fieldController(
  root,
  layer,
  selection,
  { interactive, onChange, onSelect, onFocus, onAudio },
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
    hitId = ''
  const stack = []
  function paint(now) {
    raf = 0
    const f = duration ? Math.min(1, (now - start) / duration) : 1
    cam = f >= 1 ? target : interpolateCamera(source, target, Math.max(0, f))
    const k = continuousScale(cam, w, h)
    const x = w / 2 - cam.x * k,
      y = h / 2 - cam.y * k
    layer.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + k + ')'
    const reduced = world.nodes.length > 22 && k < 0.42
    layer.classList.toggle('field-overview', reduced)
    const step = 42 * k * 2 ** Math.floor(Math.log2(1 / k))
    root.style.backgroundPosition = x + 'px ' + y + 'px'
    root.style.backgroundSize = step + 'px ' + step + 'px'
    if (f < 1) raf = requestAnimationFrame(paint)
  }
  function go(to, animated = true) {
    cancelAnimationFrame(raf)
    start = performance.now()
    target = to
    source = cam || target
    const d = Math.hypot(source.x - to.x, source.y - to.y)
    const moved = d > 0.05 || Math.abs(source.k - to.k) > 0.0001
    duration =
      motion && animated && cam && moved && !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? Math.min(1350, 490 + d * 0.38 + Math.abs(Math.log(to.k / source.k)) * 160)
        : 0
    paint(start)
  }
  function stopSelect() {
    selecting = false
    drag = null
    selection.hidden = true
    root.classList.remove('weaving-box')
    onSelect(false)
  }
  function commit(next, animate = true, save = false) {
    if (!world) return
    if (save) {
      stack.push(mode || { ...cam })
      if (stack.length > 32) stack.shift()
    }
    mode = next
    gesture = false
    if (selecting) stopSelect()
    const to = resolveFieldView(world, next, w, h)
    go(to, animate)
    onChange(next)
  }
  function back() {
    if (selecting) {
      stopSelect()
      return true
    }
    if (!stack.length && (!mode || mode.fit)) return false
    commit(stack.pop() || { fit: true })
    return true
  }
  function focus(id, play = false) {
    if (!world?.byId.has(id)) return
    if (mode?.focusId !== id) commit({ focusId: id }, true, true)
    onFocus?.(id)
    if (play) onAudio?.(id)
  }
  function change(v) {
    if (!gesture) {
      stack.push(mode || { ...cam })
      if (stack.length > 32) stack.shift()
    }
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
    root.classList.add('weaving-box')
    onSelect(true)
  }
  function capture(e) {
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
      stopSelect()
      if (Math.abs(a.x - b.x) > 12 && Math.abs(a.y - b.y) > 12) commit({ region }, true, true)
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
      mode = view
      if (!w || !h) return
      const following = changed && oldMode === null && mode === null && last
      const v = resolveFieldView(world, mode, w, h, following ? target : null)
      if (!changed && mode === oldMode) return
      go(v, !!last && (!mode || !!(mode.fit || mode.region || mode.focusId)))
    },
    zoom(factor) {
      change(zoomContinuous(cam, w, h, { x: w / 2, y: h / 2 }, factor))
    },
    select() {
      if (selecting) stopSelect()
      else begin()
    },
    fit() {
      stack.length = 0
      commit({ fit: true })
    },
    follow() {
      stack.length = 0
      commit(null)
    },
    back,
    focus,
    get current() {
      return { world, view: cam, mode, selecting }
    },
    destroy() {
      detach?.()
      observe.disconnect()
      cancelAnimationFrame(raf)
      for (const n of names) root.removeEventListener(n, capture, true)
      root.removeEventListener('wheel', wheel, true)
    },
  }
}
