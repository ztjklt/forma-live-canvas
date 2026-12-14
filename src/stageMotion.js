// Cards containing quantities get a low horizon and no moving disc: the
// scenery must never be mistaken for a point on a plot or a poll result.
export function inkSetting(kind) {
  if (['quote', 'question', 'idea'].includes(kind)) return 'words'
  if (['pair', 'illustration', 'debate', 'interview', 'contrast'].includes(kind)) return 'dialogue'
  return 'detail'
}

export function mapSetting({ detail, intro, stage, focus, manual }) {
  if (detail) return detail.series || detail.kind === 'chart' ? 'detail' : 'focus'
  if (intro) return 'focus'
  if (!stage) return 'work'
  return focus === 'root' || manual ? 'overview' : 'branch'
}

// In the overview ink spreads out from the title. A focused branch starts
// at its own heading, so the audience never waits for an off-screen stroke.
export function inkSequence(nodes, focus) {
  const beats = new Map()
  const branches = new Map()
  const leaves = new Map()
  for (const n of nodes) {
    if (n.kind === 'branch' && !n.parentId) branches.set(n.id, Math.min(branches.size, 4) * 55)
  }
  for (const n of nodes) {
    if (n.id === 'root' || (focus !== 'root' && n.group !== focus && n.id !== focus)) continue
    const main = branches.has(n.id)
    const order = leaves.get(n.group) || 0
    if (!main) leaves.set(n.group, order + 1)
    const pass =
      focus === 'root'
        ? (branches.get(main ? n.id : n.group) || 0) + (main ? 0 : 340 + Math.min(order, 3) * 58)
        : main
          ? 0
          : 95 + Math.min(order, 3) * 125
    beats.set(n.id, { pass, arrival: main && focus !== 'root' ? 0 : pass + 330 })
  }
  return beats
}

// Offset a cubic across its normal, not across the screen. Both ends retain
// the exact tangent of the original stroke. Leave narrow, multi-leg rails
// to the actual connector instead of cutting the corner between two cards.
export function filaments(d, main, phase = 0) {
  if (!/^M[^A-Z]+C[^A-Z]+$/.test(d)) return []
  const terms = d.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number)
  if (terms.length !== 8 || !terms.every(Number.isFinite)) return []
  const [x0, y0, x1, y1, x2, y2, x3, y3] = terms
  const distance = Math.hypot(x3 - x0, y3 - y0)
  if (distance < 22) return []
  const amplitude = Math.min(main ? 13 : 6, distance * 0.12)
  const count = main ? 5 : 3
  const strands = Array.from({ length: count * 2 }, () => 'M' + x0 + ' ' + y0)
  const steps = Math.min(50, Math.max(22, Math.ceil(distance / 6)))
  for (let j = 1; j < steps; j++) {
    const t = j / steps,
      s = 1 - t
    const x = s ** 3 * x0 + 3 * s * s * t * x1 + 3 * s * t * t * x2 + t ** 3 * x3
    const y = s ** 3 * y0 + 3 * s * s * t * y1 + 3 * s * t * t * y2 + t ** 3 * y3
    const dx = s * s * (x1 - x0) + 2 * s * t * (x2 - x1) + t * t * (x3 - x2)
    const dy = s * s * (y1 - y0) + 2 * s * t * (y2 - y1) + t * t * (y3 - y2)
    const envelope = (amplitude * Math.sin(Math.PI * t) ** 2) / Math.max(1, Math.hypot(dx, dy))
    for (let i = 0; i < strands.length; i++) {
      const v = (i < count ? i - count : i - count + 1) / count
      const offset = envelope * v * Math.sin(Math.PI * (2.7 * t - 0.23 + 0.23 * v + phase))
      strands[i] += 'L' + (x - dy * offset).toFixed(2) + ' ' + (y + dx * offset).toFixed(2)
    }
  }
  return strands.map((path) => path + 'L' + x3 + ' ' + y3)
}

