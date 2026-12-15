// The outline stores evidence at its original granularity. An arc is only
// a location on the reading surface, never a parent/child factual assertion.
import { evidenceLinks } from './connections.js'
import { matchRegions, stabilizeReview } from './regionStability.js'
import { hiddenSpeech } from '../speechRelations.js'
const kinds = new Set(['action', 'case', 'method', 'subject', 'question', 'aside'])
const plain = (s) =>
  typeof s === 'string' &&
  s.length >= 2 &&
  s.length <= 48 &&
  !hiddenSpeech(s) &&
  !/[<>\p{Cc}\p{Cf}]|(?:data|https?|file|javascript):/iu.test(s)
const tid = (id) => typeof id === 'string' && /^t\d{1,9}$/u.test(id)
const clean = (s) => s.replace(/[\s\p{P}]/gu, '').toLowerCase()
const turnCue =
  /^(?:那么|而且|其次|然后|同时|随后|还有|另外|当时|其中|所以|这(?:个|些|一|件|种|里)|它们?|该|上述|前面|接着|之后|最后|刚才)|第[一二三四五六七八九十\d]+[项步点条个]/u
const transition =
  /另一个(?:案例|问题|项目|例子|故事|话题)|再举(?:一|个)|接下来[我来们要]*讲|换个|换一个|下面谈|接下来是|另起|独立议题|另一方面/u
const aside = /感谢.{0,12}(收听|收看)|点赞.{0,10}(转发|订阅)|本期节目由|本节目|工作人员名单|片尾|本期的嘉宾/u
const signal =
  /最关键|核心在于|关键在于|首先要|核心问题|关键就是|尤其重要|最重要|重点是|重点讨论|举个例子|举一个例子|举个案例|我们来看|个案例|总结一下|几个方向/u
const equivalent = (a, b) => {
  a = clean(a)
  b = clean(b)
  if (!a || !b) return false
  if (a === b) return true
  const nums = (s) => (s.match(/\d+/g) || []).join('-')
  if (nums(a) !== nums(b) || /不|仅|没|大概|可能|约|否|如果|也许|疑问|是否|未|既|反对/u.test(a + b))
    return false
  const pairs = (s) => new Set(Array.from(s.slice(1), (_, i) => s.slice(i, i + 2)))
  const A = pairs(a),
    B = pairs(b)
  return (
    Math.min(A.size, B.size) >= 6 && [...A].filter((w) => B.has(w)).length / Math.max(A.size, B.size) > 0.82
  )
}
// Supplementary extraction may paraphrase the initial result. Suppress only
// unqualified duplicates of this same utterance; retain different figures.
export function alreadyCovered(live, ref, p) {
  return live.outline.some(
    (b) =>
      live.sources?.[b.label]?.includes(ref) &&
      b.points.some((q, i) => (b.pointSources?.[i] ?? ref) === ref && equivalent(p, q)),
  )
}
export function threadRequest(projection) {
  const a = projection?.architecture
  return {
    last: a?.last || '',
    entries: (a?.rows || []).slice(-72).map((r) => [r.id, r.owner, r.kind]),
  }
}
export function recordRoute(live, change, route, refs, shadow, focus) {
  if (!change || (!live.threadMode && !route && !live.routeBook)) return
  const next = { ...live.routeBook }
  const old = new Map(live.outline.map((b) => [b.topicId, b]))
  const ref = refs.at(-1),
    row = shadow.rows[ref]
  if (!row) return
  const prior = change.outline.find((b) => old.has(b.topicId) && live.sources?.[b.label]?.includes(ref))
  let first
  for (const b of change.outline) {
    if (!tid(b.topicId) || old.has(b.topicId) || !change.sources[b.label]?.some((i) => refs.includes(i)))
      continue
    const owner = focus && prior ? prior.topicId : first || route?.owner
    next[b.topicId] = {
      id: row.sourceId,
      version: row.revision,
      label: b.label,
      owner: tid(owner) ? owner : owner === 'new' ? 'new' : '',
      kind: kinds.has(route?.kind) ? route.kind : 'subject',
      ...(route?.comparison ? { comparison: route.comparison } : {}),
      name: plain(route?.name) ? route.name : '',
      act: route?.act || '',
      pair: (Array.isArray(route?.pair) ? route.pair : []).filter(tid).slice(0, 2),
    }
    first ??= b.topicId
  }
  return next
}

