// Links live on versioned evidence, not on today's region names or slots.
// Only the last projection step turns them into audience-visible identifiers.
import { hiddenSpeech } from '../speechRelations.js'
import { linkProofs, proofRecord } from './relationProofs.js'
const compares =
  /共同点|共同之处|共同特征|有共性|相同点|相似|类似|相像|异曲同工|都一样|相比|相较|对比|对照|不同点|不同之处|区别在|截然不同|恰好相反/u
const similar = /共同点|共同之处|共同特征|有共性|相同点|相似|类似|相像|异曲同工|都一样/u
const contested =
  /撤回|收回|说错|更正|取消|并非|无关|并不|不(?:作|能|宜|算|太|是|可|相|类|存在)|没(?:有)?共同|是否|难道|不能确定|假设|如果|据说|有人说|[?？]/u
const clauses = /[。！？!?；;\n]/u
const cues = {
  compare: compares,
  parallel: /并列|并行|同时推进|并重|同等重要|齐头并进/u,
  sequence: /先.{1,48}(再|然后|随后|接着)|第一步|第二步|下一步|之后再/u,
  example: /为例|举个例|案例|例如|比如|就拿|比方说/u,
}
const names = {
  compare: '对照',
  parallel: '并列',
  sequence: '步骤',
  example: '举例',
}
const eligible = (s) =>
  typeof s === 'string' && !hiddenSpeech(s) && !/[<>\p{Cc}\p{Cf}]|(?:https?|javascript|data|file):/iu.test(s)
const clean = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, '')
const weak =
  /^(?:我们|一下|觉得|因为|大概|当时|所以|这个|那个|这些|还有|一个|一些|都是|他们|一起|可以|大家|就是|也是|非常|时候|已经|而且|其实|现在|然后|共同|相似|类似|对比|直接|重要|过程|不同|案例|有点|的话|问题|东西|进行|方面|情况|这两)$/u
function words(text) {
  const s = clean(text)
  const set = new Set()
  for (let i = 1; i < s.length; i++) {
    const w = s.slice(i - 1, i + 1)
    if (!weak.test(w) && !/\d/u.test(w)) set.add(w)
  }
  return [...set]
}
const hits = (terms, text) => terms.filter((w) => text.includes(w)).length
// Data-only signatures survive reordering and contain no copy of the talk.
function signature(n) {
  const s = JSON.stringify([n.id, n.label, n.refs.map((r) => [r.sourceId, r.revision])])
  let a = 2166136261,
    b = 146959810
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619)
    b = Math.imul(b ^ s.charCodeAt(i), 1013904223)
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}
export function validBonds(records) {
  return (
    Array.isArray(records) &&
    records.length <= 300 &&
    records.every(
      (e) =>
        proofRecord(e) ||
        (Array.isArray(e) &&
          e.length === 5 &&
          Object.hasOwn(cues, e[0]) &&
          e.slice(1, 4).every((s) => typeof s === 'string' && /^[a-z0-9]{1,7}-[a-z0-9]{1,7}$/.test(s)) &&
          ['speech', 'review'].includes(e[4])),
    )
  )
}
function terms(raw, hint) {
  if (hint?.left && hint?.right && raw.includes(hint.left) && raw.includes(hint.right))
    return [hint.left, hint.right]
  const sentence = raw.split(clauses).find((s) => compares.test(s)) || ''
  const part = sentence
    .replace(/[，,]\s*(?=跟|与|和|及|、)/gu, '')
    .split(compares)[0]
    .split(/[，,]/u)
    .at(-1)
  const m = part.match(/([^、和与跟及]{2,20})(?:和|与|跟|及|、)([^，,。]{2,20})/u)
  if (!m) return []
  return m
    .slice(1)
    .map((s) =>
      s.replace(
        /^(?:我们|其实|我觉得|那个|这个|就像|这两个|做那个|从|在|拿|对|关于|那么|比如说|为什么|的)+|(?:的|也|都|有点|十分|很|之间|一样|有|是|它们|他们|两个|的确)+$/gu,
        '',
      ),
    )
}
function rankSide(list, term, other, pair, trigger) {
  const own = words(term).filter((s) => !clean(other).includes(s))
  if (!own.length) return []
  const result = []
  for (const [area, points] of list) {
    const visible = points.filter((p) => p.pos < trigger.pos)
    if (!visible.length || area.category === 'aside') continue
    const label = clean(visible.map((p) => p.label).join(' '))
    const direct = visible.map((p) => clean(p.p.text)).join(' ')
    const origins = visible.map((p) => clean(p.row.text)).join(' ')
    const match = Math.max(hits(own, label), hits(own, direct), hits(own, origins))
    if (match === 0) continue
    const caseWeight = area.category === 'case' || visible.some((p) => p.role === 'case') ? 1 : 0
    const selected = visible.some((p) => pair.includes(p.topic))
    const short = clean(term)
    const exact = [label, direct].some((s) => s.includes(short))
    const recent = trigger.pos - Math.max(...visible.map((p) => p.pos))
    const score =
      match * 2 +
      Number(exact) * 3 +
      Number(selected) * 1.3 +
      caseWeight * 2.2 +
      (recent <= 2 ? 2 : recent <= 8 ? 1 : 0) +
      Number(hits(own, label) > 0)
    result.push({ area, score, visible, own, selected, exact, match })
  }
  return result.sort((a, b) => b.score - a.score)
}
const outcomes =
  /保留|承诺|解决|达成|取消|推迟|完成|决定|失败|成功|选择|批准|避免|提出|改善|拒绝|实现|提高|减少|增加|恢复|暂不|下降|留下|维持|节省|延长|推翻|停止|复原|拒绝/u
