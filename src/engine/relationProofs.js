// Independent semantic checks over versioned public points and original
// clauses. Offsets are UTF-16 offsets into an existing, revocable turn.
const kinds = {
  example: ['举例', /为例|例子|举.{0,6}例|案例|例如|举例|比如|就拿|比方说|举个|譬如|典型的是/u],
  compare: [
    '对照',
    /相似|相同|相像|类似|共性|共同点|共同之处|共同特征|一样|相比|比较|对比|对照|相较|差别|区别|差异|不同于|不同之处|不同点|相反/u,
  ],
  parallel: [
    '并列',
    /并列|并行|一方面|另一方面|同时推进|并重|同等重要|齐头并进|分别是|一是|二是|第一[点项]|第二[点项]/u,
  ],
  sequence: ['先后', /第[一二三四五六七八九十\d]+步|下一步|随后|接下来|然后|接着|之后再|先.{1,80}再/u],
  application: ['应用', /用在|应用到|应用于|用于|沿用|推广到|套用|照搬|用到|迁移到|运用到|借鉴/u],
  support: ['支持', /说明了|这说明|支持|表明|印证|证明|证实|证据|佐证|可见/u],
  cause: ['导致', /导致|引发|造成|使得|因而|由于|因为|所以|原因是|致使/u],
  contains: ['包含', /包括|包含|组成|分为|属于|其中之一|由.{1,50}构成/u],
}
const similar = /相似|相同|相像|类似|共性|共同点|共同之处|共同特征|一样/u
const unsafe =
  /撤回|收回|说错|更正|口误|更改为|作废|未证实|无关|不成立|并未|并非|绝非|不(?:作|能|宜|算|太|是|可|相|类|属于|存在|会|导致|适用|代表)|没(?:有)?(?:共同|证据|关系|导致|联系)|无法|不一定|尚未|未经|未必|假如|假设|如果|倘若|是否|难道|会不会|能否|不确定|据说|有人说|有人认为|听说|[？?]/u
const delim = /[。！？!?；;\n]/u
const handle = (s) => typeof s === 'string' && /^[a-z0-9]{1,7}-[a-z0-9]{1,7}$/u.test(s)
export function proofRecord(t) {
  if (
    !Array.isArray(t) ||
    t.length !== 6 ||
    !Object.hasOwn(kinds, t[0]) ||
    !t.slice(1, 4).every(handle) ||
    !['inferred', 'explicit'].includes(t[4]) ||
    t[1] === t[2] ||
    !Array.isArray(t[5]) ||
    t[5].length < 1 ||
    t[5].length > 3 ||
    t[5][0]?.[0] !== t[3]
  )
    return false
  return t[5].every(
    (span) =>
      Array.isArray(span) &&
      span.length === 3 &&
      handle(span[0]) &&
      Number.isInteger(span[1]) &&
      span[1] >= 0 &&
      Number.isInteger(span[2]) &&
      span[2] >= 2 &&
      span[2] <= 96 &&
      span[1] + span[2] <= 400,
  )
}
const compact = (s) => s.toLowerCase().replace(/[\p{P}\s]/gu, '')
const weak =
  /^(?:这个|就是|一个|还有|我们|然后|比较|也是|他们|现在|大家|的话|因为|所以|共同|关于|刚才|之前|所以|没有|可以|同时|两个|情况|问题|特别|那么|时候|内容|重要|对于|这些|那个|第一|第二|比如|例子|案例|首先|什么|这个|已经|这里)$/u