function promote(list, kind) {
  const refs = new Set(),
    seen = new Set()
  let seconds = 0,
    end = -Infinity,
    last = -1,
    returns = 0,
    lead = false
  for (const r of list) {
    for (const { row, order } of r.sources) {
      const text = clean(row.text)
      if (seen.has(text) || refs.has(row.sourceId) || text.length < 4 || row.provisional || row.verifiedShort)
        continue
      seen.add(text)
      refs.add(row.sourceId)
      if (signal.test(row.text)) lead = true
      if (last >= 0 && order - last > 2) returns++
      last = order
      if (Number.isFinite(row.beginMs) && Number.isFinite(row.endMs)) {
        seconds += Math.max(0, Math.min(16, (row.endMs - Math.max(end, row.beginMs)) / 1000))
        end = Math.max(end, row.endMs)
      }
    }
  }
  const n = refs.size,
    items = list.flatMap((r) => r.branch.groups[0].items).length
  const strong = n >= 2 && items >= 3 && (seconds >= 14 || lead || list.length >= 3)
  const durable = n >= 4 || (n >= 3 && returns >= 1)
  const core = kind !== 'aside' && (list.some((r) => r.branch.core) || strong || durable)
  return {
    core,
    level: core ? (durable ? 'global' : 'active') : 'candidate',
    voices: n,
    seconds: Math.round(seconds * 10) / 10,
    returns,
    items,
  }
}
const itemIds = (b) => [b.id, ...b.groups.flatMap((g) => [g.id, ...g.items.map((p) => p.id)])]
const caption = (title, list, safe) =>
  plain(title) && safe(title) && list.some((r) => r.label.includes(title) || r.sample.includes(title))
// Resolve generic demonstratives with words already public in the same
// subject. Never copy an unapproved source phrase onto the presentation.
const pointer =
  /^([这那]种|[这那]个|这种类型的|[这那]项|[这那]一类|[这那]一项|[这那]些|上述|前述|该)([\p{L}\p{N}]{2,8})$/u
function standalone(title, list, safe) {
  const pair = pointer.exec(title)
  if (!pair || !safe(pair[2])) return title
  return (
    list.find(
      (r) =>
        r.label !== title &&
        r.label.endsWith(pair[2]) &&
        !pointer.test(r.label) &&
        caption(r.label, list, safe),
    )?.label || pair[2]
  )
}
const fingerprint = (r) =>
  JSON.stringify([r.label, r.sample, r.sources.map((s) => [s.row.sourceId, s.row.revision])])
