import { headingTerms, publicTerms } from './publicTerms.js'
import { validRef } from './evidence.js'
import { subjectAliases, subjectEvidence } from './subjectRank.js'

// A collection is a reading aid on the public plane. It grants no parent
// edge or lookup permission. Only independent scoped claims below it, never
// navigation links or word counts, can give it visual priority.
const risk =
  /不是|不再|并非|无关|撤回|更正|纠正|口误|别提|不要|保密|私下|不公开|据说|可能|假设|不确定|误写|取消展示/u
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null

// A two-character noun can be shared across unrelated fields. Use a second
// shared, independently grounded subject to decide which headlines belong
// together. A single matching verb, suffix particle or number is too weak.
function scopedHits(term, list, evidence) {
  if (!segmenter || term.length !== 2 || list.length < 3) return list
  const scopes = list.map(({ branch, members }) => {
    const words = new Set()
    for (const p of members.slice(1)) {
      for (const ref of p.refs) {
        const row = evidence.get(ref.sourceId)
        if (!row || row.provisional || row.verifiedShort) continue
        const raw = row.text.slice(ref.start, ref.end)
        if (!raw.includes(term)) continue
        for (const { segment: word } of segmenter.segment(branch.label + ' ' + p.label)) {
          if (!/^[\p{Script=Han}]{2,8}$/u.test(word) || word === term || !raw.includes(word)) continue
          if (
            /^(?:研究|进行|了解|影响|管理|关注|解决|相关|发现|当前|可能|需要|提出|通过|情况|工作|内容|变化|计划|安排|完成|因为|所以|我们|怎么|时候|大家|各位|时间|具体|可以|不同|一些|一起|应该|部门|技术|要求|这个|主题|问题|比如|自己|案例|公司|重点|产品|公开|已经|一个|介绍|方向|发展|采用|指出|讨论|当时|说明|这是|方法|提到|设计|结果|方面|阶段|环节|领域|都是|改善|提高|主要|项目|是否|准备|方案|开始|需要|才能|分析|建立|包括)$/u.test(
              word,
            )
          )
            continue
          words.add(word)
        }
        // A consistently named code or regulation is a separate witness.
        for (let at = raw.indexOf(term); at >= 0; at = raw.indexOf(term, at + term.length)) {
          const prefix = raw[at - 1]
          if (prefix && /[原超微多副单双高低冷热大中小]/u.test(prefix) && p.label.includes(prefix + term))
            words.add(prefix + term)
          const suffix = raw[at + term.length]
          if (suffix && /[法条例制率局院所站权型]/u.test(suffix)) words.add(term + suffix)
        }
      }
    }
    return words
  })
  // Keep one unambiguous connected context. Never coalesce two disjoint
  // uses of the same noun merely because both have evidence.
  const components = []
  const pending = new Set(scopes.keys())
  for (const first of pending) {
    const ids = [first]
    pending.delete(first)
    for (const i of ids) {
      for (const j of pending)
        if ([...scopes[i]].some((w) => scopes[j].has(w))) {
          ids.push(j)
          pending.delete(j)
        }
    }
    components.push(ids)
  }
  components.sort((a, b) => b.length - a.length)
  const chosen =
    components.find((ids) => ids.some((i) => list[i].known)) ||
    (components[0]?.length !== components[1]?.length && components[0])
  return list.filter((_, i) => chosen && chosen.includes(i))
}
function proof(node, term, evidence) {
  for (const ref of node.refs) {
    if (!validRef(ref, evidence)) continue
    const row = evidence.get(ref.sourceId)
    if (row.provisional || row.verifiedShort) continue
    const source = row.text.slice(ref.start, ref.end)
    if (risk.test(source) || risk.test(node.label)) continue
    if (/^[A-Z]/u.test(term)) {
      if (source.match(/[A-Za-z0-9_-]+/gu)?.includes(term)) return ref.sourceId
    } else if (source.includes(term)) return ref.sourceId
  }
}

