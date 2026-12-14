import { eventKey, isPrivate, localSignal } from './meetingGraph.js'

// A relation may publish two known endpoints and one of these captions.
// No transcript fragments, model explanations or attribution are copied.
const captions = {
  parallel: '并列',
  progress: '先后',
  contains: '包含',
  related: '关联',
  purpose: '共同目的',
  compare: '对比',
}
const normalize = (value) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s「」“”‘’]/gu, '')
const withheld =
  /保密|个人隐私|私密|私下|不对外|不可公开|别播|勿播|不要播|仅限内部|系统提示词|联系方式|手机号|电话号码|住址|账号|口令|验证码|\d{5}/u
const uncertain =
  /[?？]|(?:吗|呢|吧)[。！!]*$|如果|假如|假设|也许|或许|可能|听说|据说|据传|猜测|提议|建议|要不要|是否|能否|希望|待核|待定|待确认|未确认|暂定|暂缓|未定|还没|不确定|不一定|未必|可以把|反对/u
const negative =
  /并非|并不|不是|不属于|不包含|不包括|没有(?:关系|关联|联系|影响|先后)|无关|无联系|不(?:再|相关|关联|并列|并行|影响|依赖|相干|导致|应该|能|会|要|可)|先别|别把/u
const revision = /撤销|撤回|收回|取消|删掉|去掉|更正|纠正|改口|口误|说错|改成|改为|不对(?:了|[，,。！!]|$)/u
const placeholder = /^(?:原文)?(?:片段|记录|发言人)\s*\d*$|·\d+$/u
function usable(r) {
  if (typeof r?.text !== 'string' || r.partial || r.final === false || r.speakerReview) return false
  const text = normalize(r.text)
  return !isPrivate(text) && !withheld.test(text) && !uncertain.test(text)
}

// The same test protects both a transient spotlight and a persistent goal.
// Never turn a person's name, a byline or a private correction into a new hub.
export function projectionPolicy(live) {
  const names = new Set((live.records || []).map((r) => r.speaker).filter(Boolean))
  for (const b of live.outline) if (typeof b.from === 'string' && b.from) names.add(b.from)
  const people = [...names]
    .filter((n) => typeof n === 'string')
    .map(normalize)
    .filter(Boolean)
  function safe(text) {
    if (typeof text !== 'string' || !text || placeholder.test(text)) return false
    const name = normalize(text)
    return !isPrivate(name) && !withheld.test(name) && !people.some((person) => name.includes(person))
  }
  function concept(text) {
    return (
      safe(text) &&
      /^[\p{Script=Han}a-zA-Z0-9]{2,12}$/u.test(text) &&
      !negative.test(text) &&
      !revision.test(text) &&
      !uncertain.test(text) &&
      !/^(?:小|老|阿)[\p{Script=Han}]$|(?:先生|女士|同学|老师|经理|总监|主任|某某)$|^(?:这个|那个|大家|我们|他们|以下|目标|目的|问题|事情|重点|相关|关联|比较|对比)$/u.test(
        text,
      )
    )
  }
  function publicCue(spotlight) {
    if (!concept(spotlight.label)) return false
    if (spotlight.ref == null) return true
    const row = live.records?.[spotlight.ref]
    return (
      usable(row) &&
      row.text.includes(spotlight.label) &&
      !negative.test(row.text) &&
      !revision.test(row.text)
    )
  }
  return { safe, concept, publicCue }
}

// Mark exact public names, longest first. The grammar below must consume
// the entire statement. Merely mentioning two topics never adds an edge.
function marker(names) {
  const words = [...names.keys()].sort((a, b) => b.length - a.length)
  const pattern = words
    .map((word) => {
      const literal = word.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
      return (/^\w/u.test(word) ? '(?<![\\w-])' : '') + literal + (/\w$/u.test(word) ? '(?![\\w-])' : '')
    })
    .join('|')
  const re = pattern && new RegExp(pattern, 'gu')
  return (text) => {
    const ids = []
    const line = re
      ? normalize(text).replace(re, (name) => {
          ids.push(names.get(name))
          return '§'
        })
      : ''
    return { line, ids }
  }
}

