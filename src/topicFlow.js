import {
  localSignal,
  meetingGraph,
  confirmedEvents,
  forecast,
  forecastSlots,
  isPrivate,
} from './meetingGraph.js'
import { chartTurn, parseNotes } from './live.js'
import { seriesFor } from './series.js'
import { appendRecording } from './terms.js'
import { reportSource } from './ai.js'

// Stable session-local identities. Labels stay compatible with the existing
// source and artwork dictionaries. Never collapse ambiguous legacy headings.
export function identifyTopics(outline, prior = []) {
  let serial = 0
  const used = new Set()
  const names = new Map()
  for (const b of [...prior, ...outline]) {
    if (/^t\d{1,9}$/.test(b.topicId)) serial = Math.max(serial, Number(b.topicId.slice(1)))
  }
  for (const b of prior) names.set(b.label, names.has(b.label) ? null : b.topicId)
  return outline.map((b) => {
    let topicId = b.topicId || names.get(b.label)
    if (!/^t\d{1,9}$/.test(topicId) || used.has(topicId)) topicId = 't' + ++serial
    used.add(topicId)
    return b.topicId === topicId ? b : { ...b, topicId }
  })
}

const review =
  /请勿|保密|不要(?:上屏|展示|记录|公开|投屏)|不公开|别上屏|纠正|更正|不对[，,。]|口误|说错|待核|我收回|撤回/u
const uncertain =
  /[?？]|不(?:能|是|要|应|归|建议|考虑|包括|同意|打算|合适)|还没|假如|若是|如果|可能|暂定|能否|是否|建议|或许|怎么|要不要|尚未|提议|计划把|希望把|取消|反对|据说|拟将|似乎|可以把|能不能|还在考虑/u
export const usableTurn = (r) =>
  !!r?.text && !r.partial && r.final !== false && !r.speakerReview && !review.test(r.text)
const clean = (s) =>
  s
    .trim()
    .replace(/[。！!]+$/u, '')
    .trim()
const returnTo = (text) =>
  clean(text).match(
    /^(?:我们)?(?:再)?(?:回到|接着说|继续说|再说说|再谈谈|回过头看)(?:刚才的|之前的|前面的)?([^，,。：:]{1,6})[，,：:](.+)$/u,
  )
const key = (s) => s.normalize('NFKC').trim().toLowerCase()
const placeholder = (b) => b.from || /^(?:片段|原文片段|记录)\s*\d*$/u.test(b.label)
const matches = (outline, label) => outline.filter((b) => !placeholder(b) && key(b.label) === key(label))

// Keep one slot available to writers that emit at most four branches.
// Only send a bounded context, including an older topic actually mentioned.
// Mic dictation keeps a failed summary in the presenter's notes. Decide
// against the original request, not the position of a rolling context entry.
export function withholdRecordedOutline(outline, previous, records) {
  if (!records.length || !records.every((r) => r.recorded)) return false
  return outline.some((b) => b.label.startsWith('原文片段') && !previous.some(
    (p) => p.label === b.label && JSON.stringify(p.points) === JSON.stringify(b.points)
  ))
}

export function writerContext(outline, text) {
  const input = key(text)
  const hits = outline.filter((b) => !placeholder(b) && b.label.length >= 2 && input.includes(key(b.label)))
  const chosen = new Set(hits.sort((a, b) => b.label.length - a.label.length).slice(0, 3))
  for (let i = outline.length - 1; i >= 0 && chosen.size < 3; i--) chosen.add(outline[i])
  return outline
    .filter((b) => chosen.has(b))
    .map(({ label, points }) => ({ label, points: points.length ? points : [label] }))
}