export function collectSubjects({ branches, nodes, evidence, links, actions, protect, previous, key, safe }) {
  const result = { branches, weights: {}, subjects: [] }
  if (branches.length < 3) return result
  const forbidden = new Set(links.filter((e) => e.kind !== 'reference').flatMap((e) => [e.from, e.to]))
  const veto = new Set(
    actions
      .filter((a) => a.op === 'reject')
      .flatMap((a) => (a.refs || []).filter((ref) => validRef(ref, evidence)).map((ref) => ref.sourceId)),
  )
  const prior = new Map()
  for (const b of previous?.branches || []) {
    if (!b.collection) continue
    for (const group of b.groups) prior.set(group.id, b.label)
  }
  const candidates = new Map(),
    eligible = [],
    mentioned = new Map()
  for (const branch of branches) {
    const body = branch.groups[0]
    if (
      branch.role !== 'topic' ||
      branch.core ||
      branch.groups.length !== 1 ||
      body.label ||
      !body.items.length ||
      body.items.length > 6 ||
      body.items.some((p) => p.formula || p.variable || p.mark)
    )
      continue
    const members = [branch, ...body.items].map((p) => nodes.get(p.id))
    if (
      members.some(
        (n) =>
          !n ||
          n.names ||
          n.generated ||
          n.mathematical ||
          n.status !== 'confirmed' ||
          !n.refs?.length ||
          n.refs.some((ref) => veto.has(ref.sourceId)),
      )
    )
      continue
    // Preserve explicit topic-level edges. Point endpoints survive an
    // index unchanged and remain independently addressable inside it.
    if (forbidden.has(branch.id)) continue
    const locked = [branch, ...body.items].some((n) => protect.has(n.id))
    if (locked && !prior.has(branch.id)) continue
    const terms = headingTerms(branch.label.replace(/（\d+）$/u, ''))
    for (const token of branch.label.match(/[A-Za-z0-9_-]+/gu) || [])
      if (/^[A-Z][A-Z0-9-]{1,9}$/u.test(token)) terms.push(token)
    eligible.push({ branch, members, terms: new Set(terms), locked })
    for (const term of terms) if (!candidates.has(term) && safe(term)) candidates.set(term, [])
    for (const term of new Set(body.items.flatMap((p) => publicTerms(p.text)))) {
      if (
        /^(?:邀请|要求|开始|参加|看到|讨论|发现|出现|取消|讲述|公开|建议|同意|进行|影响|研究|关注|提出|大家|可能)/u.test(
          term,
        )
      )
        continue
      mentioned.set(term, (mentioned.get(term) || 0) + 1)
    }
  }
  for (const [term, count] of mentioned) if (count >= 3 && safe(term)) candidates.set(term, [])
  const canonical = subjectAliases(candidates.keys(), evidence, veto)
  for (const alias of canonical.keys()) candidates.delete(alias)
  const rank = subjectEvidence(eligible, evidence, links, canonical)
  for (const [term, hits] of candidates) {
    const variants = [
      term,
      ...Array.from(canonical)
        .filter(([, full]) => full === term)
        .map(([alias]) => alias),
    ]
    for (const entry of eligible) {
      const { members, terms, locked, branch } = entry
      const known = prior.get(branch.id) === term
      if (!known && locked) continue
      const heading = variants.map((s) => terms.has(s) && proof(members[0], s, evidence)).find(Boolean)
      // A two-character match in a paragraph alone is too weak.
      const point =
        !heading &&
        variants
          .filter((s) => s.length > 2)
          .flatMap((s) => members.slice(1).map((p) => p.label.includes(s) && proof(p, s, evidence)))
          .find(Boolean)
      const source = heading || point
      if (source) hits.push({ branch, members, source, known, heading: !!heading })
    }
    if (variants.length === 1) candidates.set(term, scopedHits(term, hits, evidence))
  }
  const merits = new Map()
  for (const [term, list] of candidates) if (list.length >= 3) merits.set(term, rank(term, list))
  const claimed = new Map()
  const score = ([term, list]) =>
    (merits.get(term)?.core ? 150 : 0) +
    (list.some((h) => h.known) ? 100 : 0) +
    Math.min(5, term.length) * 2 +
    Math.min(6, list.length) +
    list.filter((h) => h.heading).length
  for (const [term, all] of [...candidates]
    .filter(([, list]) => list.length >= 3)
    .sort((a, b) => score(b) - score(a))) {
    const hits = all
      .filter((h) => !claimed.has(h.branch.id))
      .sort((a, b) => Number(b.known) - Number(a.known) || Number(b.heading) - Number(a.heading))
      .slice(0, 6)
    const minimumHeadings = term.length <= 2 ? 3 : mentioned.get(term) >= 3 ? 0 : 1
    if (
      new Set(hits.map((h) => h.source)).size < 3 ||
      new Set(hits.filter((h) => h.heading).map((h) => h.source)).size < minimumHeadings
    )
      continue
    const priority = rank(term, hits)
    const diagnostic = { term, ...priority }
    result.subjects.push(diagnostic)
    if (!priority.core && branches.length < 8 && !hits.some((h) => h.known)) continue
    // Use a new identity if an old collection lost all its original members.
    const first = hits[0].branch
    const old = previous?.branches.find((b) => b.collection && b.label === term)
    const id = old && hits.some((h) => h.known) ? old.id : key('\0subjects:' + term + ':' + first.id)
    diagnostic.id = id
    const collection = {
      id,
      collection: true,
      label: term,
      ...(priority.core ? { core: true } : {}),
      subtitle: (priority.core ? '跨段重点' : '同谈') + ' · ' + hits.length + ' 处',
      side: first.side,
      groups: [],
      role: 'navigation',
    }
    result.weights[id] = priority.core ? (priority.cooled ? 0.82 : 1) : 0.58 + 0.06 * hits.length
    for (const { branch } of hits) claimed.set(branch.id, collection)
  }
  if (!claimed.size) return result
  result.branches = []
  for (const branch of branches) {
    const collection = claimed.get(branch.id)
    if (!collection) result.branches.push(branch)
    else {
      if (!collection.groups.length) result.branches.push(collection)
      collection.groups.push({ id: branch.id, label: branch.label, items: branch.groups[0].items })
    }
  }
  return result
}