const useReview = (review, byId) => {
  const result = new Map()
  if (!Array.isArray(review?.groups)) return result
  for (const group of review.groups) {
    if (!Array.isArray(group?.members) || !kinds.has(group.kind) || !group.members.includes(group.anchor))
      continue
    if (group.members.some((id) => result.has(id))) continue
    // Invalidation belongs to the edited/withdrawn section. Keep the
    // untouched evidence together, even when the old anchor disappeared.
    const members = group.members.filter(
      (id) => byId.has(id) && review.versions?.[id] === fingerprint(byId.get(id)),
    )
    if (!members.length) continue
    const anchor = members.includes(group.anchor) ? group.anchor : members[0]
    const valid = { ...group, anchor, members }
    for (const id of members) result.set(id, valid)
  }
  return result
}
// Build fresh from the censored graph on each revision. No claim can be
// restored by a late request. IDs, audio cues and endpoints stay on their
// original objects even as layout membership changes.
export function organizeThreads({
  branches,
  nodes,
  evidence,
  links,
  key,
  safe,
  previous,
  routeBook,
  bonds,
  review,
  relationReview,
  active,
  protect,
  actions = [],
}) {
  const order = new Map([...evidence.keys()].map((k, i) => [k, i]))
  const byId = new Map(),
    raw = new Map(),
    out = [],
    weights = {},
    subjects = []
  for (const b of branches) {
    const node = nodes.get(b.id),
      id = node?.id
    if (
      !tid(id) ||
      b.role !== 'topic' ||
      b.groups.length !== 1 ||
      b.groups[0].label ||
      !b.groups[0].items.length ||
      b.groups[0].items.some((p) => p.formula || p.variable || p.mark)
    )
      continue
    const sources = []
    for (const p of b.groups[0].items)
      for (const ref of nodes.get(p.id)?.refs || []) {
        const row = evidence.get(ref.sourceId)
        if (!row || row.revision !== ref.revision || sources.some((e) => e.row === row)) continue
        sources.push({ row, order: order.get(row.sourceId) })
      }
    sources.sort((a, b) => a.order - b.order)
    if (!sources.length) continue
    let route = routeBook?.[id]
    if (
      !sources.some((s) => s.row.sourceId === route?.id && s.row.revision === route?.version) ||
      route?.label !== b.label
    )
      route = null
    const sample = b.groups[0].items
      .map((p) => p.text)
      .join(' · ')
      .replace(/\s+/gu, ' ')
      .slice(0, 160)
    const r = { id, label: b.label, sample, branch: b, sources, route }
    byId.set(id, r)
    raw.set(b.id, r)
  }
  const approved = useReview(review, byId)
  const entries = Array.from(byId.values())
  const assigned = new Map(),
    areas = new Map()
  let last
  const find = (id) => areas.get(assigned.get(id) || approved.get(id)?.anchor || id)
  for (const r of entries) {
    const re = approved.get(r.id),
      route = r.route
    const row = r.sources[0].row,
      txt = row.text
    let kind = re?.kind || route?.kind || 'subject'
    let parent = re?.anchor
    if (
      !parent &&
      route?.pair?.length === 2 &&
      route.act === 'bridge' &&
      route.pair.every((id) => find(id))
    ) {
      const member = route.pair.includes(route.owner) ? route.owner : route.pair[0]
      parent = find(member).anchor
    }
    if (!parent && route && byId.has(route.owner)) {
      const known = find(route.owner)
      parent = known?.anchor || approved.get(route.owner)?.anchor || route.owner
    }
    if (!parent && route?.owner !== 'new' && !transition.test(txt)) {
      const matched = Array.from(areas.values()).filter(
        (a) => a.kind !== 'aside' && a.title?.length >= 2 && txt.includes(a.title),
      )
      if (matched.length === 1) parent = matched[0].anchor
      else if (
        last &&
        kind !== 'aside' &&
        route?.act !== 'open' &&
        (turnCue.test(txt) || ['extend', 'step'].includes(route?.act))
      )
        parent = last.anchor
    }
    // Do not re-run the live fallback on a validated saved assignment.
    // Two reviewed background groups can share the same display caption.
    if (!re && !route?.restored && (aside.test(txt) || kind === 'aside')) {
      kind = 'aside'
      parent = [...areas.values()].find((a) => a.kind === 'aside')?.anchor || r.id
    }
    parent = parent || r.id
    if (!areas.has(parent)) {
      const root = byId.get(parent) || r
      areas.set(parent, {
        anchor: parent,
        list: [],
        kind: re?.kind || root.route?.kind || kind,
        title: re?.label || root.route?.name || root.label,
      })
    }
    const a = areas.get(parent)
    a.list.push(r)
    assigned.set(r.id, parent)
    if (a.kind !== 'aside') last = a
  }
  const all = [...areas.values()]
  const used = new Set()
  // Maximum overlap keeps the on-screen landmark fixed when the model
  // renames a section or chooses another representative.
  const old = (previous?.branches || []).filter((b) => b.arc)
  const previousArea = new Map(old.flatMap((b) => b.groups.map((g) => [g.id, b])))
  const pins = new Set()
  for (const action of actions) {
    if (action.op === 'pin') pins.add(action.target)
    if (action.op === 'unpin') pins.delete(action.target)
  }
  const fixed = (r) =>
    itemIds(r.branch).some((id) => protect.has(id) || pins.has(nodes.get(id)?.id)) ||
    protect.has(previousArea.get(r.branch.id)?.id)
  for (const trigger of entries) {
    const clue = trigger.route?.comparison,
      pair = trigger.route?.pair
    if (!clue || trigger.route.act !== 'bridge' || pair?.length !== 2 || pair[0] === pair[1]) continue
    const witness = trigger.sources.find((s) => s.row.sourceId === trigger.route.id)?.row.text
    if (
      !witness ||
      ![clue.left, clue.right, clue.basis].every(
        (w) => typeof w === 'string' && w.length >= 2 && witness.includes(w),
      ) ||
      !/相似|相同|相比|对照|不同|共同|差异|区别|类似|一样/u.test(clue.basis) ||
      /不相|并非|难道|如果|是否|撤回|[?？]/u.test(witness)
    )
      continue
    const combined = all.find((a) => pair.every((id) => a.list.some((r) => r.id === id)))
    if (!combined || combined.kind === 'aside' || combined.list.some(fixed)) continue
    const ordered = combined.list.slice().sort((a, b) => a.sources[0].order - b.sources[0].order)
    const [earlier, later] = ordered.filter((r) => pair.includes(r.id))
    if (
      earlier?.route?.kind !== 'case' ||
      later?.route?.kind !== 'case' ||
      later.sources[0].order >= trigger.sources[0].order
    )
      continue
    const terms = (text) => new Set([...text.slice(1)].map((_, i) => text.slice(i, i + 2)))
    const distinctive = (a, b) =>
      [...terms(a)].filter(
        (t) =>
          !terms(b).has(t) &&
          !/案例|方案|项目|情况|影响|方法|问题|变化|工作|研究|这个|进行|之后|我们|的|一个|讨论|发现|可以|相关/u.test(
            t,
          ),
      )
    const earlyWords = distinctive(earlier.label, later.label),
      lateWords = distinctive(later.label, earlier.label)
    const matches = (words, text) => words.reduce((n, w) => n + Number(text.includes(w)), 0)
    if (!earlyWords.length || !lateWords.length || !matches(lateWords, clue.left + clue.right)) continue
    let side = false
    const a = [],
      b = []
    for (const r of ordered) {
      const i = matches(earlyWords, r.label),
        j = matches(lateWords, r.label)
      if (r === later) side = true
      else if (r.sources[0].order >= later.sources[0].order) {
        if (r === trigger || r.route?.act === 'bridge') side = r.route?.owner === later.id
        else if (i > j && i >= 2) side = false
        else if (j > i && j >= 2) side = true
      }
      ;(side ? b : a).push(r)
    }
    const viable = (list) =>
      new Set(list.filter((r) => r !== trigger).map((r) => r.sources[0].row.sourceId)).size >= 2 &&
      list.reduce((n, r) => n + r.branch.groups[0].items.length, 0) >= 3
    if (
      !viable(a) ||
      !viable(b) ||
      !b.some((r) => r !== later && (r.route?.owner === later.id || matches(lateWords, r.label) > 0))
    )
      continue
    const retained = a.some((r) => r.id === combined.anchor) ? a : b
    combined.list = retained
    const other = retained === a ? later : earlier
    const split = { anchor: other.id, title: other.label, kind: 'case', list: retained === a ? b : a }
    all.push(split)
    areas.set(split.anchor, split)
    for (const r of split.list) assigned.set(r.id, split.anchor)
  }
  const pinWeight = 1 + entries.reduce((size, r) => size + r.branch.groups[0].items.length, 0)
  const seenItems = new Set(old.flatMap((b) => b.groups.flatMap((g) => g.items.map((p) => p.id))))
  const scores = new Map()
  for (const a of all) {
    const overlaps = new Map()
    for (const r of a.list) {
      const b = previousArea.get(r.branch.id)
      if (!b) continue
      const retained = r.branch.groups[0].items.filter((p) => seenItems.has(p.id)).length
      const score = Math.max(1, retained) + (fixed(r) ? pinWeight : 0)
      overlaps.set(b, (overlaps.get(b) || 0) + score)
    }
    scores.set(a, overlaps)
  }
  for (const [a, b] of matchRegions(scores)) {
    a.prior = b
    used.add(b.id)
  }
  let focusArea
  const ledger = []
  for (const a of all) {
    const { list, kind, anchor, prior } = a
    const rep = byId.get(anchor) || list[0]
    const candidateTitle =
      kind === 'aside'
        ? '补充背景'
        : caption(a.title, list, safe)
          ? a.title
          : caption(prior?.label, list, safe)
            ? prior.label
            : rep.label
    const title = standalone(candidateTitle, list, safe)
    a.title = title
    let id = prior?.id || key('arc:' + anchor)
    if (!prior && used.has(id)) id = key('arc:' + anchor + ':' + list[0].id + ':' + used.size)
    used.add(id)
    const status = promote(list, kind)
    const gr = list.map((r) => ({
      id: r.branch.id,
      label: standalone(r.label, [r], safe),
      items: r.branch.groups[0].items,
    }))
    const role =
      {
        case: '案例',
        method: '方法',
        action: '行动',
        question: '议题',
        aside: '背景',
        subject: '主题',
      }[kind] || '主题'
    const subtitle = role + ' · ' + gr.length + ' 个小节'
    const branch = {
      id,
      label: title,
      groups: gr,
      collection: true,
      arc: true,
      core: status.core,
      role: 'navigation',
      subtitle,
      side: list[0].branch.side,
      level: status.level,
      category: kind,
    }
    a.branch = branch
    weights[id] = kind === 'aside' ? 0.2 : status.core ? (status.level === 'global' ? 1 : 0.88) : 0.56
    subjects.push({ ...status, term: title, id, kind, sections: gr.length })
    for (const r of list) {
      if (itemIds(r.branch).includes(active)) {
        focusArea = a
      }
      ledger.push({
        id: r.id,
        label: r.label,
        sample: r.sample,
        owner: anchor,
        kind,
        // These fields stay local. The network request below explicitly
        // selects the four public fields needed by the reviewer.
        areaTitle: title,
        confirmedGroup: approved.has(r.id) || !!r.route?.restored,
        pendingSplit: !!(approved.has(r.id) && review?.deferred?.includes(r.id)),
        pendingTarget: approved.has(r.id) ? review?.pending?.[r.id] : undefined,
        fixed: fixed(r) || protect.has(id),
        ownTopic:
          (r.route?.act === 'open' && r.route.kind !== 'aside') || transition.test(r.sources[0].row.text),
        routeOwner: r.route?.owner,
        routeKind: r.route?.kind,
        comparison: r.route?.pair || [],
        claims: r.branch.groups[0].items.length,
        version: fingerprint(r),
        at: r.sources[0].order,
      })
    }
  }
  const visited = new Set()
  for (const b of branches) {
    const r = raw.get(b.id)
    if (!r) {
      out.push(b)
      continue
    }
    const a = find(r.id)
    if (!visited.has(a)) {
      out.push(a.branch)
      visited.add(a)
    }
  }
  const relations = evidenceLinks({
    areas: out,
    nodes,
    evidence,
    entries,
    links,
    active,
    prior: bonds,
    review,
    relationReview,
    safe,
  })
  ledger.sort((a, b) => a.at - b.at)
  const architecture = {
    rows: ledger,
    last: focusArea?.kind !== 'aside' ? focusArea?.anchor : last?.anchor,
    bridge: !!relations.bridge,
  }
  return { branches: out, weights, subjects, architecture, ...relations }
}

