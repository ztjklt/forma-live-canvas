export const directional = new Set([
  'application',
  'input',
  'defines',
  'progress',
  'purpose',
  'contains',
  'example',
  'support',
  'rebut',
  'condition',
  'cause',
  'sequence',
])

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
function lanes(a, b, axis, clearance = 56) {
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
    paths.push(route(u, v, (sign < 0 ? Math.min : Math.max)(u[axis], v[axis]) + sign * clearance))
  }
  return paths
}
// Two orthogonal one-elbow alternatives allow the second connector to
// avoid a central crossing without changing either point's position.
function elbows(a, b) {
  const paths = []
  for (const axis of ['x', 'y']) {
    const other = axis === 'x' ? 'y' : 'x'
    const s = port(a, axis, Math.sign(b[axis] - a[axis]) || 1)
    const e = port(b, other, Math.sign(a[other] - b[other]) || 1)
    if (
      (e[axis] - s[axis]) * Math.sign(b[axis] - a[axis]) < 44 ||
      (e[other] - s[other]) * Math.sign(b[other] - a[other]) < 44
    )
      continue
    paths.push([s, { ...s, [axis]: e[axis] }, e])
  }
  return paths
}
const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
function crossing(a, b, c, d) {
  if (
    Math.max(a.x, b.x) < Math.min(c.x, d.x) ||
    Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) ||
    Math.max(c.y, d.y) < Math.min(a.y, b.y)
  )
    return 0
  const first = turn(a, b, c),
    second = turn(a, b, d)
  if (!first && !second) {
    const axis = Math.abs(a.x - b.x) > Math.abs(a.y - b.y) ? 'x' : 'y'
    const extent =
      Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis])) -
      Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis]))
    return extent > 18 ? Math.min(1900, extent * 2 + 300) : 0
  }
  return first * second < 0 && turn(c, d, a) * turn(c, d, b) < 0 ? 850 : 0
}
function freeCaption(points, label, boxes, labels, segmentsBefore = []) {
  const w = Array.from(label).length * 23 + 35,
    h = 42
  const segments = points
    .slice(1)
    .map((pt, i) => [points[i], pt])
    .sort(([s, e], [u, v]) => length(u, v) - length(s, e))
  for (const [s, e] of segments) {
    const fractions = [0.5, 0.36, 0.64, 0.22, 0.78]
    if (length(s, e) > 400) fractions.push(0.1, 0.9, 0.43, 0.57, 0.29, 0.71, 0.16, 0.84)
    for (const t of fractions) {
      const slot = { ...lerp(s, e, t), w, h }
      const r = box(slot, 6)
      if (
        !boxes.some((b) => overlap(b, r)) &&
        !labels.some((l) => overlap(l, r)) &&
        !segmentsBefore.some(([u, v]) => hits(u, v, r))
      )
        return slot
    }
  }
  return null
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
    // The nearest corridors can be occupied by a crossing relation even
    // when no text boxes block them. Also test the two outside corridors.
    let left = Infinity,
      right = -Infinity
    for (const q of channels) {
      left = Math.min(left, q)
      right = Math.max(right, q)
    }
    for (const d of [-1, 1])
      for (const f of [-1, 1]) {
        const s = port(a, axis, d),
          e = port(b, axis, f)
        const offset = axis === 'x' ? 44 : 18
        const u = { ...s, [axis]: s[axis] + d * offset },
          v = { ...e, [axis]: e[axis] + f * offset }
        let count = 0
        for (const t of sorted) {
          if (count >= 2 && t !== left && t !== right) continue
          const j = { ...u, [other]: t },
            k = { ...v, [other]: t }
          if (boxes.some((r) => hits(j, k, r) || hits(u, j, r) || hits(k, v, r))) continue
          paths.push([s, u, j, k, v, e])
          count++
        }
      }
  }
  return paths
}
// Use the clear space between generations for a smooth, shared fan. The
// points are also used to reserve space for captions, fit and export. The
// phone receives only boxes and IDs, so it can infer the same direct route
// or fall back to the obstacle router for staggered and compact excerpts.
function treeBranch(a, b, boxes) {
  const axis = b.treeAxis || (Math.abs(a.x - b.x) > (a.w + b.w) / 2 ? 'x' : 'y')
  const sign = Math.sign(b[axis] - a[axis]) || 1
  const s = port(a, axis, sign)
  const e = port(b, axis, -sign)
  if ((e[axis] - s[axis]) * sign < 10) return
  if (b.treeBypass) {
    // Arrive from the empty lane above/below the row, never through its
    // nearer sibling. The two cards are siblings even with no logical edge.
    const end = port(b, 'y', b.y < a.y ? -1 : 1)
    const x = s.x + sign * 58
    const y = end.y + (b.y < a.y ? -35 : 35)
    const points = [s, p(x, s.y), p(x, y), p(end.x, y), end]
    return { d: rounded(points), points }
  }
  const mid = (s[axis] + e[axis]) / 2
  const u = { ...s, [axis]: mid }
  const v = { ...e, [axis]: mid }
  if (!b.treeAxis) {
    const frame = { l: Math.min(s.x,e.x), r: Math.max(s.x,e.x), t: Math.min(s.y,e.y), b: Math.max(s.y,e.y) }
    if (boxes.some((r) => r.id !== a.id && r.id !== b.id && overlap(frame, r))) return
  }
  const points = [s]
  if (s.x !== e.x && s.y !== e.y) {
    for (let i = 1; i < 8; i++) {
      const t = i / 8
      const left = lerp(s, u, t), center = lerp(u, v, t), right = lerp(v, e, t)
      points.push(lerp(lerp(left, center, t), lerp(center, right, t), t))
    }
  }
  points.push(e)
  return { d: 'M' + xy(s) + ' C' + xy(u) + ' ' + xy(v) + ' ' + xy(e), points }
}