function terms(s) {
  const c = compact(s)
  return [...new Set(Array.from(c.slice(1), (_, i) => c.slice(i, i + 2)))].filter(
    (t) => !weak.test(t) && !/^\d+$/u.test(t),
  )
}
const overlap = (v, text) => v.reduce((n, w) => n + Number(text.includes(w)), 0)
function clause(text, start, end) {
  let a = start,
    b = end
  while (a > 0 && !delim.test(text[a - 1])) a--
  // An excerpt that ends in punctuation is already closed. Expanding
  // across it would import a question or negation from the next sentence.
  if (b > a && delim.test(text[b - 1])) return text.slice(a, b)
  while (b < text.length && !delim.test(text[b])) b++
  return text.slice(a, b + 1)
}
function side(x, y, passages) {
  const other = compact(y.p.text + ' ' + y.label)
  const distinct = terms(x.p.text).filter((v) => !other.includes(v))
  const named = terms(x.label).filter((v) => !other.includes(v))
  const full = compact(passages.map((p) => p.quote).join(' '))
  const wordMatch = overlap(distinct, full),
    nameMatch = overlap(named, full)
  const local = passages.some(
    (p) => p.t.row.sourceId === x.row.sourceId && overlap(distinct, compact(p.context)) >= 1,
  )
  const supported = wordMatch >= 2 || nameMatch >= 2 || local || (wordMatch === 1 && distinct.length <= 3)
  return { supported, local, distinct }
}
// Locally recover the order of literals on the two sides of a connective.
// With separate turns use the speaker's sequence; do not use id numbering.
function precedence(a, b, left, right, spans, token) {
  for (const span of spans) {
    const hit = token.exec(span.context)
    if (!hit) continue
    const before = compact(span.context.slice(0, hit.index)),
      after = compact(span.context.slice(hit.index + hit[0].length))
    const af = overlap(left.distinct, before),
      ar = overlap(left.distinct, after),
      bf = overlap(right.distinct, before),
      br = overlap(right.distinct, after)
    if (af > bf && br > ar) return 1
    if (bf > af && ar > br) return -1
  }
  return Math.sign(b.pos - a.pos)
}
const symmetric = (k) => k === 'compare' || k === 'parallel'
const family = (k) => (k === 'progress' ? 'sequence' : k)
const same = (kind, a, b, c, d) => (a === c && b === d) || (symmetric(kind) && b === c && a === d)
const priorKey = (tuple) => JSON.stringify(tuple)

// A before/after reading is possible without a literal "compare". Require
// two grounded quantities on the same named object, time separation, a
// transition and a change of state. The arrow must never imply causality.
function changeOfState(a, b, spans) {
  const text = spans.map((s) => s.quote).join(' ')
  if (
    !/(起初|先前|原来|以前|原有|初期|曾经|当时|之前|最初|过去|原本|\d{4}年)/u.test(text) ||
    !/(后来|而今|目前|现在|如今|变成|到了|之后|此后|改为|现有|截至)/u.test(text) ||
    !/(变|剩|增|少|扩大|缩|降|升|迁|被|损|改|减|取消|停|仅|只|多了|跌|涨)/u.test(text)
  )
    return
  const quantity = /[0-9一二三四五六七八九十百千万亿两]+(?:[.,，][0-9]+)*[%％]?/gu
  const values = (x) => (x.replace(/\d{4}年/gu, '').match(quantity) || []).filter((v) => v !== '一')
  const observed = (x) =>
    spans
      .filter((p) => p.t.row.sourceId === x.row.sourceId)
      .map((p) => p.quote)
      .join(' ')
  const termsOf = (x) =>
    terms(x.p.text).filter(
      (t) =>
        /^\p{Script=Han}{2}$/u.test(t) &&
        !/[零一二三四五六七八九十百千万亿两]/u.test(t) &&
        !/(当时|原来|现在|大约|大概|约有|其中|项目|本来|之前|以后|全部|公司|地区|部分|已经)/u.test(t),
    )
  const s = observed(a),
    t = observed(b)
  const shared = termsOf(a).filter((u) => termsOf(b).includes(u) && s.includes(u) && t.includes(u))
  if (!shared.length) return
  const matched = (x, actual) => values(x.p.text).filter((v) => values(actual).includes(v))
  if (!matched(a, s).some((x) => matched(b, t).some((y) => x !== y))) return
  return spans.find((p) => /后来|而今|目前|现在|如今|变成|到了|之后|此后|改为|现有|截至/u.test(p.quote))
}