function reconcileReview(rows, proposals, eligible) {
  return stabilizeReview(rows, proposals, eligible, kinds)
}

// Versioned one-flight background task. Only approved public summaries
// cross the API boundary. Keep revisions and evidence tickets local.
export function reviewSchedule() {
  let busy = false,
    last = -Infinity,
    signature = '',
    count = 0
  return {
    get count() {
      return count
    },
    take(projection, now, approved) {
      const a = projection?.architecture
      if (
        !approved ||
        busy ||
        !a ||
        projection.blocked?.size ||
        !Number.isFinite(now) ||
        a.rows.length < 3 ||
        count >= 60
      )
        return
      const elapsed = now - last
      if (elapsed < (a.bridge ? 30000 : 50000)) return
      const rows = a.rows.slice(-72)
      const versions = Object.fromEntries(a.rows.map((r) => [r.id, r.version]))
      const token = JSON.stringify(rows.map((r) => [r.id, r.version]))
      if (token === signature) return
      const topics = rows.map(({ id, label, sample, owner }) => ({
        id,
        label,
        sample,
        owner,
      }))
      if (topics.some((t) => !plain(t.label) || !t.sample || hiddenSpeech(t.sample))) return
      last = now
      busy = true
      signature = token
      count++
      let taken = false
      return {
        input: {
          approved: true,
          provider: 'deepseek',
          topics,
          independentRelations: true,
        },
        finish(answer, current) {
          if (taken) return
          taken = true
          busy = false
          if (current?.blocked?.size || !Array.isArray(answer?.groups) || !answer.groups.length) return
          const fresh = new Map((current?.architecture?.rows || []).map((r) => [r.id, r]))
          if (a.rows.some((r) => !fresh.has(r.id) || fresh.get(r.id).version !== r.version)) return
          // User pins can change while the reviewer is working. Do not
          // extend its scope to any rows added since the request.
          const currentRows = a.rows.map((r) => fresh.get(r.id))
          return {
            versions,
            ...reconcileReview(currentRows, answer.groups, new Set(rows.map((r) => r.id))),
            ...(Array.isArray(answer.joins) ? { joins: answer.joins } : {}),
          }
        },
      }
    },
  }
}