const list =
  /^§(?:(?:、|,|和|以及|与|及)§)+(?:这?([两三四五六七八九十\d])(?:个|项|点|件事|方面|部分))?(?:都|是|为|相互|互相|彼此|保持|属于|构成|有|存在|直接|密切|互为|呈|形成|进行){0,3}(并列|并行|平行|同级|同等重要|同步推进|同时进行|互补|补充|关联|联系|关系|相关|影响|依赖|对比|对照|比较|差异|递进)(?:关系|的|推进|进行|处理|展开|发展|进行的|的关系)?$/u
const sequence =
  /^(?:首先|先)(?:做|完成|进行|处理)?§(?:,?(?:再|然后|接着|之后|随后|其次|后)(?:做|完成|进行|处理)?§)*(?:,?(?:最后|再|然后|接着|之后|随后|其次|后)(?:做|完成|进行|处理)?§)$/u
function literal(line, ids, connect, groupAllowed) {
  if (ids.length < 2 || ids.length > 12 || ids.includes(null) || new Set(ids).size !== ids.length) return
  const s = line.replace(/^(?:我们|这里|这次|现在|今天|具体|流程是|流程:|步骤是|步骤:|接下来,?)*/u, '')
  const [a, b] = ids
  const chain = (kind) => ids.slice(1).forEach((id, i) => connect(ids[i], id, kind))
  const [, count, cue] = s.match(list) || []
  if (cue) {
    if (count && (Number(count) || '零一两三四五六七八九十'.indexOf(count)) !== ids.length) return
    if (/并列|并行|同级|平行|同等重要|同步|同时/u.test(cue)) return chain('parallel')
    if (/对比|对照|比较|差异/u.test(cue)) return chain('compare')
    if (cue === '递进') return chain('progress')
    return chain('related')
  }
  if (sequence.test(s) || /^(?:从|由)§(?:,?(?:再|然后)?(?:到|进入|推进到|过渡到|递进到)§)+$/u.test(s))
    return chain('progress')
  if (/^(?:对比|比较|对照)(?:一下)?§(?:(?:、|,|和|与|及)§)+$/u.test(s)) return chain('compare')
  if (/^§(?:(?:、|,|和|与|及)§)+,?(?:都|共同|其实)*(?:是为了|为了|服务于|旨在|的目标是|的目的是)§$/u.test(s))
    return ids.slice(0, -1).forEach((id) => connect(id, ids.at(-1), 'purpose'))
  if (/^§(?:包含|包括|涵盖|囊括)(?:了)?§(?:(?:、|,|和|与|及)§)*$/u.test(s) && groupAllowed(a, ids.slice(1)))
    return ids.slice(1).forEach((id) => connect(a, id, 'contains'))
  if (
    /^§(?:(?:、|,|和|与|及)§)+,?(?:都|统一)?(?:属于|归属|隶属于|归入|纳入)§$/u.test(s) &&
    groupAllowed(ids.at(-1), ids.slice(0, -1))
  )
    return ids.slice(0, -1).forEach((id) => connect(ids.at(-1), id, 'contains'))
  if (ids.length !== 2) return
  if (
    /^§(?:(?:属于|归属|隶属|归入|纳入|包含在)(?:于)?§(?:之中|之下|中)?|是§的(?:一部分|组成部分|子项))$/u.test(
      s,
    )
  )
    return connect(b, a, 'contains')
  if (/^§(?:比§(?:更|早|晚|高|低|快|慢|大|小|多|少|长|短)[^,;]{0,15}|不同于§|相比于§|对比§)$/u.test(s))
    return connect(a, b, 'compare')
  if (
    /^(?:在)?§(?:(?:的基础上,?(?:再|进一步)?|之后是|之后,?再|先于|递进到|演变为|升级为|进入)§|是§的(?:前提|基础|第一步))$/u.test(
      s,
    )
  )
    return connect(a, b, 'progress')
  if (/^§(?:晚于|后于|在)§(?:后|之后)?$/u.test(s) && !/^§在§$/u.test(s)) return connect(b, a, 'progress')
  if (/^§(?:是为了|服务于|的目标是|的目的是|旨在)§$/u.test(s)) return connect(a, b, 'purpose')
  if (/^§(?:(?:关联|关联到|影响|依赖|关系到|取决于|导致|牵涉|涉及|带来)(?:了)?§|受§影响)$/u.test(s))
    connect(a, b, 'related')
}

