// A connector owns its path and caption. Its endpoints always refer to real
// nodes in the world. Captions and alternative routes are allocated in order.
const p = (x, y) => ({ x, y })
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const lerp = (a, b, t) => p(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
const xy = ({ x, y }) => Math.round(x) + ' ' + Math.round(y)
function box(n, extra = 0) {
  return {
    l: n.x - n.w / 2 - extra,
    r: n.x + n.w / 2 + extra,
    t: n.y - n.h / 2 - extra,
    b: n.y + n.h / 2 + extra,
  }
}
function hits(a, b, r) {
  let lo = 0,
    hi = 1
  if (
    Math.max(a.x, b.x) < r.l ||
    Math.min(a.x, b.x) > r.r ||
    Math.max(a.y, b.y) < r.t ||
    Math.min(a.y, b.y) > r.b
  )
    return false
  for (const [u, v, min, max] of [
    [a.x, b.x, r.l, r.r],
    [a.y, b.y, r.t, r.b],
  ]) {
    const d = v - u
    if (!d) {
      if (u < min || u > max) return false
      continue
    }
    const t = (min - u) / d,
      s = (max - u) / d
    lo = Math.max(lo, Math.min(t, s))
    hi = Math.min(hi, Math.max(t, s))
    if (lo > hi) return false
  }
  return true
}
const overlap = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t
function rounded(points) {
  let d = 'M' + xy(points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1]
    const r = Math.min(34, length(a, b) * 0.38, length(b, c) * 0.38)
    d += ' L' + xy(lerp(b, a, r / length(a, b))) + ' Q' + xy(b) + ' ' + xy(lerp(b, c, r / length(b, c)))
  }
  return d + ' L' + xy(points.at(-1))
}
function port(n, axis, direction) {
  return axis === 'x' ? p(n.x + (direction * n.w) / 2, n.y) : p(n.x, n.y + (direction * n.h) / 2)
}
function lanes(a, b, axis) {
  const d = Math.sign(b[axis] - a[axis]) || 1
  const s = port(a, axis, d),
    e = port(b, axis, -d)
  const mid = (s[axis] + e[axis]) / 2
  const route = (start, end, v) => [start, { ...start, [axis]: v }, { ...end, [axis]: v }, end]
  const paths = []
  if ((e[axis] - s[axis]) * d > 14) {
    const offset = Math.min(50, Math.abs(e[axis] - s[axis]) / 2)
    paths.push(route(s, e, mid))
    if (offset === 50) paths.push(route(s, e, s[axis] + d * offset), route(s, e, e[axis] - d * offset))
  }
  for (const sign of [-1, 1]) {
    const u = port(a, axis, sign),
      v = port(b, axis, sign)
    paths.push(route(u, v, (sign < 0 ? Math.min : Math.max)(u[axis], v[axis]) + sign * 56))
  }
  return paths
}
// When both elbows are blocked, route out of each card's local lane
// before crossing rows. These are corridors in the actual layout and not a
// page-specific set of waypoints.
function detours(a, b, boxes) {
  const paths = []
  for (const axis of ['x', 'y']) {
    const other = axis === 'x' ? 'y' : 'x'
    const lo = other === 'y' ? 't' : 'l',
      hi = other === 'y' ? 'b' : 'r'
    const gap = other === 'y' ? 10 : 23
    const channels = new Set()
    for (const r of boxes) {
      if (r[hi] < Math.min(a[other], b[other]) - 500 || r[lo] > Math.max(a[other], b[other]) + 500) continue
      channels.add(r[lo] - gap)
      channels.add(r[hi] + gap)
    }
    const center = (a[other] + b[other]) / 2
    const sorted = [...channels].sort((u, v) => Math.abs(u - center) - Math.abs(v - center))
    for (const d of [-1, 1])
      for (const f of [-1, 1]) {
        const s = port(a, axis, d),
          e = port(b, axis, f)
        const offset = axis === 'x' ? 44 : 18
        const u = { ...s, [axis]: s[axis] + d * offset },
          v = { ...e, [axis]: e[axis] + f * offset }
        let count = 0
        for (const t of sorted) {
          const j = { ...u, [other]: t },
            k = { ...v, [other]: t }
          if (boxes.some((r) => hits(j, k, r) || hits(u, j, r) || hits(k, v, r))) continue
          paths.push([s, u, j, k, v, e])
          if (++count > 1) break
        }
      }
  }
  return paths
}
export function routeConnections(links, nodes, byId) {
  const boxes = nodes.map((n) => ({ ...box(n, 8), id: n.id }))
  const labels = []
  const paths = []
  for (const edge of links) {
    const a = byId.get(edge.from),
      b = byId.get(edge.to)
    const local = edge.kind === 'local'
    const outer = local && b.column === 0 && a.kind === 'core'
    let d, points
    if (edge.terminus) {
      const start = port(a, 'x', b.side)
      const end = port(edge.terminus, 'x', -b.side)
      points = [start, end]
      d = rounded(points)
    } else if (outer) {
      const s = port(a, 'x', b.side),
        e = port(b, 'x', -b.side)
      d =
        'M' +
        xy(s) +
        ' C' +
        xy(p(s.x + (e.x - s.x) * 0.5, s.y)) +
        ' ' +
        xy(p(e.x + (s.x - e.x) * 0.5, e.y)) +
        ' ' +
        xy(e)
      points = [s, e]
    } else {
      const candidates = [...lanes(a, b, 'x'), ...lanes(a, b, 'y')]
      // A long diagonal is allowed in the gap between facing cores only.
      if (a.kind === 'core' && b.kind === 'core' && a.side !== b.side) {
        const sign = Math.sign(b.x - a.x) || 1
        candidates.push([port(a, 'x', sign), port(b, 'x', -sign)])
      }
      let best = Infinity,
        tried = false
      for (let j = 0; j <= candidates.length; j++) {
        if (j === candidates.length) {
          if (best < 1e5 || tried) break
          tried = true
          candidates.push(...detours(a, b, boxes))
          if (j === candidates.length) break
        }
        let path = candidates[j]
        path = path.filter((q, i) => !i || length(q, path[i - 1]) > 1)
        path = path.filter((q, i) => {
          const u = path[i - 1],
            v = path[i + 1]
          if (!u || !v) return true
          return !((u.x === q.x && q.x === v.x) || (u.y === q.y && q.y === v.y))
        })
        if (path.length < 2) continue
        let cost = (path.length - 2) * 30
        if (edge.label && path.length === 2 && length(...path) < 80) cost += 210
        for (let i = 1; i < path.length; i++) {
          const s = path[i - 1],
            e = path[i]
          cost += length(s, e)
          for (const r of boxes) {
            if ((r.id === a.id && i === 1) || (r.id === b.id && i === path.length - 1)) continue
            if (hits(s, e, r)) cost += 1e5
          }
          for (const l of labels) if (hits(s, e, l)) cost += 2000
        }
        if (cost < best) {
          best = cost
          points = path
        }
      }
      d = rounded(points)
    }
    const bounds = points.map((q) => ({ ...q, w: 5, h: 5 }))
    let caption = null
    if (edge.label) {
      const w = Array.from(edge.label).length * 23 + 35,
        h = 42
      const segments = points
        .slice(1)
        .map((pt, i) => [points[i], pt])
        .sort(([s, e], [u, v]) => length(u, v) - length(s, e))
      choose: for (const [s, e] of segments) {
        for (const t of [0.5, 0.36, 0.64, 0.22, 0.78]) {
          const slot = { ...lerp(s, e, t), w, h }
          const r = box(slot, 6)
          if (boxes.some((b) => overlap(b, r)) || labels.some((l) => overlap(l, r))) continue
          caption = slot
          labels.push(r)
          bounds.push(slot)
          break choose
        }
      }
    }
    paths.push({ ...edge, d, caption, bounds, points, index: a.index })
  }
  return paths
}
