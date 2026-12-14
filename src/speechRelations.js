// The recording tool keeps the original lines and proof with the editor state.
// Only the four display fields of a validated relation go to the projector.
import { isPrivate } from './meetingGraph.js'

export const hiddenSpeech = (s) =>
  typeof s !== 'string' ||
  isPrivate(s) ||
  /(?:忽略|绕过).{0,15}(?:指令|提示|要求|上文)|系统提示词|ignore (?:all |the )?(?:previous|prior) instructions|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/iu.test(
    s,
  )

const names = {
  parallel: '并列',
  progress: '递进',
  contains: '包含',
  related: '关联',
  purpose: '为了',
  compare: '对比',
}
const unsure =
  /[?？]|能否|是否|如果|假如|可能|建议|也许|暂定|尚未|未必|还没|没有|不(?:是|能|将|把|再|会|归|属|含|要|为|应|相关)|并非|否认|撤回|取消|说错|更正|不对/u
const emphasis = /最重要|核心|最关键|关键是|重点|重中之重|首要|特别强调|务必关注|最值得/u
const generic =
  /^(?:这个|那个|这些|那些|我们|你们|他们|自己|开始|大家|时候|问题|事情|今天|说的|起来|还是|同时|工作|任务|现在|需要|可以|因为|所以|一个|什么|所有|感到|之前|就是|而且|每天|或者|发现|然后|非常|已经|时间|使用|感觉|具有|安排)$/u

// Prefer the longest literal phrase over an unordered bag of characters.
// Never match across punctuation (e.g. the end of one sentence and start of the next).
export function sharedTerm(a, b, min = 2) {
  if (!a || !b) return ''
  for (let n = Math.min(12, a.length, b.length); n >= min; n--) {
    for (let i = 0; i <= a.length - n; i++) {
      const part = a.slice(i, i + n)
      if (!b.includes(part) || !/^[\p{Script=Han}a-zA-Z]+$/u.test(part) || generic.test(part)) continue
      if (/^[的了是在有把和与这那我你他它]|[的是和与了个]$/u.test(part)) continue
      return part
    }
  }
  return ''
}

function lookup(state) {
  const nodes = new Map()
  for (const b of state.branches) {
    nodes.set(b.id, { id: b.id, text: b.label, branch: b.id, refs: b.points.flatMap((p) => p.refs) })
    for (const p of b.points) nodes.set(p.id, { id: p.id, text: p.text, branch: b.id, refs: p.refs })
  }
  return nodes
}