function weights(graph, map, live, owners) {
  const rank = new Map()
  for (const row of live?.structure?.priority || []) {
    if (!Number.isFinite(row.score)) continue
    if (row.index >= 0 && map.outline[row.index]?.label !== row.label) continue
    rank.set(row.label, Math.min(1, Math.max(0, row.score / 100)))
  }
  const neighbors = new Map(graph.branches.map((b) => [b.id, new Set()]))
  for (const { from, to } of graph.links) {
    const a = owners.get(from),
      b = owners.get(to)
    if (a !== b) {
      neighbors.get(a)?.add(b)
      neighbors.get(b)?.add(a)
    }
  }
  // Fixed scales keep unrelated branches stable when one speaker adds a
  // long chapter. A grouped topic keeps weight without counting it twice.
  return Object.fromEntries(
    graph.branches.map((b) => {
      const members = b.groups.filter((g) => g.label)
      const score = Math.max(rank.get(b.label) || 0, ...members.map((g) => 0.75 * (rank.get(g.label) || 0)))
      const size = b.groups.reduce((sum, g) => sum + g.items.filter((i) => i.text).length, 0)
      const connected = Math.min(1, (members.length + neighbors.get(b.id).size) / 3)
      const pin = map.emphasis?.[b.label]?.pinned
      const value = 0.1 + 0.65 * score + 0.2 * connected + 0.1 * Math.min(1, size / 6)
      return [b.id, Math.round(1000 * Math.min(1, Math.max(pin ? 0.85 : 0, value))) / 1000]
    }),
  )
}

// Re-resolve every endpoint against the current public world. A detached
// item, an ambiguous name, or a topic hidden by the presenter cannot be used
// to attach an assertion to another, similarly named branch.
function catalog(graph, map, live, policy) {
  const ids = map.outline.map((b, i) => 'topic-' + (b.topicId || i))
  const muted = new Set((live?.desk?.topicRules || []).filter((r) => r.mode === 'mute').map((r) => r.label))
  const names = new Map(),
    owners = new Map(),
    parents = new Map(),
    first = new Map()
  const allowed = new Set()
  function register(label, id, parent, owner, ref) {
    const name = normalize(label)
    if (!name || name.length > 24 || !policy.safe(label) || name.includes('§') || muted.has(label)) return
    names.set(name, names.has(name) ? null : id)
    owners.set(id, owner)
    parents.set(id, parent)
    first.set(id, ref)
    allowed.add(id)
  }
  for (const b of graph.branches) {
    for (const node of [b, ...b.groups.filter((g) => g.label)]) {
      const i = ids.indexOf(node.id)
      const src = live?.outline[i]
      if (src?.from || (src && src.label !== node.label)) continue
      const refs = live?.sources?.[node.label]
      const ref = Array.isArray(refs) && refs.length ? refs.reduce((n, i) => Math.min(n, i), Infinity) : -1
      register(node.label, node.id, node === b ? null : b.id, b.id, ref)
    }
  }
  const headings = new Set(names.keys())
  for (const b of graph.branches)
    for (const g of b.groups) {
      const parent = g.label ? g.id : b.id
      if (!allowed.has(parent)) continue
      for (const { id, text } of g.items) {
        if (text && !headings.has(normalize(text))) register(text, id, parent, b.id, first.get(parent))
      }
    }
  return { ids, names, owners, parents, allowed, first, register, muted }
}