// Only link a quantified subset if both quotes and both public points
// identify the counts and unit. A bare "其中" can refer to another set.
function subset(a, b, spans) {
  if (spans.length !== 2 || Math.abs(a.pos - b.pos) !== 1) return
  const [whole, part] = a.pos < b.pos ? [a, b] : [b, a]
  const [s, t] = spans
  if (s.t.row.sourceId !== whole.row.sourceId || t.t.row.sourceId !== part.row.sourceId) return
  const count =
    /(?:[1-9][0-9]{0,5}|[一二三四五六七八九两]?十[一二三四五六七八九]?|[一二三四五六七八九两])[支种辆台件项个家所名条部座批组人本份处间款类只场例张]/gu
  const one = (x) => {
    const matches = [...x.matchAll(count)]
    if (matches.length !== 1) return
    const m = matches[0]
    if (/[0-9零一二三四五六七八九十两百千万亿.点余近约超第多几]$/u.test(x.slice(0, m.index))) return
    return m[0]
  }
  const total = one(s.quote),
    n = one(t.quote)
  if (!total || !n || total.at(-1) !== n.at(-1) || one(whole.p.text) !== total || one(part.p.text) !== n)
    return
  const q = compact(t.quote).replace(/^(?:而且|此外|并且|另外)/u, '')
  if (!q.startsWith('其中' + n) && !q.startsWith('其中有' + n)) return
  const prefix = s.quote.slice(0, s.quote.indexOf(total))
  if (!/(?:有|共|合计|达到|共计|总计|一共|算上|总共|共有|总数是|数量为)[，,：:\s]*$/u.test(prefix)) return
  if (/[。；！？].+/u.test(s.quote) || /[。；！？].+/u.test(t.quote)) return
  if (compact(s.t.row.text.slice(s.start + s.quote.length)) || compact(t.t.row.text.slice(0, t.start))) return
  if (
    /至少|至多|不超过|将近|大概|大约|预计|余下|另外还有|多于|少于|左右|以上|以下|并不|没有|不含|不计|不足|超过|不在|另外一/u.test(
      s.quote + t.quote,
    )
  )
    return
  const number = (x) => {
    const v = x.slice(0, -1).replace('两', '二')
    if (/^[0-9]+$/u.test(v)) return Number(v)
    const digit = (c) => '零一二三四五六七八九'.indexOf(c)
    if (!v.includes('十')) return digit(v)
    const [d, u] = v.split('十')
    return 10 * (d ? digit(d) : 1) + (u ? digit(u) : 0)
  }
  if (number(n) >= number(total)) return
  return t
}

// A turn-initial connective on its own cannot bind a new topic to
// previous material. Use adjacent full clauses from a single source.
function tradeoff(a, b, spans, left, right) {
  if (
    spans.length !== 2 ||
    a.row.sourceId !== b.row.sourceId ||
    spans.some((s) => s.t.row.sourceId !== a.row.sourceId)
  )
    return
  const [s, t] = spans
  if (
    !/^[\s，,。]*$/u.test(a.row.text.slice(s.start + s.quote.length, t.start)) ||
    s.start + s.quote.length > t.start
  )
    return
  if (/[。；！？].+/u.test(s.quote) || /[。；！？].+/u.test(t.quote)) return
  const fits = (p, q) => overlap(p.distinct, compact(q.quote)) >= 2
  if (!((fits(left, s) && fits(right, t)) || (fits(left, t) && fits(right, s)))) return
  if (!/^(?:但(?:是)?|然而|可是|不过)/u.test(t.quote)) return
  const benefit = /改善|提高|收益|增长|提升|便利|节省|降低成本|节约|有利|优势|好处|增加收入|加快/u
  const risk = /担心|风险|失去|损失|下降|减少|代价|增加成本|上升|负担|缺点|不利|牺牲|耗费|变慢/u
  if ((benefit.test(s.quote) && risk.test(t.quote)) || (risk.test(s.quote) && benefit.test(t.quote))) return t
}