function compatible(a, b) {
  // Avoid unifying two explicitly different locations with the same generic title.
  const places = (points) => new Set(points.join(' ').match(/[东西南北](?:门|站|区|校区|园区|入口|出口)/gu))
  const left = places(a.points),
    right = places(b.points)
  if (
    left.size &&
    right.size &&
    ![...left].some((p) => right.has(p)) &&
    /客流|人数|销售额|成本|营收|收入|气温|总量|统计|预算|单价|费用/u.test(a.label)
  )
    return false
  const lhs = seriesFor(a.points, a.label)
  const rhs = seriesFor(b.points, b.label)
  if (!lhs && !rhs) return true
  if (!lhs || !rhs || lhs.type !== 'line' || rhs.type !== 'line') return false
  // Do not infer a shared scale for conflicting periods, units or dimensions.
  const combined = [...new Set([...a.points, ...b.points])]
  const series = seriesFor(combined, a.label)
  return series?.type === 'line'
}

// Merge only the writer's delta into the complete session. Keep source rows,
// even for a literal repeat. Splitting a full topic must never discard a point.
export function mergeTopics(session, incoming, refs, previous = []) {
  const outline = [...session.outline]
  const sources = { ...session.sources }
  let active = -1
  for (const item of incoming) {
    const before = previous.find((b) => b.label === item.label)
    if (before && JSON.stringify(before.points) === JSON.stringify(item.points)) continue
    const delta = item.points.filter((p) => !before?.points.includes(p))
    if (!delta.length && item.points.length) continue
    const found = matches(outline, item.label)
    const old = found.length === 1 && !placeholder(item) ? found[0] : null
    const points = [...new Set([...(old?.points || []), ...delta])]
    const getRef = (point) => {
      const ref = item.pointSources?.[item.points.indexOf(point)]
      return Number.isSafeInteger(ref) && refs.includes(ref) ? ref : null
    }
    const addition = { ...item, points: delta, ...(item.pointSources ? { pointSources: delta.map(getRef) } : {}) }
    if (old && points.length <= 6 && (points.length === old.points.length || compatible(old, addition))) {
      active = outline.indexOf(old)
      const pointSources = old.pointSources || item.pointSources
        ? points.map((point, i) => i < old.points.length ? old.pointSources?.[i] ?? null : getRef(point))
        : null
      outline[active] = { ...old, points, ...(pointSources ? { pointSources } : {}) }
    } else {
      active = outline.length
      const unique = appendRecording(outline, [addition]).at(-1)
      outline.push(unique)
    }
    const label = outline[active].label
    const prior = Array.isArray(sources[label]) ? sources[label] : []
    sources[label] = [...new Set([...prior, ...refs])]
  }
  return { outline: identifyTopics(outline, session.outline), sources, active }
}

// A relation is accepted only when the speaker enumerates known, unique
// topics and names the parent. No fuzzy linking based on common words.
export function grouping(text, outline) {
  if (text.length > 180 || review.test(text) || uncertain.test(text)) return null
  const sentence = clean(text).replace(/^(?:接下来|我们|现在|今天|请|确定|决定|我把这几项)[，, ]*/u, '')
  const direct = sentence.match(
    /^(?:把|将)?(.+?)(?:[，, ]*)(?:都|统一|一起|全部|这几项|这三项|这两项)*(?:归到|归入|归在|归为|归类到|归纳为|合并为|合并到|纳入|划入|放到|放在|属于)[「“]?([\p{Script=Han}a-zA-Z0-9]{2,6}?)[」”]?(?:这一类|这个主题|这一组|这一项|下面|之下|名下|里|下)?$/u,
  )
  const reverse = sentence.match(/^([\p{Script=Han}a-zA-Z0-9]{2,6})(?:包括|包含|分为|涵盖)[：:]?(.+)$/u)
  if (!direct && !reverse) return null
  const parent = direct ? direct[2] : reverse[1]
  if (/(?:等等|其他|这里|一起|待定|吧|吗|呢|了吗|的话|可以|比较好)$/u.test(parent)) return null
  const parts = (direct ? direct[1] : reverse[2]).split(/(?:以及|、|，|,|和|及|与)/u)
  if (parts.length < 2 || parts.length > 12) return null
  const children = []
  for (const part of parts) {
    const found = matches(outline, part.replace(/[「」“”]/gu, ''))
    if (found.length !== 1 || key(found[0].label) === key(parent) || children.includes(found[0])) return null
    children.push(found[0])
  }
  const heads = matches(outline, parent)
  if (heads.length > 1) return null
  return { label: heads[0]?.label || parent, head: heads[0], children }
}