export function routeConnections(links, nodes, byId) {
  const boxes = nodes.map((n) => ({ ...box(n, 8), id: n.id }))
  const labels = []
  const paths = []
  // Keep captions clear of both structural branches and explicit arrows.
  const reserved = []
  for (const edge of links) {
    const a = byId.get(edge.from),
      b = byId.get(edge.to)
    const local = edge.kind === 'local'
    const semantic = !local && !edge.implicit && edge.kind !== 'reference'
    const tree = local || (edge.kind === 'reference' && b.linkTo === a.id)
    const branch = tree && treeBranch(a, b, boxes)
    let d, points
    if (branch) {
      d = branch.d
      points = branch.points
    } else {
      // Adjacent panels may have only 36 units between them. Leave a side
      // lane wide enough to label a progression, objection or condition.
      const labelled = edge.label && (a.panel || b.panel)
      const clearance = labelled ? 38 + Array.from(edge.label).length * 12 : 56
      const candidates = [...lanes(a, b, 'x', clearance), ...lanes(a, b, 'y')]
      if (semantic) candidates.push(...elbows(a, b))
      // A long diagonal is allowed in the gap between facing cores only.
      if (a.kind === 'core' && b.kind === 'core' && a.side !== b.side) {
        const sign = Math.sign(b.x - a.x) || 1
        candidates.push([port(a, 'x', sign), port(b, 'x', -sign)])
      }
      let best = Infinity,
        tried = false,
        missingLabel = false,
        obstructed = false
      for (let j = 0; j <= candidates.length; j++) {
        if (j === candidates.length) {
          if ((best < 1e5 && !missingLabel && (!obstructed || nodes.length > 100)) || tried) break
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
        let cost = (path.length - 2) * 30,
          conflicts = 0
        if (edge.label && path.length === 2 && length(...path) < 80) cost += 210
        for (let i = 1; i < path.length; i++) {
          const s = path[i - 1],
            e = path[i]
          cost += length(s, e)
          for (const r of boxes) {
            if ((r.id === a.id && i === 1) || (r.id === b.id && i === path.length - 1)) continue
            if (hits(s, e, r)) cost += 1e5
          }
          for (const l of labels) if (hits(s, e, l)) conflicts += 2000
          if (semantic && cost < best) {
            for (const [u, v] of reserved) {
              conflicts += crossing(s, e, u, v)
              if (cost + conflicts >= best) break
            }
          }
          if (cost + conflicts >= best) break
        }
        cost += conflicts
        const unlabelled = edge.label && cost < best && !freeCaption(path, edge.label, boxes, labels, reserved)
        if (unlabelled) cost += 12000
        if (cost < best) {
          best = cost
          missingLabel = unlabelled
          obstructed = conflicts > 0
          points = path
        }
      }
      d = rounded(points)
    }
    const bounds = points.map((q) => ({ ...q, w: 5, h: 5 }))
    const caption = edge.label ? freeCaption(points, edge.label, boxes, labels, reserved) : null
    if (semantic || tree) for (let i = 1; i < points.length; i++) reserved.push([points[i - 1], points[i]])
    if (caption) {
      labels.push(box(caption, 6))
      bounds.push(caption)
    }
    paths.push({ ...edge, d, caption, bounds, points, index: a.index })
  }
  return paths
}