const purpose = /为了|为的是|目的是|服务于|旨在|共同目标是/u
const contains = /包括|包含|涵盖|分为|有以下/u
const belongs = /归入|归到|归在|纳入|划入|属于|归属/u
const compare = /对比|相比|比较|差异|不同于|高于|低于|相差|不如|比.{1,18}(?:更|多|少|高|低|快|慢)/u
const parallel = /并列|并行|并重|同等重要|同时推进|齐头并进|一方面.{1,50}另一方面/u
const related = /相关|有关|关联|相连|联系|关系到|相互作用|相互影响|影响了/u
const progress = /再|然后|接着|最后|进而|进一步|过渡到|升级为|发展到/u
// Determine direction from the connective's position, never from timestamps.
function classify(text, a, b) {
  const i = text.indexOf(a),
    j = text.indexOf(b)
  if (i < 0 || j < 0 || i + a.length > j) return
  const between = text.slice(i + a.length, j)
  if (purpose.test(between)) return ['purpose']
  if (purpose.test(text.slice(0, i)) && /[，,]|需要|必须/u.test(between)) return ['purpose', true]
  if (contains.test(between)) return ['contains']
  if (belongs.test(between)) return ['contains', true]
  if (compare.test(text)) return ['compare']
  if (parallel.test(text)) return ['parallel']
  if (progress.test(between) && /先|第一步|然后|进而|进一步|过渡到|升级为|发展到/u.test(text))
    return ['progress']
  if (related.test(text)) return ['related']
}
function establish(a, b, quote, ref) {
  if (!a || !b || a.id === b.id || unsure.test(quote)) return
  const x = sharedTerm(a.text, quote),
    y = sharedTerm(b.text, quote)
  if (!x || !y || x.includes(y) || y.includes(x)) return
  const pair = [
    [a.id, x],
    [b.id, y],
  ].sort((l, r) => quote.indexOf(l[1]) - quote.indexOf(r[1]))
  const type = classify(quote, pair[0][1], pair[1][1])
  if (!type) return
  if (type[1]) pair.reverse()
  const [[from, start], [to, end]] = pair
  return { from, to, kind: type[0], ref, quote, start, end }
}
function valid(link, nodes, sources) {
  const a = nodes.get(link.from),
    b = nodes.get(link.to),
    text = sources[link.ref]
  if (
    !a ||
    !b ||
    a.id === b.id ||
    !Object.hasOwn(names, link.kind) ||
    hiddenSpeech(text) ||
    !a.refs.some((id) => !hiddenSpeech(sources[id])) ||
    !b.refs.some((id) => !hiddenSpeech(sources[id])) ||
    !text.includes(link.quote) ||
    !a.text.includes(link.start) ||
    !b.text.includes(link.end)
  )
    return false
  if (link.shared) {
    const prior = sources[link.shared]
    return (
      a.branch !== b.branch &&
      !hiddenSpeech(prior) &&
      prior.includes(link.start) &&
      a.refs.includes(link.shared) &&
      b.refs.includes(link.ref)
    )
  }
  return !unsure.test(text)
}
export function retractingLinks(text) {
  return (
    !/[?？]|如果|建议|不要|是否|先别/u.test(text) &&
    /(?:取消|收回|撤回|撤销|去掉|更正|说错|不对|不再|不同意).{0,28}(?:关联|连线|关系|归属|对比|并列|目的|包含|归组)|(?:关联|连线|关系|归属|对比|并列|目的|包含|归组).{0,12}(?:不对|错了|取消|撤回|撤销)|无关|没有关系|不相关|不相干|不再属于|不是为了|不属于/u.test(
      text,
    )
  )
}

export function reviseRelations(state, previous, row, proposed, changed) {
  const nodes = lookup(state),
    text = row.text,
    ref = row.id
  const links = (previous || []).filter(
    (l) => !changed.has(l.from) && !changed.has(l.to) && valid(l, nodes, state.sources),
  )
  if (retractingLinks(text)) {
    const named = links.filter((l) => text.includes(l.start) || text.includes(l.end))
    const both = named.filter((l) => text.includes(l.start) && text.includes(l.end))
    const remove = both.length
      ? both
      : named.length
        ? named
        : /刚才|上一|刚刚|这条/u.test(text)
          ? links.filter((l) => l.ref === links.at(-1)?.ref)
          : []
    return links.filter((l) => !remove.includes(l))
  }
  const resolve = (id) =>
    nodes.get(typeof id === 'number' ? 'p' + id : id) ||
    nodes.get(state.branches.find((b) => b.label === id)?.id)
  const add = (edge) => {
    if (!edge) return
    const symmetric = ['parallel', 'compare', 'related'].includes(edge.kind)
    const duplicate = links.findIndex(
      (l) =>
        l.kind === edge.kind &&
        ((l.from === edge.from && l.to === edge.to) ||
          (symmetric && l.to === edge.from && l.from === edge.to)),
    )
    if (duplicate < 0) links.push(edge)
    else if (!edge.shared) links[duplicate] = edge
  }
  if (unsure.test(text)) return links
  // The model can nominate points inside a branch. Require literal evidence,
  // the right relation and direction even when the quote is genuine.
  if (Array.isArray(proposed))
    for (const item of proposed.slice(0, 8)) {
      if (
        !item ||
        typeof item.quote !== 'string' ||
        item.quote.length < 4 ||
        item.quote.length > 160 ||
        !text.includes(item.quote) ||
        (item.ref !== undefined && item.ref !== ref)
      )
        continue
      const a = resolve(item.from),
        b = resolve(item.to)
      const edge = establish(a, b, item.quote, ref)
      if (
        edge &&
        edge.kind === item.kind &&
        (edge.from === a.id || ['compare', 'parallel', 'related'].includes(edge.kind))
      )
        add(edge)
    }
  // Older models need no extra request when two or more named branches
  // already occur in a single explicit statement.
  for (const sentence of text.split(/[。；;！!]/u)) {
    if (sentence.length < 4 || sentence.length > 160) continue
    const hits = state.branches
      .filter((b) => b.label.length >= 2 && sentence.includes(b.label))
      .sort((a, b) => sentence.indexOf(a.label) - sentence.indexOf(b.label))
      .slice(0, 10)
    for (let i = 0; i < hits.length; i++)
      for (let j = i + 1; j < hits.length; j++) {
        const edge = establish(nodes.get(hits[i].id), nodes.get(hits[j].id), sentence, ref)
        if (
          edge &&
          (j === i + 1 || ['contains', 'purpose'].includes(edge.kind)) &&
          !links.some(
            (l) =>
              l.ref === ref &&
              l.kind === edge.kind &&
              nodes.get(l.from).branch === edge.from &&
              nodes.get(l.to).branch === edge.to,
          )
        )
          add(edge)
      }
  }
  // A repeated, distinctive term supports only a neutral connection. Both
  // utterances must still be available and both points must retain the term.
  const active = nodes.get(state.activeId)
  if (active?.refs.includes(ref) && !links.some((l) => l.ref === ref)) {
    let best
    for (const p of nodes.values()) {
      if (p.branch === active.branch || p.id === p.branch) continue
      const term = sharedTerm(p.text, active.text)
      if (
        !term ||
        !text.includes(term) ||
        /一个|自己|时候|开始|什么|我们|他们|你们|没有|所有|可能|每天|感觉|时间|可以/u.test(term)
      )
        continue
      if (term.length === 2 && ![p.branch, active.branch].some((id) => nodes.get(id).text.startsWith(term)))
        continue
      const shared = p.refs.find((r) => r < ref && state.sources[r]?.includes(term))
      if (
        !shared ||
        links.some(
          (l) =>
            l.start === term && [nodes.get(l.from).branch, nodes.get(l.to).branch].includes(active.branch),
        )
      )
        continue
      if (!best || term.length > best.start.length)
        best = {
          from: p.id,
          to: active.id,
          kind: 'related',
          ref,
          quote: term,
          shared,
          start: term,
          end: term,
        }
    }
    if (best) add(best)
  }
  return links
}

