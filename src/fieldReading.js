// Distance is useful for navigation and diagnostics, never for deciding
// which parts of a public point to show.
export function readingLevel(scale, width, height, previous, fit = false) {
  const target = Math.min(32, Math.max(16, Math.min(width / 52, height / 30)))
  const text = scale * 30
  if (fit || text < target * (previous === 'overview' ? 0.72 : 0.59)) return 'overview'
  if (text >= target * (previous === 'detail' ? 28 / 32 : 1)) return 'detail'
  return 'discussion'
}

// Track the viewport for artwork requests only. The stage keeps the entire
// board mounted, including nodes just beyond the edge during a drag.
export function readingPlan(world, view, scale, width, height) {
  const states = new Map()
  const w = width / scale
  const h = height / scale
  for (const node of world.nodes) {
    if (Math.abs(view.x - node.x) * 2 < w + node.w && Math.abs(view.y - node.y) * 2 < h + node.h)
      states.set(node.id, 'detail')
  }
  const captions = new Set()
  for (const [i, edge] of world.wires.entries()) if (edge.caption) captions.add(i)
  return { states, captions }
}
