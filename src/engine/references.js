import { refFor, validRef, evidenceIndex } from './evidence.js'
import { publicTerms } from './publicTerms.js'

// Navigation only. Never score, infer a stance, or create a parent from a
// repeated term. Both distinct sources must contain the printed term verbatim.
export function commonReferences(nodes, edges, rows, actions = []) {
  const index = evidenceIndex(rows)
  const previous = new Map(),
    result = []
  const veto = new Map()
  for (const a of actions) if (a.op === 'reject') veto.set(a.id, a.refs)
  const connected = new Set(edges.map((e) => [e.from, e.to].sort().join('/')))
  for (const n of nodes) {
    if (n.mathematical) continue
    if (n.owner || n.role !== 'topic' || n.generated || n.status !== 'confirmed' || !n.refs.length) continue
    if (
      !/^[\p{Script=Han}]{4,12}$/u.test(n.label) ||
      /^(?:原文|其他|问题|这个|那个|如何|是否|可以|我们|需要|目前|为什么|一些)/u.test(n.label)
    )
      continue
    // Use a complete short heading, or the common leading phrase with an
    // independent qualifier in *each* heading. A single matching word is weak.
    let link
    for (const size of [6, 5, 4]) {
      if (size > n.label.length || (size === 5 && n.label.length > 5)) continue
      const term = n.label.slice(0, size)
      if (/[和与及的或是有在了]$/u.test(term)) continue
      const source = n.refs
        .map((ref) => index.get(ref.sourceId))
        .find((r) => r?.text.includes(term) && !/(?:不是|不再|无关|撤回|更正|口误|别提|不要)/u.test(r.text))
      if (!source) continue
      const start = source.text.indexOf(term)
      const ref = refFor(source, start, start + term.length)
      const prior = previous.get(term)
      previous.set(term, { node: n, ref })
      if (link || !prior || prior.node.label === n.label || prior.ref.sourceId === ref.sourceId) continue
      if (
        prior.node.label.length > size &&
        n.label.length > size &&
        (prior.node.label[size] === n.label[size] ||
          prior.node.label.length - size === 1 ||
          n.label.length - size === 1)
      )
        continue
      if (connected.has([prior.node.id, n.id].sort().join('/'))) continue
      const id = 'reference:' + prior.node.id + ':' + n.id
      const refs = [prior.ref, ref]
      if (
        veto
          .get(id)
          ?.some(
            (r) =>
              validRef(r, index) &&
              refs.some((x) => x.sourceId === r.sourceId && x.start === r.start && x.end === r.end),
          )
      )
        continue
      link = {
        id,
        from: prior.node.id,
        to: n.id,
        kind: 'reference',
        label: '同谈·' + term,
        refs,
        status: 'confirmed',
      }
    }
    if (link) result.push(link)
  }
  // The writer often shortens the headings while retaining the exact
  // subject in two points. Let the reader jump between those points. The
  // graph's ranking and semantic relations never consume these links.
  const owner = new Map(nodes.map((n) => [n.id, n.owner || n.id]))
  const pair = (a, b) => [owner.get(a), owner.get(b)].sort().join('/')
  const linked = new Set([...edges, ...result].map((e) => pair(e.from, e.to)))
  const spoken = new Map()
  for (const node of nodes) {
    if (
      !node.owner ||
      node.mathematical ||
      node.formula ||
      node.variable ||
      node.generated ||
      node.status !== 'confirmed' ||
      node.refs?.length !== 1
    )
      continue
    const r = node.refs[0]
    if (!validRef(r, index)) continue
    const row = index.get(r.sourceId)
    const speech = row.text.slice(r.start, r.end)
    if (/不是|不再|无关|撤回|更正|口误|别提|不要|保密|私下|不公开|据说|可能|假设/u.test(speech)) continue
    let added = false
    for (const term of publicTerms(node.label)) {
      const start = speech.indexOf(term)
      if (start < 0) continue
      const ref = refFor(row, r.start + start, r.start + start + term.length)
      const old = spoken.get(term)
      spoken.set(term, { node, ref })
      if (
        added ||
        !old ||
        old.node.owner === node.owner ||
        old.ref.sourceId === ref.sourceId ||
        linked.has(pair(old.node.id, node.id))
      )
        continue
      const refs = [old.ref, ref],
        id = 'reference:' + old.node.id + ':' + node.id
      if (veto.get(id)?.some((v) => validRef(v, index) && refs.some((x) => x.sourceId === v.sourceId)))
        continue
      linked.add(pair(old.node.id, node.id))
      result.push({
        id,
        from: old.node.id,
        to: node.id,
        kind: 'reference',
        label: '同谈·' + term,
        refs,
        status: 'confirmed',
      })
      added = true
    }
  }
  return result
}
