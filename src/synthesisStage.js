import {
  layoutContinuousGraph,
  interpolateWorld,
  fitContinuous,
  paintContinuousGraph,
} from './continuousCanvas.js'

const cap = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => cap(x) ** 2 * (3 - 2 * cap(x))
const blend = (x, y, a) => x + (y - x) * a

// Use the whole map while it is legible. On a crowded projector keep the
// current point and its illustration in view, retaining the previous framing
// until the point reaches an edge. No off-screen node is removed from the map.
export function liveCamera(world, width, height, last) {
  const overview = fitContinuous(world, width, height, null, 0.93)
  const point = world.byId.get(world.activeId)
  const floor = 0.78
  if (!point || !point.presentation || overview.k >= floor) return overview
  const scale = floor * Math.min(width / 1920, height / 1080)
  const center = (axis, size, frame, artHalf) => {
    const half = frame / scale / 2
    const art = point.image ? point['i' + axis] : point[axis]
    const low = Math.min(point[axis] - point[size] / 2, art - artHalf)
    const high = Math.max(point[axis] + point[size] / 2, art + artHalf)
    const middle = world.extent[axis]
    const room = Math.max(0, world.extent[size] / 2 - half * 0.92)
    const current = Math.max(middle - room, Math.min(middle + room, last?.[axis] ?? middle))
    if (current - half * 0.9 <= low && high <= current + half * 0.9) return current
    const radius = Math.max(0.64 * half, (high - low) / 2)
    return Math.max(
      middle - room,
      Math.min(middle + room, Math.max(high - radius, Math.min(low + radius, current))),
    )
  }
  return { x: center('x', 'w', width, 158), y: center('y', 'h', height, 104), k: floor }
}

// One world. A transition only ever references the last rendered positions
// and the newly arrived public graph. There is no seek or timeline API.
export function synthesisStage(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const images = new Map()
  let prior,
    goal,
    dest,
    screen,
    last,
    view,
    start = 0
  function paint(now = performance.now()) {
    if (!goal) return
    const t = prior ? cap((now - start) / 1380) : 1
    const f = ease(t)
    view =
      t >= 1
        ? dest
        : {
            x: blend(last.x, dest.x, f),
            y: blend(last.y, dest.y, f),
            k: 1 / blend(1 / last.k, 1 / dest.k, f),
          }
    screen = interpolateWorld(prior, goal, ease(t))
    if (t < 1) {
      for (const n of screen.nodes) {
        const previous = prior.byId.get(n.id)
        if (!previous) n.reveal = ease((t - 0.27) / 0.73)
        else if (previous.label !== n.label) {
          if (t < 0.34) n.label = previous.label
          n.swap = 0.17 + 0.83 * ease(Math.abs(t - 0.34) / 0.34)
          if (n.type !== 'branch') n.reveal = 0.28 + 0.72 * n.swap
        }
      }
    } else prior = null
    paintContinuousGraph(ctx, screen, view, { images })
    return t < 1
  }
  return {
    addImage(key, img) {
      images.set(key, img)
    },
    update(graph) {
      if (goal) paint()
      prior = screen
      last = view
      goal = layoutContinuousGraph(graph)
      dest = liveCamera(goal, canvas.width, canvas.height, last)
      start = performance.now()
      paint(start)
    },
    paint,
    get current() {
      return { world: screen, view }
    },
  }
}