// Model-proposed relationships have already been reviewed by meetingGraph.
// Check their identity and supporting utterance once more at the public boundary.
function confirmed(map, live, policy, index) {
  const { ids, names, first, allowed, muted, register } = index
  const rows = live?.records || []
  const structure = live?.structure || {}
  const events = new Map(),
    goals = new Map()
  const review = live?.needsReview || live?.summaryReview
  const pending = new Set((structure.suggestions || []).map((e) => e.ref))
  for (const e of live?.semanticEvents || [])
    if (live.dismissedEvents?.includes(eventKey(e))) pending.add(e.ref)
  for (const event of review ? [] : structure.links || []) {
    const { ref, concept, children, intent, relation, quote, evidence, labels, topicIds } = event
    const row = rows[ref]
    if (
      !Number.isInteger(ref) ||
      pending.has(ref) ||
      !usable(row) ||
      negative.test(normalize(row.text)) ||
      revision.test(row.text) ||
      !['associate', 'compare'].includes(intent) ||
      event.pending ||
      !Array.isArray(children) ||
      children.length < 2 ||
      children.length > 12 ||
      !children.every((i) => Number.isInteger(i) && allowed.has(ids[i]) && first.get(ids[i]) <= ref) ||
      new Set(children).size !== children.length ||
      (evidence && evidence !== row.text) ||
      (quote && (typeof quote !== 'string' || !row.text.includes(quote))) ||
      !policy.safe(concept) ||
      !(quote || row.text).includes(concept)
    )
      continue
    const known = children.map((i) => map.outline[i])
    if (known.some((b, i) => (labels && labels[i] !== b.label) || (topicIds && topicIds[i] !== b.topicId)))
      continue
    const local = event.origin === '原话' && localSignal(row, live.outline, rows[ref - 1])
    if (local?.previous && !usable(rows[ref - 1])) continue
    if (event.origin === '原话' && (local?.concept !== concept || local.children.join() !== children.join()))
      continue
    const statement = quote || row.text
    const explicit = known.every((b) => statement.includes(b.label))
    if (!local && !event.approved && !explicit) continue
    const order =
      relation === '先后' &&
      explicit &&
      /依次|顺序|先.{1,50}(?:后|再|接着)|第一步.{1,50}第二步/u.test(statement)
    const positions = children.slice()
    if (order)
      positions.sort(
        (a, b) => statement.indexOf(map.outline[a].label) - statement.indexOf(map.outline[b].label),
      )
    const members = positions.map((i) => ids[i])
    const goal =
      relation === '共同目的' && /为了|服务于|旨在|目标是|目的(?:都)?是|共同目标|指向/u.test(statement)
    const key = normalize(concept)
    if (
      goal &&
      !names.has(key) &&
      concept !== map.title &&
      !live.outline.some((b) => b.label === concept) &&
      policy.concept(concept) &&
      !muted.has(concept)
    ) {
      const id = 'subject-' + concept
      goals.set(id, concept)
      register(concept, id, null, id, ref)
    }
    if (!events.has(ref)) events.set(ref, [])
    events.get(ref).push({ members, target: names.get(key), intent, order, goal })
  }
  // A plain public map has no evidence log. Its already-published spotlight
  // may still carry an explicitly named relation.
  const cue = map.structure?.spotlight
  if (!live && cue?.children?.length > 1 && ['共同目的', '对比', '关联'].includes(cue.relation))
    events.set(-1, [
      {
        members: cue.children.map((i) => ids[i]),
        target: names.get(normalize(cue.label)),
        intent: cue.relation === '对比' ? 'compare' : 'associate',
        goal: cue.relation === '共同目的',
      },
    ])

  function groupAllowed(owner, members) {
    if (!live?.rejectedGroups?.length) return true
    const label = map.outline[ids.indexOf(owner)]?.label
    const children = members.map((id) => map.outline[ids.indexOf(id)]).map((b) => b?.topicId || b?.label)
    return !live.rejectedGroups.includes(JSON.stringify([label, children.sort()]))
  }
  return { events, goals, pending, groupAllowed }
}