// A speaker can introduce an entire agenda in a single turn. Do not
// manufacture summaries for titles they have only just enumerated.
export function agendaTopics(text) {
  if (text.length > 180 || uncertain.test(text) || review.test(text)) return null
  const m = clean(text).match(
    /^(?:我们|今天|本次|会议|这次|先|要|来|一共|有|讨论|讲|说|看|聊|一下|以下|这|列出|介绍|分成|分为|安排|准备|涉及|关注|[，, ]){0,12}([三四五六七八九十]|十一|十二|[3-9]|1[0-2])(?:个|项|件)?(?:话题|议题|要点|分点|问题|方面|部分|事情|事|工作|事项|点)[，,：: ]*(?:分别是|包括|如下|即|是)[，,：: ]*(.+)$/u,
  )
  if (!m) return null
  const count =
    Number(m[1]) || ['三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(m[1]) + 3
  const names = m[2].split(/(?:以及|、|，|,|和|与)/u).map((s) => s.trim())
  if (
    names.length !== count ||
    new Set(names.map(key)).size !== count ||
    !names.every((t) => /^[\p{Script=Han}a-zA-Z0-9]{2,6}$/u.test(t) && !generic.test(t))
  )
    return null
  return names.map((label) => ({ label, points: [] }))
}

// Fast paths preserve literal evidence and work without an API. Unclear
// turns continue through the selected writer or the normal excerpt path.
export function literalTurn(session, record, index) {
  if (
    record.partial ||
    record.final === false ||
    /保密|不要(?:上屏|展示|公开|投屏)|不公开|别上屏|请勿展示/u.test(record.text)
  )
    return { outline: session.outline, sources: session.sources, active: -1 }
  if (isPrivate(record.text)) return { outline: session.outline, sources: session.sources, active: -1 }
  if (!usableTurn(record) || session.needsReview) return null
  const text = clean(record.text)
  const agenda = agendaTopics(text)
  if (agenda) return mergeTopics(session, agenda, [index])
  if (/^第?[一二三四五六七八九十1-9]/u.test(text) && session.records?.length) {
    const rows = session.records.slice(0, index)
    const plan = forecastSlots([...rows, record])
    if (plan?.filled && plan.subject.length >= 2 && plan.subject.length <= 6 && plan.count <= 6) {
      const turn = mergeTopics(
        session,
        [{ label: plan.subject, points: [plan.slots[plan.filled - 1].text] }],
        [index],
      )
      return turn
    }
  }
  if (
    forecast(record) ||
    (session.outline.length && localSignal(record, session.outline, session.records?.[index - 1]))
  ) {
    return { outline: session.outline, sources: session.sources, active: -1 }
  }
  if (grouping(text, session.outline)) {
    return { outline: session.outline, sources: session.sources, active: -1, grouped: true }
  }
  const series = chartTurn(text)
  if (series) return mergeTopics(session, [series], [index])
  const back = returnTo(text)
  if (
    back &&
    matches(session.outline, back[1]).length === 1 &&
    Array.from(back[2]).length <= 20 &&
    !uncertain.test(text)
  ) {
    return mergeTopics(session, [{ label: back[1], points: [back[2]] }], [index])
  }
  if (session.writer === 'excerpt' && !record.speaker && !record.recorded && !text.includes('\n')) {
    try {
      const topics = parseNotes(text)
      if (topics.length) return mergeTopics(session, topics, [index])
    } catch {
      // Untitled speech is valid and will be kept as an excerpt.
    }
  }
  if (session.writer === 'excerpt' && !uncertain.test(text) && Array.from(text).length <= 20) {
    // A named subject in an excerpt stays verbatim. Subsequent turns that
    // explicitly name this subject can attach without a new serial heading.
    const known = session.outline.filter((b) => b.spokenTopic && text.includes(b.label))
    const label = known.length === 1 ? known[0].label : cueTerm(text)
    if (label && session.title !== label && known.length <= 1)
      return mergeTopics(session, [{ label, points: [text], spokenTopic: true }], [index])
  }
  return null
}

const cue =
  /(?:反复强调|再强调一次|最重要的是|关键在于|主要讨论|核心问题是|重点是|考虑|强调|关注|讨论|聊聊|想聊|谈谈|围绕)[，,：: ]*([a-zA-Z\p{Script=Han}]{2,6})(?=$|[，,。！!]|这个问题|这件事)/gu
const generic =
  /^(?:我们|你们|这[个些]|大家|今天|现在|刚才|需要|可以|一下|这个问题|一件事|一个|方案|事情|问题|怎么|什么时候|什么|如何|是否|注意|继续|第[一二三四五六七八九十])|(?:一下|这个|什么|还是|需要|的|很|了|吗|呢|吧)$/u
function cueTerm(text) {
  const terms = [...text.matchAll(cue)].map((m) => m[1]).filter((t) => !generic.test(t))
  return terms.length === 1 ? terms[0] : null
}

// Count distinct final utterances. A current report is a source of terms,
// never another vote. A candidate must occur literally in its cited text.
function emerging(session, rows, blocked, report) {
  const terms = new Set()
  for (const { text } of rows.slice(-40)) {
    if (uncertain.test(text)) continue
    const label = cueTerm(text)
    if (label) terms.add(label)
  }
  if (Array.isArray(report?.topics)) {
    for (const { title, refs } of report.topics) {
      if (typeof title !== 'string' || title.length < 2 || title.length > 6 || !Array.isArray(refs)) continue
      if (refs.some((ref) => rows.some((r) => r.index === ref - 1 && r.text.includes(title))))
        terms.add(title)
    }
  }
  const ranked = []
  for (const label of terms) {
    if (blocked.has(label) || label === session.title || matches(session.outline, label).length) continue
    const hits = rows.filter((r) => r.text.includes(label))
    if (
      hits.length < 4 &&
      !(hits.length >= 3 && new Set(hits.map((r) => r.speaker).filter(Boolean)).size >= 2)
    )
      continue
    ranked.push({ label, count: hits.length, latest: hits.at(-1).index })
  }
  return ranked.sort((a, b) => b.latest - a.latest || b.count - a.count || b.label.length - a.label.length)[0]
}

// A decision badge can highlight a single mention. The claim must match
// one already visible point, the cited turn and a current minutes entry.
function decidedTopics(report, session, rows, blocked) {
  if (!Array.isArray(report?.decisions)) return []
  const result = new Set()
  for (const item of report.decisions) {
    if (!item?.text || !Array.isArray(item.refs) || !item.refs.length) continue
    const quotes = item.refs.map((ref) => rows.find((r) => r.index === ref - 1))
    if (quotes.some((r) => !r || uncertain.test(r.text))) continue
    for (const row of quotes) {
      if (
        !/^(?:今天|本次会议|我们|大家|会议)?(?:最终|正式|一致|已经|已)?(?:决定|确定|确认通过|同意通过|表决通过)/u.test(
          row.text.trim(),
        )
      )
        continue
      if (/未|尚|没|不|撤销|暂缓|再议|推迟讨论/u.test(row.text)) continue
      const found = session.outline.filter(
        (b) =>
          !placeholder(b) &&
          !blocked.has(b.label) &&
          b.points.some((p) => {
            const phrase = clean(p)
            return (
              phrase.length >= 4 &&
              !phrase.endsWith('…') &&
              row.text.includes(phrase) &&
              item.text.includes(phrase)
            )
          }),
      )
      if (found.length !== 1) continue
      const topic = found[0]
      const index = session.outline.indexOf(topic)
      if (
        session.records
          .slice(row.index + 1)
          .some(
            (r) =>
              /更正|撤销|撤回|说错|取消|改口|改成|待定|还没定/u.test(r.text) &&
              (r.text.includes(topic.label) || !session.outline.some((b) => r.text.includes(b.label))),
          )
      )
        continue
      result.add(index)
    }
  }
  return [...result]
}

export function topicStructure(session, rules = [], emphasize = true) {
  const { outline } = session
  const groups = []
  if (session.needsReview || session.summaryReview) return { groups }
  const events = confirmedEvents(session)
  const rows = []
  const blocked = new Set((rules || []).filter((r) => r.mode === 'mute').map((r) => r.label))
  for (const [index, r] of (session.records || []).entries()) {
    if (!usableTurn(r) || isPrivate(r.text) || /撤销|先别.{0,12}(?:合在|归|分组)/u.test(r.text)) {
      if (
        !r.partial &&
        r.final !== false &&
        /撤回|撤销|说错|更正|我收回|先别.{0,12}(?:合在|归|分组)|不对[，,。]/u.test(r.text)
      ) {
        // A retraction with no named target invalidates the last grouping.
        const named = groups.filter((g) =>
          [g.label, ...g.children.map((i) => outline[i].label)].some((t) => r.text.includes(t)),
        )
        if (named.length) for (const g of named) groups.splice(groups.indexOf(g), 1)
        else if (groups.at(-1)?.ref === index - 1 || /分组|归类/u.test(r.text)) groups.pop()
      }
      continue
    }
    rows.push({ ...r, index })
    const confirmed = events.find((e) => e.ref === index && e.approved && e.intent === 'group')
    const event =
      grouping(r.text, outline) ||
      (confirmed && {
        label: confirmed.concept,
        head: matches(outline, confirmed.concept)[0],
        children: confirmed.children.map((i) => outline[i]),
      })
    if (!event || event.label === session.title || blocked.has(event.label)) continue
    if (
      event.children.some(
        (b) => session.sources?.[b.label]?.length && !session.sources[b.label].some((i) => i <= index),
      )
    )
      continue
    const children = event.children.map((b) => outline.indexOf(b))
    const head = outline.indexOf(event.head)
    // One extra level, no loops or silent removal of an earlier group.
    if (groups.some((g) => g.children.includes(head) || children.includes(g.head))) continue
    const signature = JSON.stringify([event.label, event.children.map((b) => b.topicId || b.label).sort()])
    if (Array.isArray(session.rejectedGroups) && session.rejectedGroups.includes(signature)) continue
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i]
      if (g.label === event.label) groups.splice(i, 1)
      else {
        g.children = g.children.filter((n) => !children.includes(n))
        if (g.children.length < 2) groups.splice(i, 1)
      }
    }
    groups.push({ label: event.label, head, children, ref: index, signature })
  }
  for (const g of groups) {
    g.count = rows.filter((r) => r.text.includes(g.label)).length
  }
  const report =
    session.aiReport && session.aiReport.stamp === reportSource(session).stamp ? session.aiReport : null
  const focus = emphasize
    ? emerging(session, rows, new Set([...blocked, ...groups.map((g) => g.label)]), report)
    : undefined
  const decisions = emphasize ? decidedTopics(report, session, rows, blocked) : []
  const last = rows.at(-1)
  const back = last && returnTo(last.text)
  let revisit
  if (back && !uncertain.test(last.text) && last.index === session.records.length - 1) {
    const [node] = matches(outline, back[1])
    const point = node?.points.indexOf(back[2])
    if (point >= 0 && session.sources?.[node.label]?.includes(last.index))
      revisit = { topic: outline.indexOf(node), point }
  }
  const graph = meetingGraph(session, { groups, focus, decisions, rows, blocked, emphasize, events, revisit })
  return { groups, focus: graph.spotlight ? undefined : focus, decisions, ...graph }
}
