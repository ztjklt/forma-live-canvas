import { localSignal } from '../meetingGraph.js'
import { refFor } from './evidence.js'

const disputed =
  /[？?]|[吗呢吧][。！!]*$|没(?:有|能|法)|不(?:一定|可能|再|是|会|会再|能|要|可|会|太|应|成立|导致|支持|反对|属于|包含|包括|代表|足以|表示|意味着|说明|相关|赞同|赞成|认同|同意)|并非|未必|无关|否认|也许|可能|大概|尚未|是否|能否|假设|假如|据说|听说|有人说|他说|她说|建议|希望|预计|待定|“|”|「|」|『|』|["‘’]/u
const correction = /撤回|收回|说错|不对|更正|取消|撤销|先不(?:合并|归组)|别合并/u
const decision =
  /(?:最终|我们|会议|一致|正式|已|就)(?:决定|确定|通过|批准|同意)|^(?:决定|决议|定下来|确定采用)/u
const asList = /^(?:和|与|及|以及|跟|还有|再加上|、|，|,)+$/u
const demonstrative =
  /(?:这|那|刚才的|前面的)(两|二|三|四|五|六|七|八|九|十|[2-9]|10)(?:项|个|件事|点|个项目|个方面)/u
const number = (s) => +s || '零一二三四五六七八九十'.indexOf(s.replace('两', '二'))
const goalCue =
  /(?:为了|服务于|目的(?:都)?是|共同目标是|旨在)(?:让|确保|保障|实现|保证|做到)?(?:大家|观众|乘客)?(?:都能|能够|可以|能)?$/u
const qualifier =
  /^(?:这(?:几|[一二两三四五六七八九十\d])(?:个项目|项|件事|个|点))?(?:都|也是|也|是|的|其实|本质上|最终|统一|共同|一起|主要|全部|归根到底)*$/u
const exactCue = (s, cue) => cue.test(s) && qualifier.test(s.replace(cue, ''))
const groupCue = /(?:归入|归到|归在|归为|纳入|并入|合并到|放到|划入|分到)$/u
const clean = (s) => s.replace(/[，,：:\s]/gu, '')

// Labels are a lookup aid only. Equal labels on distinct topics remain
// ambiguous. A nested mention cannot override a longer literal match.
export function nameIndex(nodes) {
  const buckets = new Map()
  for (const node of nodes) {
    // Short symbols and mathematical labels are explicit equation operands.
    // They should not also manufacture an unrelated natural-language edge.
    if (node.mathematical) continue
    if (node.status !== 'confirmed' || node.role === 'example') continue
    for (const label of new Set([node.label, ...(node.names || [])])) {
      if (!label || label.length > 48 || /[。；;！!？?\n]/u.test(label)) continue
      // A verbatim excerpt may contain the entire assertion, including the
      // predicate between two labels. Treating it as a name hides both.
      if (
        node.owner &&
        /支持|表明|反对|反驳|目的|为了|属于|包含|包括|并列|导致|造成|如果|归到|纳入|最重要|先.+再/u.test(
          label,
        )
      )
        continue
      let bucket = buckets.get(label[0])
      if (!bucket) buckets.set(label[0], (bucket = new Map()))
      const matches = bucket.get(label) || []
      matches.push(node)
      bucket.set(label, matches)
    }
  }
  const names = new Map()
  for (const bucket of buckets.values()) {
    for (const [label, matches] of bucket) {
      const ids = new Set(matches.map((n) => n.id))
      // A repeated outline heading and its identical point name denote the
      // heading for address by name. Two different headings never coalesce.
      const choices = matches.filter((m) => !ids.has(m.owner))
      const id = choices.length === 1 ? choices[0].id : null
      names.set(label, id)
    }
  }
  function mentions(text) {
    const hits = []
    for (let start = 0; start < text.length; start++) {
      const bucket = buckets.get(text[start])
      if (!bucket) continue
      let longest = ''
      for (const label of bucket.keys()) {
        if (label.length <= longest.length || !text.startsWith(label, start)) continue
        const ascii = /[a-zA-Z0-9_]/u
        if (
          (ascii.test(label[0]) && ascii.test(text[start - 1] || '')) ||
          (ascii.test(label.at(-1)) && ascii.test(text[start + label.length] || ''))
        )
          continue
        longest = label
      }
      if (!longest) continue
      const end = start + longest.length
      hits.push({ label: longest, id: names.get(longest), start, end })
      start = end - 1
    }
    return hits
  }
  return { names, mentions }
}

// Reuse the existing meeting vocabulary for explicit new concepts. The
// caller allocates identities from the source id, never from the new name.
export function concept(row, mentions) {
  if (disputed.test(row.text) || /如果|撤回|收回/u.test(row.text) || mentions.some((h) => !h.id)) return
  const signal = localSignal(row, mentions)
  if (signal?.intent === 'emphasize') return { label: signal.concept, emphasis: true }
  if (signal?.intent === 'associate') return { label: signal.concept }
}

function symmetric(text) {
  if (/并列|并行|并重|同等重要|同时推进|齐头并进/u.test(text)) return 'parallel'
  if (/差异|比较|对比|相比|不同于|高于|低于|相差|不如|比.{1,18}(?:更|多|少|高|低|快|慢)/u.test(text))
    return 'compare'
  if (/相关|有关|关联|相连|相互影响/u.test(text)) return 'related'
}

function connective(before, bridge, after) {
  const middle = clean(bridge)
  if (/(?:如果|只有|只要|若)$/u.test(before) && /^(?:就|那么|才|才能|才会|则|就会)$/u.test(middle))
    return ['condition']
  if (/(?:如果|若|只有|只要)/u.test(before)) return
  if (exactCue(middle, goalCue)) return ['purpose']
  if (exactCue(middle, groupCue)) return ['grouping', true]
  if (/^(?:属于|隶属于|是其中的)$/u.test(middle)) return ['contains', true]
  if (/^(?:都|还|也|主要|分别|共|要|可以)*(?:包括|包含|涵盖|分为|由以下)(?:了|以下)?$/u.test(middle))
    return ['contains']
  if (
    /^(?:都|也|共同|进一步|明确|直接|可以|能够|有力地|能)*(?:支持|印证|佐证|证实|赞成|认同)(?:了|的是)?$/u.test(
      middle,
    )
  )
    return ['support']
  if (
    /^(?:都|也|共同|进一步|明确|直接|可以|能够|有力地|能)*(?:反驳|反对|驳斥|质疑|推翻)(?:了|的是)?$/u.test(
      middle,
    )
  )
    return ['rebut']
  if (/^(?:是|就是|正是)$/u.test(middle) && /^的(?:一个)?(?:例子|例证|示例|实例|案例)/u.test(after))
    return ['example']
  if (/^(?:比如|例如|举例来说)$/u.test(middle)) return ['example', true]
  if (/^(?:是|就是|正是)$/u.test(middle) && /^的(?:必要)?(?:条件|前提)/u.test(after)) return ['condition']
  if (/^(?:以|需要|取决于|依赖于?)$/u.test(middle) && (middle !== '以' || /^为(?:前提|条件)/u.test(after)))
    return ['condition', true]
  if (
    /^(?:也|都|共同|直接|间接|会|进一步)*(?:导致|造成|引发|引起)(?:了|的是)?$/u.test(middle) ||
    (/因为$/u.test(before) && /^所以/u.test(middle))
  )
    return ['cause']
  if (/^(?:是)?(?:由于|源于|因为|是因为)$/u.test(middle)) return ['cause', true]
  if (
    /^(?:之后|然后|接着|进而|过渡到|升级为|发展到|早于|之后再|之后是)$/u.test(middle) ||
    (/先|第一步|然后|接着|再/u.test(before) && /^(?:再|然后|最后|再做|再看|再到|接着是)$/u.test(middle))
  )
    return ['progress']
  if (/^(?:晚于|在此之前是)$/u.test(middle)) return ['progress', true]
  if (/为了$/u.test(before) && /^(?:需要|必须|我们要|我们|应当|要)?$/u.test(middle)) return ['purpose', true]
}

// Parse complete assertions before considering a provider's shorter quote.
// Conjoined operands expand only around the stated predicate, never by
// multiplying every pair of concepts that happened to occur in a turn.
export function statements(row, hits, previous) {
  const facts = [],
    decisions = []
  const result = { facts, decisions, hits }
  // An attributed quotation can span sentence boundaries. In that case
  // an isolated middle sentence must not become a speaker instruction.
  if (/[“”「」『』"‘’]/u.test(row.text)) return result
  for (const match of row.text.matchAll(/[^。；;！!？?\n]+[。；;！!？?]?/gu)) {
    const text = match[0]
    const start = match.index,
      end = start + text.length
    const ref = refFor(row, start, end)
    if (disputed.test(text)) continue
    const here = hits.filter((h) => h.start >= start && h.end <= end)
    if (here.some((h) => !h.id)) continue
    if (correction.test(text)) {
      if (
        /^(?:我们|刚才|还是|现在|先|请|暂时|\s)*(?:不合并|不归组|别合并|撤销归组|取消归组|撤回归组|取消合并)/u.test(
          text,
        )
      )
        result.undoGroup = true
      else if (/(?:我|我们)?(?:收回|撤回)/u.test(text))
        result.retract = {
          ids: here.map((h) => h.id),
          goal: /目标|目的|重点/u.test(text),
          kind: /支持|赞同/u.test(text) ? 'support' : /反对|反驳/u.test(text) ? 'rebut' : undefined,
        }
      continue
    }
    if (decision.test(text)) decisions.push(...here.map((h) => h.id))
    const add = (kind, from, to, requires = []) => {
      if (from !== to) facts.push({ kind, from, to, ref, requires })
    }
    if (here.length === 1) {
      const target = here[0]
      const prefix = row.text.slice(start, target.start)
      const pronoun = prefix.match(demonstrative)
      if (pronoun && previous) {
        const join = clean(prefix)
        const kind = groupCue.test(join) ? 'grouping' : goalCue.test(join) ? 'purpose' : null
        const members = previous.facts.filter((f) => f.kind === 'purpose' && f.to === target.id)
        const ids = new Set(members.length ? members.map((f) => f.from) : previous.hits.map((h) => h.id))
        if (kind && !ids.has(null) && !ids.has(target.id) && ids.size === number(pronoun[1])) {
          for (const id of ids) {
            const deps = members.length
              ? members.filter((f) => f.from === id).flatMap((f) => [f.ref, ...f.requires])
              : [previous.ref]
            if (kind === 'grouping') add(kind, target.id, id, deps)
            else add(kind, id, target.id, deps)
          }
        }
      }
      const stance = /^\s*(?:我|我们)(?:也|仍然|明确|坚决|完全)*(支持|赞成|反对|反驳)\s*$/u.exec(prefix)
      if (stance)
        result.stance = { kind: /支持|赞成/u.test(stance[1]) ? 'support' : 'rebut', to: target.id, ref }
      continue
    }
    if (here.length < 2 || here.length > 16) continue
    const bridge = (i) => row.text.slice(here[i].end, here[i + 1].start).trim()
    for (let i = 0; i + 1 < here.length; i++) {
      let left = i,
        right = i + 1
      while (left > 0 && asList.test(bridge(left - 1))) left--
      while (right < here.length - 1 && asList.test(bridge(right))) right++
      const before = row.text.slice(start, here[left].start)
      const after = row.text.slice(here[right].end, end)
      const relation = connective(before, bridge(i), after)
      if (!relation) continue
      const [kind, reverse] = relation
      for (const a of here.slice(left, i + 1)) {
        for (const b of here.slice(i + 1, right + 1)) {
          if (reverse) add(kind, b.id, a.id)
          else add(kind, a.id, b.id)
        }
      }
    }
    if (here.length === 2 && !facts.some((f) => f.ref === ref)) {
      const kind = symmetric(text)
      if (kind) add(kind, here[0].id, here[1].id)
    }
  }
  if (!disputed.test(row.text) && !correction.test(row.text) && !/如果|若|假如/u.test(row.text))
    result.ref = refFor(row)
  return result
}