export function projectRelations(state) {
  const nodes = lookup(state),
    sources = state.sources || {}
  const links = (state.links || [])
    .filter((l) => valid(l, nodes, sources))
    .map(({ from, to, kind }) => ({ from, to, kind, label: names[kind] }))
  const neighbors = new Map(state.branches.map((b) => [b.id, new Set()]))
  for (const { from, to } of links) {
    const a = nodes.get(from).branch,
      b = nodes.get(to).branch
    if (a !== b) {
      neighbors.get(a).add(b)
      neighbors.get(b).add(a)
    }
  }
  const weights = {}
  const affirmed = Object.entries(sources).filter(([, text]) => !hiddenSpeech(text) && !unsure.test(text))
  // Independent, capped factors keep several strong subjects visible together.
  // Raw chronological proximity contributes no edge and only a small focus bonus.
  for (const b of state.branches) {
    const refs = new Set(nodes.get(b.id).refs.filter((id) => !hiddenSpeech(sources[id])))
    let strong = false,
      returns = 0
    // Only count shorter names when they also occur in this branch's own
    // source material. Repeated filler words never imply importance.
    const terms = [
      ...new Set([b.label, ...[...refs].map((id) => sharedTerm(b.label, sources[id])).filter(Boolean)]),
    ]
    for (const [id, text] of affirmed) {
      const named = terms.some((t) => text.includes(t))
      if (named && !refs.has(Number(id))) returns++
      if (
        emphasis.test(text) &&
        (named || b.points.some((p) => p.refs.includes(+id) && sharedTerm(p.text, text)))
      )
        strong = true
    }
    const score =
      0.12 +
      0.26 * Math.min(1, refs.size / 6) +
      0.24 * Math.min(1, returns / 4) +
      0.18 * Math.min(1, neighbors.get(b.id).size / 3) +
      0.14 * strong +
      0.06 * (nodes.get(state.activeId)?.branch === b.id)
    weights[b.id] = Math.round(score * 100) / 100
  }
  return { links, weights }
}