const reporting = /承诺|计划|预计|口头|提议|暂不|拟定|拟于|有望|尚未|据称/u
const generic =
  /刚才|我们终于|我们知道|举手|听说过|看一下|如何|有没有|是不是|有一点|这个情况|[?？]|(?:分享|讲述|介绍).{0,28}(?:故事|主题|经历)|从.{1,30}说起/u
function pairEvidence(a, b, raw) {
  const facet = words(raw)
  const scores = (s) =>
    s.visible
      .flatMap((n) => {
        const t = n.p.text
        if (generic.test(t) || n.p.role === 'question' || t.length > 48 || t.length < 4) return []
        const fit = hits(s.own, clean(t))
        if (hits((s === a ? b : a).own, clean(t)) > fit) return []
        const direct = hits(facet, clean(t))
        const claim = Number(outcomes.test(t))
        if (!fit && !direct && !claim) return []
        if (!fit && claim && reporting.test(n.row.text) && !reporting.test(t)) return []
        return [
          {
            n,
            claim,
            fit,
            score:
              Math.min(5, fit * 1.4 + direct) +
              claim * 3 +
              Number(reporting.test(t)) * 2 +
              Number(/口头|暂时|暂不|仅限|尚未|可能|如果/u.test(t)) * 2 +
              Number(fit && t.includes(s.area.label)),
          },
        ]
      })
      .sort((x, y) => y.score - x.score || y.n.pos - x.n.pos)
      .slice(0, 22)
  let best
  for (const l of scores(a))
    for (const r of scores(b)) {
      if (l.n.key === r.n.key) continue
      const shared = words(l.n.p.text).filter((t) => clean(r.n.p.text).includes(t))
      const common = shared.length
      const sameDimension = shared.some((t) => facet.includes(t))
      // A single repeated background term should not outrank the actual
      // two objects of comparison. Reward balanced direct matches. Keep
      // room for matched outcomes even where the speaker uses pronouns.
      const anchored = Math.min(2, l.fit, r.fit) * 2.5
      const score =
        l.score +
        r.score +
        Math.min(6, common * 2) +
        (l.claim && r.claim ? 4 : 0) +
        Number(sameDimension) * 2 +
        anchored
      if (
        !common &&
        !(l.fit && r.fit) &&
        !(
          l.claim &&
          r.claim &&
          (reporting.test(l.n.p.text) || reporting.test(r.n.p.text)) &&
          (l.n.role === 'case' || a.area.category === 'case') &&
          (r.n.role === 'case' || b.area.category === 'case')
        )
      )
        continue
      if (!best || best.score < score) best = { score, l: l.n, r: r.n }
    }
  return best && [best.l, best.r]
}
function resolve(trigger, list) {
  const { row, route, p } = trigger
  const raw = row.text.split(clauses).find((s) => compares.test(s))
  if (!raw || contested.test(raw) || !compares.test(p.text) || contested.test(p.text)) return
  const hasHint =
    route?.comparison && [route.comparison.left, route.comparison.right].every((t) => raw.includes(t))
  const inPoint = terms(p.text)
  const [x, y] = hasHint ? terms(raw, route.comparison) : inPoint.length ? inPoint : terms(raw)
  if (!x || !y || x === y) return
  const pair = route?.pair || []
  const left = rankSide(list, x, y, pair, trigger),
    right = rankSide(list, y, x, pair, trigger)
  const choices = []
  for (const l of left)
    for (const r of right) {
      if (l.area === r.area) continue
      if (l.score < 3 || r.score < 3) continue
      choices.push({ l, r, score: l.score + r.score })
    }
  choices.sort((a, b) => b.score - a.score)
  if (!choices.length || choices[1]?.score >= choices[0].score - 0.45) return
  const { l, r } = choices[0]
  return pairEvidence(l, r, raw)
}
function supported(kind, cue, a, b) {
  if (!cues[kind]?.test(cue) || contested.test(cue)) return false
  const score = (t) => hits(words(t.label + ' ' + t.p.text), clean(cue))
  return score(a) > 0 && score(b) > 0
}
export function evidenceLinks({
  areas,
  nodes,
  evidence,
  entries,
  links,
  active,
  prior,
  review,
  relationReview,
  safe,
}) {
  const index = new Map(),
    byTopic = new Map(),
    list = new Map(),
    order = new Map([...evidence.keys()].map((k, i) => [k, i]))
  const byGroup = new Map(entries.map((e) => [e.branch.id, e]))
  for (const hub of areas)
    for (const g of hub.groups) {
      const entry = byGroup.get(g.id)
      if (!entry) continue
      for (const p of g.items) {
        const n = nodes.get(p.id)
        if (n?.refs?.length !== 1 || p.formula || p.variable || p.mark) continue
        const row = evidence.get(n.refs[0].sourceId)
        if (!row || row.revision !== n.refs[0].revision) continue
        const key = signature(n),
          item = {
            key,
            p,
            row,
            label: g.label,
            hub,
            topic: entry.id,
            role: entry.route?.kind,
            pos: order.get(row.sourceId),
            route: entry.route,
          }
        index.set(key, item)
        if (!list.has(hub)) list.set(hub, [])
        list.get(hub).push(item)
        if (!byTopic.has(entry.id)) byTopic.set(entry.id, [])
        byTopic.get(entry.id).push(item)
      }
    }
  const held = [],
    known = new Set(),
    bound = new Map(),
    resolved = []
  const add = (kind, a, b, s, method) => {
    if (
      !a ||
      !b ||
      !s ||
      a.key === b.key ||
      !cues[kind] ||
      !cues[kind].test(s.p.text) ||
      contested.test(s.p.text)
    )
      return
    if (!s.row.text.split(clauses).some((t) => cues[kind].test(t) && !contested.test(t))) return
    const tag = kind + '/' + s.key
    if (known.has(tag)) return
    if (method === 'review' && !supported(kind, s.p.text, a, b)) return
    known.add(tag)
    held.push([kind, a.key, b.key, s.key, method])
    const label = kind === 'compare' && similar.test(s.p.text) ? '共同点' : names[kind]
    if (!links.some((l) => l.kind === kind && l.from === a.p.id && l.to === b.p.id))
      links.push({ from: a.p.id, to: b.p.id, kind, label })
    if (a.hub === b.hub) return
    const joins = {
      from: a.hub.id,
      to: b.hub.id,
      fromPoint: a.p.id,
      toPoint: b.p.id,
      kind,
      label,
      verified: true,
    }
    if (s.p.text.length <= 62 && eligible(s.p.text) && safe(s.p.text)) joins.statement = s.p.text
    if (kind === 'compare') {
      const [x, y] = terms(s.p.text, s.route?.comparison)
      if (
        x &&
        y &&
        [x, y].every(
          (v) => v.length >= 2 && v.length <= 18 && s.p.text.includes(v) && eligible(v) && safe(v),
        ) &&
        method === 'speech'
      ) {
        joins.fromTitle = x
        joins.toTitle = y
      }
    }
    resolved.push(joins)
    if (kind === 'compare') {
      const extra = [...index.values()].find(
        (t) =>
          t.row.sourceId === s.row.sourceId &&
          t.key !== s.key &&
          !generic.test(t.p.text) &&
          !contested.test(t.p.text) &&
          t.p.text.length <= 44 &&
          /共同|都|同样|皆|同一/u.test(t.p.text),
      )
      if (extra && eligible(extra.p.text) && safe(extra.p.text)) joins.statement = extra.p.text
      if ([...index.values()].some((t) => t.p.id === active && t.row.sourceId === s.row.sourceId))
        bound.set(s.row.sourceId, { ...joins, focus: active })
    }
  }
  if (validBonds(prior))
    for (const [kind, a, b, s, method, refs] of prior)
      if (!refs) add(kind, index.get(a), index.get(b), index.get(s), method)
  for (const q of review?.joins || []) {
    const exact = (id, text) => byTopic.get(id)?.find((t) => t.p.text.includes(text))
    const a = exact(q.from, q.a),
      b = exact(q.to, q.b),
      s = exact(q.witness, q.cue)
    if (s && a && b && a.pos <= s.pos && b.pos <= s.pos) add(q.kind, a, b, s, 'review')
  }
  for (const trigger of index.values()) {
    if (known.has('compare/' + trigger.key) || !compares.test(trigger.p.text)) continue
    const result = resolve(trigger, list)
    if (result) add('compare', ...result, trigger, 'speech')
  }
  const { audit, affinities } = linkProofs({
    prior: validBonds(prior) ? prior : [],
    index,
    review: relationReview,
    links,
    resolved,
    held,
  })
  const relationPoints = [...index.values()].map((t) => ({
    key: t.key,
    topic: t.topic,
    at: t.row.order ?? t.pos,
    label: t.label,
    text: t.p.text,
  }))
  return {
    relationPoints,
    relationAudit: audit,
    affinities,
    bonds: held.slice(-300),
    connections: resolved,
    bridge: [...bound.values()].at(-1),
  }
}

// Project independently validated knowledge edges into the same overview.
// References are navigation only. Keep parallel edges with different semantics.
export function regionLinks(branches, links, extra = []) {
  const parents = new Map(),
    out = [],
    seen = new Set()
  for (const b of branches) {
    parents.set(b.id, b.id)
    for (const g of b.groups) {
      parents.set(g.id, b.id)
      for (const p of g.items) parents.set(p.id, b.id)
    }
  }
  const append = (item) => {
    if (!item.from || !item.to || item.from === item.to) return
    const key = [item.kind, item.from, item.to].join('/')
    if (seen.has(key)) return
    seen.add(key)
    out.push(item)
  }
  for (const e of extra) append(e)
  for (const e of links) {
    // Keep explicitly labelled shared terms available for navigation. They
    // are never candidates for a causal edge or a comparison take.
    if (e.kind === 'local' || (e.kind === 'reference' && !/^同谈·.{4,12}$/u.test(e.label))) continue
    append({
      kind: e.kind,
      label: e.label,
      from: parents.get(e.from),
      to: parents.get(e.to),
      fromPoint: e.from,
      toPoint: e.to,
      verified: true,
    })
  }
  return out
}