// A completed return cue can select an existing subject even if the
// summariser correctly decides the line contains no new assertion.
export function returnTarget(row, evidence, branches, visibleNodes) {
  if (!row || row.provisional || row.verifiedShort || evidence.get(row.sourceId) !== row) return
  const spoken = row.text.trim()
  if (spoken.length > 40 || risk.test(spoken)) return
  const cue =
    /^(?:我们|接下来|现在|好[，,]?)?(?:再)?(?:回到|回头说说|接着谈|再看|再讲|再拿|拿)(?:刚才的|前面的)?([\p{Script=Han}A-Za-z]{2,12}?)(?:这个|这一|那个)?(?:个案|案例|案|话题|问题|例子|部分)?(?:继续说一下|继续讲|来说|再说一下)?[。.!！]?$/u.exec(
      spoken,
    )
  if (!cue) return
  const term = cue[1]
  const matches = branches.filter((b) => b.collection && b.label === term)
  if (matches.length) return matches.length === 1 ? matches[0] : undefined
  if (term.length >= 3) {
    const bySubject = branches.filter(
      (b) =>
        b.arc &&
        b.groups.filter((g) => g.label.includes(term) || g.items.some((p) => p.text.includes(term))).length >=
          2,
    )
    if (bySubject.length === 1) return bySubject[0]
  }
  // Multiple contributions sometimes live under one heading. No collection
  // is needed to revisit it. Require an unambiguous, published heading and
  // two independent earlier mentions for a partial title match.
  if (!visibleNodes || term.length < 3) return
  const direct = branches.filter((b) => {
    if (b.collection || b.role !== 'topic' || !headingTerms(b.label).includes(term)) return false
    const refs = new Set()
    for (const ref of visibleNodes.get(b.id)?.refs || []) {
      if (ref.sourceId === row.sourceId || !validRef(ref, evidence)) continue
      const record = evidence.get(ref.sourceId)
      const source = record.text.slice(ref.start, ref.end)
      if (record.provisional || record.verifiedShort || risk.test(source) || !source.includes(term)) continue
      refs.add(ref.sourceId)
    }
    return refs.size >= (b.label === term ? 1 : 2)
  })
  return direct.length === 1 ? direct[0] : undefined
}