// Outcome categories keep separate the correctness of direction, the
// amount of independent evidence and whether this actually changed the map.
export function evaluateProof(tuple, index, links, connections) {
  if (!proofRecord(tuple)) return { status: 'rejected', reason: 'invalid-record' }
  const [kind, first, last, , strength, refs] = tuple
  const a = index.get(first),
    b = index.get(last)
  const stale = { status: 'rejected', reason: 'stale-version' }
  if (!a || !b) return stale
  const spans = []
  for (const [key, start, len] of refs) {
    const t = index.get(key)
    if (!t || start + len > t.row.text.length) return stale
    const quote = t.row.text.slice(start, start + len)
    spans.push({
      quote,
      context: clause(t.row.text, start, start + len),
      t,
      start,
    })
  }
  spans.sort((p, q) => p.t.pos - q.t.pos || p.start - q.start)
  const crossing = a.hub !== b.hub
  const out = {
    from: a.p.id,
    to: b.p.id,
    fromArea: a.hub.id,
    toArea: b.hub.id,
    crossing,
    kind,
  }
  const skip = (reason, status = 'rejected') => ({ ...out, reason, status })
  if (spans.some((p) => unsafe.test(p.context)) || [a, b].some((x) => unsafe.test(x.p.text)))
    return skip('contested')
  if (
    spans.some((p) => p.t.row.speaker && a.row.speaker && p.t.row.speaker !== a.row.speaker) ||
    (a.row.speaker && b.row.speaker && a.row.speaker !== b.row.speaker)
  )
    return skip('speaker-scope', 'pending')
  const quoted = spans.map((p) => p.quote).join('，')
  const cue = kinds[kind][1]
  const contrast = kind === 'compare' && changeOfState(a, b, spans)
  const left = side(a, b, spans),
    right = side(b, a, spans)
  const marker =
    spans.find((p) => cue.test(p.quote)) ||
    contrast ||
    (kind === 'contains' && subset(a, b, spans)) ||
    (kind === 'compare' && tradeoff(a, b, spans, left, right))
  const existing = links.find((e) => family(e.kind) === kind && same(kind, a.p.id, b.p.id, e.from, e.to))
  const crossMatch =
    crossing &&
    connections.find(
      (e) =>
        family(e.kind) === kind &&
        same(kind, a.hub.id, b.hub.id, e.from, e.to) &&
        e.statement &&
        spans.some(
          (r) =>
            r.t.p.text === e.statement ||
            r.t.row.sourceId === [...index.values()].find((n) => n.p.text === e.statement)?.row.sourceId,
        ),
    )
  if ((existing || crossMatch) && marker) return skip(existing ? 'same-points' : 'same-claim', 'corroborates')
  // An exact existing edge and evidence local to both endpoints need
  // no second insertion. This says nothing about the cue's sufficiency
  // to publish a previously unknown relationship.
  if (existing && left.local && right.local && strength === 'explicit')
    return skip('same-points', 'corroborates')
  if (!left.supported || !right.supported) return skip('unresolved-endpoint', 'pending')
  if (strength === 'inferred') {
    if (kind === 'sequence' && a.pos > b.pos) return skip('reversed-step')
    if (kind === 'cause' || kind === 'support' || kind === 'application' || kind === 'contains')
      return skip('unproven-direction', 'pending')
    return skip('context-only', 'affinity')
  }
  if (!marker) return skip('no-explicit-cue', 'pending')
  const order = precedence(a, b, left, right, spans, cue)
  // Explicit relation verbs have a direction. A rhetorical question, a
  // same-paragraph coincidence or two weak references cannot establish it.
  switch (kind) {
    case 'sequence': {
      const seq = /第([一二三四五六七八九十\d]+)步/u
      const step = (s) => {
        const m = seq.exec(s)
        return !m ? 0 : Number(m[1]) || '零一二三四五六七八九十'.indexOf(m[1])
      }
      const x = step(a.row.text),
        y = step(b.row.text)
      if (x && y && x >= y) return skip('reversed-step')
      if (order < 0 || a.pos > b.pos) return skip('reversed-step')
      if (
        !(x > 0 && y === x + 1) &&
        !/先.{1,90}(再|随后|然后|接着)|下一步|之后再|然后|接着|随后/u.test(quoted)
      )
        return skip('narrative-only', 'pending')
      if (/请看|大家看|刚才讲|刚刚说|再说说|接下来讲/u.test(quoted)) return skip('presentation-only')
      break
    }
    case 'example': {
      const intro =
        /(?:拿|用|以).{1,26}(?:案例|个案|事例|例子).{0,5}(?:分享|说一下|介绍|来讲)$|(?:分享|介绍|讲述).{1,30}(?:例子|故事|经历|案例)$|从.{1,32}说起$/u
      if (intro.test(a.p.text) || intro.test(b.p.text)) return skip('presentation-only', 'pending')
      const before = marker.context.slice(0, marker.context.search(cue))
      const subject = marker.context.slice(marker.context.search(cue))
      const aligns = (x) => overlap(x.distinct, compact(subject))
      if (/为例/u.test(marker.context)) {
        if (overlap(left.distinct, compact(before)) < 1) return skip('case-not-named', 'pending')
      } else if (aligns(right) > aligns(left) && aligns(right) > 0) return skip('reversed-case')
      else if (a.pos < marker.t.pos && aligns(left) === 0) return skip('case-not-grounded', 'pending')
      if (aligns(left) === 0 && a.pos !== marker.t.pos && a.pos !== marker.t.pos + 1)
        return skip('case-too-far', 'pending')
      if (a.pos === b.pos && aligns(left) === 0) return skip('case-not-grounded', 'pending')
      break
    }
    case 'cause':
    case 'support':
    case 'contains':
    case 'application': {
      // When the speaker gives the result first ("B, because A"), require
      // both distinct subjects on the correct sides of the same connective.
      if (kind === 'cause' && !/所以|导致|造成|引发|致使|使得/u.test(quoted)) {
        const cause = marker.quote.match(/^(.{2,90}?)(?:是?因为|由于)(.{2,90})$/u)
        if (
          cause &&
          overlap(right.distinct, compact(cause[1])) > 0 &&
          overlap(left.distinct, compact(cause[2])) > 0 &&
          order === -1
        )
          break
        if (
          cause &&
          overlap(left.distinct, compact(cause[1])) > 0 &&
          overlap(right.distinct, compact(cause[2])) > 0 &&
          order === 1
        )
          return skip('reversed-direction')
      }
      const reversed =
        kind === 'contains'
          ? /属于|其中之一/u.test(marker.quote)
          : kind === 'cause'
            ? /原因是/u.test(marker.quote)
            : false
      if ((reversed && order > 0) || (!reversed && order < 0)) return skip('reversed-direction')
      if (order === 0) return skip('unclear-direction', 'pending')
      if (kind === 'cause' && !/导致|造成|引发|致使|使得|原因是|(?:因为|由于).{2,90}所以/u.test(quoted))
        return skip('insufficient-cause', 'pending')
      break
    }
  }
  if (!symmetric(kind) && links.some((e) => family(e.kind) === kind && e.from === b.p.id && e.to === a.p.id))
    return skip('conflict')
  return {
    ...out,
    status: crossing ? 'cross' : 'internal',
    reason: 'explicit',
    label: contrast ? '前后对照' : kind === 'compare' && similar.test(quoted) ? '共同点' : kinds[kind][0],
    witness: marker.t.p.id,
  }
}