// Heights are fractions of a fixed band. Interpolating in drawing space
// keeps the sun circular during a camera move and avoids resizing the canvas.
export const stages = {
  focus: { rise: 1, sun: 1 },
  branch: { rise: 0.64, sun: 0.92 },
  overview: { rise: 0.52, sun: 0.84 },
  work: { rise: 0.49, sun: 0 },
  words: { rise: 0.49, sun: 0 },
  dialogue: { rise: 0.39, sun: 0 },
  detail: { rise: 0.285, sun: 0 },
}

// Work in map coordinates so the stroke and its port move with the card
// even while the camera is fitting a larger section of the same graph.
export const topicTiming = { focus: 300, add: 450, return: 700, group: 900, reflow: 1200 }

// Check the two cards' relative motion once, before the first frame. If their
// horizontal and vertical overlap intervals intersect, fade between slots so
// a long move never sweeps text over the cover or another topic.
function crosses({ from, to }, start, end) {
  let enter = 0
  let leave = 1
  for (const [axis, size] of [
    ['x', 'w'],
    ['y', 'h'],
  ]) {
    const extent = (Math.max(from[size], to[size]) + Math.max(start[size], end[size])) / 2
    const offset = from[axis] - start[axis]
    const delta = to[axis] - end[axis] - offset
    if (!delta) {
      if (Math.abs(offset) >= extent) return false
      continue
    }
    const a = (-extent - offset) / delta
    const b = (extent - offset) / delta
    enter = Math.max(enter, Math.min(a, b))
    leave = Math.min(leave, Math.max(a, b))
    if (leave <= enter) return false
  }
  return true
}

export function topicTransitions(previous, next) {
  const old = new Map(previous.filter((n) => n.hue).map((n) => [n.id, n]))
  const transitions = new Map()
  for (const n of next) {
    const from = old.get(n.id)
    if (!from && old.size && n.section) {
      transitions.set(n.id, { from: n, to: n, duration: topicTiming.group, appear: true, reconnect: true })
      continue
    }
    if (!from || (from.x === n.x && from.y === n.y && from.h === n.h && from.w === n.w)) continue
    const linked = from.parentId !== n.parentId || !!from.banner !== !!n.banner
    const reform = !!from.spine !== !!n.spine
    const moving = from.x !== n.x || from.y !== n.y
    const duration = reform
      ? topicTiming.reflow
      : linked || moving
        ? topicTiming.group
        : n.cue === 'return'
          ? topicTiming.return
          : topicTiming.focus
    transitions.set(n.id, { from, to: n, duration, reconnect: reform || linked })
  }
  for (const [id, move] of transitions) {
    if (move.from.x === move.to.x && move.from.y === move.to.y) continue
    move.fade = next.some(
      (other) =>
        other.id !== id &&
        (other.kind === 'hero' || old.has(other.id)) &&
        crosses(move, old.get(other.id) || other, other),
    )
  }
  return transitions
}

export function topicFrame(transitions, elapsed) {
  const frame = new Map()
  for (const [id, { from, to, duration, reconnect, fade, appear }] of transitions) {
    if (elapsed >= duration) continue
    const t = Math.max(0, elapsed / duration)
    const progress = fade ? Math.max(0, Math.min(1, t * 2 - 0.5)) : t
    const ratio = progress * progress * (3 - 2 * progress)
    const mix = (a, b) => a + (b - a) * ratio
    const cardOpacity = fade || appear ? Math.max(0, appear ? 0 : 1 - t * 4, t * 4 - 3) : undefined
    frame.set(id, {
      x: mix(from.x, to.x),
      y: mix(from.y, to.y),
      w: mix(from.w, to.w),
      h: mix(from.h, to.h),
      cardOpacity,
      // Establish a changed parent only once the departing card has left
      // its old port. An unrelated update never fades unchanged edges.
      wireOpacity: Math.min(cardOpacity ?? 1, reconnect ? Math.max(0, (t - 0.3) * 2.5) : 1),
    })
  }
  return frame
}
