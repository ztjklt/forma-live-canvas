import { isQuestion } from './statementChecks.js'

// A list is a typographic treatment of an existing section, not another
// group. Each line keeps its own public point, audio cue, and hit area.
// Only a small set of peer statements from one turn is safe to condense.
export function stackFieldLists(block, graph) {
  if (!block.arc || graph.engineVersion !== 2 || ['debate', 'interview', 'talk'].includes(graph.sceneMode))
    return
  const connected = new Set()
  for (const e of graph.links || [])
    if (e.kind !== 'reference') {
      connected.add(e.from)
      connected.add(e.to)
    }
  const groups = new Map()
  for (const n of block.nodes) {
    if (!n.inside) continue
    if (!groups.has(n.inside)) groups.set(n.inside, [])
    groups.get(n.inside).push(n)
  }
  for (const [heading, ...notes] of groups.values()) {
    if (heading.kind !== 'group' || heading.label.length > 13 || notes.length < 2 || notes.length > 3)
      continue
    const { role, cue } = notes[0]
    if (!Number.isFinite(cue) || !['claim', 'observation', 'example'].includes(role)) continue
    if (
      notes.some(
        (n) =>
          n.kind !== 'note' ||
          n.cue !== cue ||
          n.role !== role ||
          n.linkTo !== heading.id ||
          !n.label ||
          n.label.length > 32 ||
          /[\r\n]/u.test(n.label) ||
          isQuestion(n.label) ||
          n.mark ||
          n.image ||
          n.mood ||
          n.detail ||
          n.formula ||
          n.variable ||
          n.sceneLabel ||
          n.tag ||
          n.visualLabel ||
          (n.visual && n.visual !== 'text') ||
          connected.has(n.id) ||
          graph.resources?.[n.id]?.length,
      )
    )
      continue
    if (new Set([heading, ...notes].map((n) => n.label.trim())).size !== notes.length + 1) continue
    // Fit inside the extant section. The rest of the map, including
    // persistent anchors and already placed neighbours, never reflows.
    const top = Math.min(...notes.map((n) => n.y - n.h / 2))
    const bottom = Math.max(...notes.map((n) => n.y + n.h / 2))
    const width = 716
    const x = heading.x + ((heading.column ? 1 : -1) * (width - heading.w)) / 2
    notes.sort((a, b) => a.ordinal - b.ordinal)
    const extra = notes.map((n) => (n.label.length > 20 ? 38 : 0))
    const fixed = 108 + extra.reduce((a, b) => a + b, 0)
    const height = Math.min(66, Math.floor((bottom - top - fixed) / notes.length))
    if (height < 54) continue
    const start = heading.y - (fixed + height * notes.length) / 2
    Object.assign(heading, { x, y: start + 54, h: 108, w: width, listPart: 'heading' })
    let offset = start + 108
    for (const [i, n] of notes.entries()) {
      const h = height + extra[i]
      Object.assign(n, {
        x,
        y: offset + h / 2,
        w: width,
        h,
        font: 25,
        treeBypass: false,
        listPart: i === notes.length - 1 ? 'last' : 'line',
      })
      offset += h
    }
  }
}