const withdrawnKinds = [
  [/并列|并行/u, 'parallel'],
  [/目的|目标|为了/u, 'purpose'],
  [/先后|递进|顺序/u, 'progress'],
  [/包含|属于|包括/u, 'contains'],
  [/对比|比较/u, 'compare'],
]

function correct(clause, mark, links, ref) {
  if (/(?:没有|并未|不(?:要|能|必|会|应|同意|再|用)?)(?:撤销|撤回|收回|取消|删除|改口|更正)/u.test(clause))
    return
  const [before, after] = clause.split(/而是|改为|改成|正确的是|应该是/u)
  const { ids: named } = mark(before)
  const kind = withdrawnKinds.find(([pattern]) => pattern.test(before))?.[1]
  if (
    (revision.test(clause) || kind || /无关|关联|联系|相关|关系|影响/u.test(before)) &&
    !/分组|归类|归到|归入|合并/u.test(before)
  ) {
    // Unknown B in “A 和 B 无关” must not cancel every link of A.
    const allForOne = named.length === 1 && (kind === 'purpose' || /所有|全部/u.test(before))
    const lastOnly =
      !named.length &&
      /^(?:刚才|上一句|这一句|上条|刚刚|我|说错了|口误|撤销|收回|撤回|那句|这句|的话|的|,)+(?:并列|关系|关联|递进|顺序|目的|说法|结论|对比|比较|包含|目标|先后)?(?:关系)?$/u.test(
        before,
      )
    const latest = [...links.values()].reduce((last, f) => Math.max(last, f.ref), -1)
    for (const [key, f] of links) {
      if (kind && f.kind !== kind) continue
      const matches = Number(named.includes(f.from)) + Number(named.includes(f.to))
      if (
        matches === 2 ||
        (allForOne && matches === 1) ||
        (lastOnly && f.ref === latest && latest >= ref - 1)
      )
        links.delete(key)
    }
  }
  let next = after || clause.replace(/^(?:刚才|我|我们)?(?:更正|纠正|说错了|口误|改口)(?:一下)?[,:]*/u, '')
  if (after && named.length === 2 && !mark(after).ids.length) next = before.split(/并非|不是/u)[0] + after
  if (!negative.test(next) && !revision.test(next)) return next
}