export function linkProofs({ prior, index, review, links, resolved, held }) {
  const audit = [],
    affinities = [],
    observed = new Set()
  const handle = (tuple, request) => {
    const decision = evaluateProof(tuple, index, links, resolved)
    if (request) audit.push({ index: request.index, ...decision })
    if (!['cross', 'internal', 'affinity'].includes(decision.status)) return
    const key = priorKey(tuple)
    if (observed.has(key)) return
    observed.add(key)
    if (decision.status === 'affinity') {
      if (decision.crossing) affinities.push({ from: decision.fromArea, to: decision.toArea })
    } else {
      links.push({
        kind: decision.kind,
        from: decision.from,
        to: decision.to,
        label: decision.label,
      })
      if (decision.crossing) {
        const witness = [...index.values()].find((r) => r.p.id === decision.witness)
        const description = witness?.p.text
        resolved.push({
          kind: decision.kind,
          from: decision.fromArea,
          to: decision.toArea,
          fromPoint: decision.from,
          toPoint: decision.to,
          label: decision.label,
          verified: true,
          ...(description && description.length <= 44 && kinds[decision.kind][1].test(description)
            ? { statement: description }
            : {}),
        })
      }
    }
    held.push(tuple)
  }
  for (const tuple of prior || []) if (tuple.length === 6) handle(tuple)
  for (const r of review?.checks || []) handle(r.tuple, r)
  for (const f of review?.failures || []) audit.push({ index: f.index, status: 'rejected', reason: f.reason })
  return { affinities, audit: audit.sort((a, b) => a.index - b.index) }
}
