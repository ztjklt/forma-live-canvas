import { layoutField } from '../fieldLayout.js'
import { formulaTree } from './mathDisplay.js'
const text = (s, n) =>
  typeof s === 'string'
    ? s
        .replace(/\p{Cc}/gu, ' ')
        .trim()
        .slice(0, n)
    : ''
function url(s) {
  if (!s || !/^https:\/\//i.test(s) || s.length > 2048) return
  try {
    const u = new URL(s)
    if (!u.username && !u.password) return u.href
  } catch {}
}
function resource(card, limited) {
  const item = {
    name: text(card.name, 300),
    icon: card.icon === 'campus' ? 'campus' : 'term',
    fullName: text(card.fullName, 300),
    detail: text(card.summary, 700),
    example: text(card.example, 300),
    source: text(card.source?.title, 256),
  }
  const href = url(card.source?.url)
  if (href) item.href = href
  const pic = card.image,
    imageSource = url(pic?.url),
    licenseUrl = url(pic?.licenseUrl)
  if (
    imageSource &&
    pic.author &&
    pic.license &&
    /^data:image\/(?:jpeg|png|webp);base64,/.test(pic.src) &&
    pic.src.length < 164000
  ) {
    item.credit = text([pic.title, pic.author, pic.license].filter(Boolean).join(' · '), 256)
    item.imageSource = imageSource
    if (licenseUrl) item.licenseUrl = licenseUrl
    if (limited.remaining >= pic.src.length) {
      item.image = pic.src
      limited.remaining -= pic.src.length
    }
  }
  return item
}
// Consume only an already approved, possibly held, public frame. Never serialize
// a session, speaker records, camera history, audio, validation choices or QR.
export function audienceMap(frame) {
  const graph = frame?.infinite?.graph
  if (frame?.blackout || graph?.engineVersion !== 2 || !graph.branches?.length) return null
  const world = layoutField(graph)
  const view = frame.infinite.view
  const current = view?.focusId || view?.anchor?.primaryId || graph.shortFocus || world.activeId
  const budget = { remaining: 340000 }
  const nodes = world.nodes
    .filter((n) => n.label)
    .map((n) => {
      const { id, x, y, w, h, kind } = n
      const entry = { id, x, y, w, h, kind, core: kind === 'core' && !!n.priority, label: text(n.label, 240) }
      if (n.collection) entry.detail = n.subtitle + '，可点选下方话题回看。'
      if (n.formula) {
        entry.formula = text(n.label, 512)
        const tree = formulaTree(n.formula.latex)
        if (tree) entry.notation = tree
        entry.detail = text(
          [
            n.bindings,
            n.formula.result != null ? '按公式计算 ' + n.formula.result + (n.formula.unit || '') : '',
            ...Object.entries(n.formula.definitions || {}).map(([k, v]) => k + ' · ' + v),
          ]
            .filter(Boolean)
            .join('  '),
          700,
        )
      } else if (n.detail) entry.detail = text(n.detail, 700)
      const cards = graph.resources?.[id]
      if (cards?.length) entry.resources = cards.slice(0, 5).map((card) => resource(card, budget))
      return entry
    })
  const ids = new Set(nodes.map((n) => n.id))
  const links = world.wires
    .filter((e) => ids.has(e.from) && ids.has(e.to) && !(e.terminus && world.byId.get(e.from)?.collection))
    .map((e) => ({ from: e.from, to: e.to, kind: text(e.kind, 32), label: text(e.label, 100) }))
  // Retain the evidence path between notes and a direct way to visit the
  // related region from a collapsed overview. No private witness leaves here.
  for (const e of graph.connections || []) {
    if (!e.verified || !ids.has(e.from) || !ids.has(e.to) || e.from === e.to) continue
    if (links.some((l) => l.from === e.from && l.to === e.to && l.kind === e.kind)) continue
    links.push({ from: e.from, to: e.to, kind: text(e.kind, 32), label: text(e.label, 100) })
  }
  // The display wire stops at a shared frame. The phone needs a route to
  // every peer within it, including peers in the second column.
  for (const b of graph.branches)
    if (b.collection && ids.has(b.id)) {
      for (const g of b.groups)
        if (ids.has(g.id)) {
          links.push({ from: b.id, to: g.id, kind: 'reference', label: '同谈' })
          for (const p of g.items)
            if (ids.has(p.id)) links.push({ from: g.id, to: p.id, kind: 'local', label: '' })
        }
    }
  const map = { title: text(graph.title, 140), focus: ids.has(current) ? current : null, nodes, links }
  // Never truncate the set of nodes. Elide heavy previews before falling back
  // to a black frame. Author and source still travel with every linked image.
  const bytes = () => new TextEncoder().encode(JSON.stringify(map)).length
  if (bytes() > 510000) for (const n of nodes) for (const c of n.resources || []) delete c.image
  if (bytes() > 510000) for (const n of nodes) delete n.notation
  if (!nodes.length || nodes.length > 500 || links.length > 1200 || bytes() > 510000)
    throw Error('公开画布超过本场浏览容量')
  return map
}