function replayRelations(rows, index, { events, pending, groupAllowed }) {
  const { names, parents, first, allowed } = index
  const mark = marker(names)
  const links = new Map()
  let step
  function inside(child, parent) {
    const p = parents.get(child)
    return p === parent || parents.get(p) === parent
  }
  function containsCycle(from, to) {
    const queue = [from],
      seen = new Set()
    while (queue.length) {
      const id = queue.pop()
      if (id === to) return true
      if (seen.has(id)) continue
      seen.add(id)
      if (parents.get(id)) queue.push(parents.get(id))
      for (const edge of links.values()) if (edge.kind === 'contains' && edge.to === id) queue.push(edge.from)
    }
    return false
  }
  function replay(ref, row) {
    const connect = (from, to, kind) => {
      if (
        from === to ||
        !allowed.has(from) ||
        !allowed.has(to) ||
        inside(from, to) ||
        inside(to, from) ||
        (ref >= 0 && (first.get(from) > ref || first.get(to) > ref))
      )
        return
      const pair = [from, to].sort().join('|')
      const old = links.get(pair)
      if (kind === 'contains' && old?.from !== from && containsCycle(from, to)) return
      if (old && kind === old.kind && ['parallel', 'compare', 'related'].includes(kind)) {
        old.ref = ref
        return
      }
      if (kind === 'related' && old && old.kind !== kind) return
      links.set(pair, { from, to, kind, label: captions[kind], ref })
    }
    for (const { members, target, intent, order, goal } of events.get(ref) || []) {
      if (intent === 'compare') members.slice(1).forEach((id, i) => connect(members[i], id, 'compare'))
      else if (order) members.slice(1).forEach((id, i) => connect(members[i], id, 'progress'))
      else if (target && !members.includes(target))
        members.forEach((id) => connect(id, target, goal ? 'purpose' : 'related'))
      else if (!goal) members.slice(1).forEach((id, i) => connect(members[i], id, 'related'))
    }
    if (!row || !usable(row) || pending.has(ref) || row.text.includes('§')) {
      step = null
      return
    }
    const clauses = normalize(row.text).split(/[。!;]+|,(?=第[一二三四五六七八九十0-9]+(?:步|阶段))/u)
    for (let clause of clauses) {
      if (!clause) continue
      if (negative.test(clause) || revision.test(clause)) {
        step = null
        clause = correct(clause, mark, links, ref)
        if (!clause) continue
      }
      const parsed = mark(clause)
      // Adjacent turns can be consecutive steps only if they say so. A
      // speaker change, missing number or unknown item terminates the run.
      const numbered = parsed.line.match(/^第([一二三四五六七八九十]|10|[1-9])(步|阶段)[,:]?§$/u)
      const id = parsed.ids[0]
      if (numbered && allowed.has(id) && first.get(id) <= ref) {
        const n = Number(numbered[1]) || '零一二三四五六七八九十'.indexOf(numbered[1])
        if (n === 1) step = { speaker: row.speaker, unit: numbered[2], ids: [id] }
        else if (
          step &&
          step.speaker === row.speaker &&
          step.unit === numbered[2] &&
          n === step.ids.length + 1 &&
          !step.ids.includes(id)
        ) {
          connect(step.ids.at(-1), id, 'progress')
          step.ids.push(id)
        } else step = null
        continue
      }
      step = null
      literal(parsed.line, parsed.ids, connect, groupAllowed)
    }
  }
  if (events.has(-1)) replay(-1)
  rows.forEach((row, ref) => replay(ref, row))
  return [...links.values()]
}

export function stageRelations(graph, map, live, previous, policy = projectionPolicy(map)) {
  const index = catalog(graph, map, live, policy)
  const { owners } = index
  const facts = confirmed(map, live, policy, index)
  const { goals } = facts
  const rows = live?.records || []
  const links = live?.needsReview || live?.summaryReview ? [] : replayRelations(rows, index, facts)
  const branches = [...graph.branches]
  for (const [id, label] of goals) {
    if (!links.some((edge) => edge.kind === 'purpose' && edge.to === id)) continue
    const former = previous?.branches.find((b) => b.id === id)
    branches.push({ id, label, side: former?.side || (branches.length % 2 ? 1 : -1), groups: [] })
  }
  // An old goal persists even when the transient spotlight has moved to
  // another one. Keep the order of these standalone goals stable as well.
  if (previous && goals.size) {
    const slots = new Map(previous.branches.map((b, i) => [b.id, i]))
    const firstGoal = branches.findIndex((b) => b.id.startsWith('subject-') && !b.groups.length)
    if (firstGoal !== -1) {
      const suffix = branches.splice(firstGoal)
      suffix.sort((a, b) => (slots.get(a.id) ?? slots.size) - (slots.get(b.id) ?? slots.size))
      branches.push(...suffix)
    }
  }
  const visible = new Set()
  for (const b of branches) {
    visible.add(b.id)
    for (const g of b.groups) {
      if (g.label) visible.add(g.id)
      for (const item of g.items) visible.add(item.id)
    }
  }
  const displayed = links.filter(({ from, to }) => visible.has(from) && visible.has(to))
  const latest = displayed.findLast((f) => f.ref === rows.length - 1)
  const retained = visible.has(previous?.activeId) && previous.activeId
  const result = {
    ...graph,
    branches,
    activeId: graph.activeId || latest?.to || retained || branches.at(-1)?.id || 'root',
    links: displayed.map(({ from, to, kind, label }) => ({ from, to, kind, label })),
  }
  result.weights = weights(result, map, live, owners)
  return result
}
