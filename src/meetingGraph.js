// Only confirmed utterances can change the graph. All decisions on the public
// view are rebuilt from evidence, so a correction also invalidates derived facts.
export const priorityWeights = Object.freeze({
  explicit: 25,
  links: 20,
  decision: 20,
  mentions: 15,
  duration: 10,
  recent: 10,
})
const privateText =
  /密码|密钥|身份证|别(?:上传|记录|展示|公开)|不要上传|保密|不公开|不外传|机密|别上屏|别投屏|私下说|请勿|不要(?:上屏|投屏|记录|展示|公开)|仅供内部/u
const revision =
  /我收回|撤回|撤销|取消|改口|更正|纠正|说错|口误|刚才.{0,10}不对|先别|先不(?:归|分|合)|不再(?:归|合)|还没定/u
const speculative =
  /[?？]|[吗呢吧][。！!]*$|能否|是否|假如|假设|如果|也许|可能|建议|可以把|希望|要不要|不(?:是|把|能|要|可|包括|属于|应该|同意)|尚未|暂定|拟将|反对|还没|待定|先别|并非|并不|未必/u
export const isPrivate = (text) => privateText.test(text)
const usable = (r) => !!r?.text && !r.partial && r.final !== false && !r.speakerReview && !isPrivate(r.text)
const certain = (r) => usable(r) && !speculative.test(r.text) && !revision.test(r.text)
const trim = (t) =>
  t
    .trim()
    .replace(/[。！!]+$/u, '')
    .trim()
const generic =
  /^(?:这个|那个|问题|大家|今天|目前|接下来|继续|以下|我们|这些|这几|这里|先说|什么|怎么|为什么|记住|注意|第一|第二|做好|保证|让大家)|(?:一下|的|时候|事情|问题是|是|而已|就行)$/u
const validName = (t) =>
  typeof t === 'string' && /^[\p{Script=Han}a-zA-Z0-9]{2,12}$/u.test(t) && !generic.test(t)
const named = (b) => !b.from && !/^(?:片段|原文片段|记录)\s*\d*$|·\d+$/u.test(b.label) && !isPrivate(b.label)
const orderedHits = (text, outline) =>
  outline
    .flatMap((b, index) =>
      named(b) && b.label.length >= 2 && text.includes(b.label)
        ? [{ index, label: b.label, pos: text.indexOf(b.label) }]
        : [],
    )
    .filter(
      (hit, _, all) =>
        !all.some(
          (other) =>
            other !== hit &&
            other.label.includes(hit.label) &&
            other.pos <= hit.pos &&
            other.pos + other.label.length >= hit.pos + hit.label.length,
        ),
    )
    .sort((a, b) => a.pos - b.pos)
const emphasisCue =
  /最重要的(?:事|事情|问题)?是|最关键的是|首要任务是|重中之重是|重点是|关键在于|核心是|核心问题是|最终要解决的是|着重强调|特别强调|再强调一次|优先关注|务必关注/u
const purposeCue =
  /(?:都|共同|主要|归根到底|其实|最终|归根结底)*(?:是为了|为了|服务于|指向|围绕|目标是|目的(?:都)?是|关系到)(?:让|确保|保障|实现|保证|做到)?(?:大家|所有人|游客|观众)?(?:都能|能够|可以|能)?[，,：: ]*[「“]?([\p{Script=Han}a-zA-Z0-9]{2,12}?)[」”]?(?:这个目标|这个目的|这件事)?$/u
const forward =
  /^(?:接下来|下面|稍后|下一部分|下一章)[，, ]*(?:我|我们)?(?:再|将|要|会|想|来)*(?:给大家|向大家|跟大家)?(?:介绍|讲讲|讲|谈谈|说说|分享|讨论|看一下|展开|说)(?:一下)?(.{0,18}?)(?:这|的)?([二两三四五六七八九十]|10|[2-9])(?:个|项|件|种|点|步)(突破|步骤|阶段|原因|问题|方案|变化|优点|特点|要点|方向|方面|例子|办法|建议|成果|部分|重点|进展|议题|分点|事情|挑战)?$/u
export function forecast(record) {
  if (!certain(record) || record.text.length > 80) return
  const m = trim(record.text).match(forward)
  if (!m) return
  const count = Number(m[2]) || '零一二三四五六七八九十'.indexOf(m[2].replace('两', '二'))
  const subject = m[1]
    .replace(/^(?:我们|大家|有关|关于|在|的)+/u, '')
    .replace(/(?:方面|相关|上|中|的)+$/u, '')
  return { subject, count, kind: /步骤|阶段/u.test(m[3]) ? 'steps' : 'points', noun: m[3] || '要点' }
}

export function forecastSlots(rows) {
  for (let ref = rows.length - 1; ref >= Math.max(0, rows.length - 11); ref--) {
    const plan = forecast(rows[ref])
    if (!plan) continue
    const filled = rows.length - ref - 1
    if (filled > plan.count || plan.subject.length > 12) return
    const slots = Array.from({ length: plan.count }, (_, j) => ({ order: j + 1, text: '' }))
    for (let j = 0; j < filled; j++) {
      const r = rows[ref + j + 1]
      const m =
        certain(r) &&
        r.text.match(
          /^第?([一二三四五六七八九十]|10|[1-9])(?:个|项|点|步)?(?:是|[，,、.：:])\s*(.{1,20}?)[。！!]?$/u,
        )
      if (
        !m ||
        (Number(m[1]) || '零一二三四五六七八九十'.indexOf(m[1])) !== j + 1 ||
        /[？?]|(?:吗|呢)$/u.test(m[2])
      )
        return
      slots[j].text = m[2]
    }
    return { ...plan, slots, filled, ref, complete: filled === plan.count }
  }
}

export function localSignal(record, outline, previous) {
  if (!certain(record)) return
  const t = trim(record.text)
  if (!t || t.length > 180) return
  const goal = t.match(purposeCue)
  if (goal && validName(goal[1])) {
    let prefix = t.slice(0, goal.index)
    const preceding =
      /^(?:(?:刚才|前面|上面|我说的|我们讲的|提到的|讲的|说的|这|那|的|其实|都|[，, ])*(?:几|三|两|四|五|六|[2-6])(?:件事|项|点|个问题|个方面|个议题)(?:都|其实|[，, ])*)$/u.exec(
        prefix,
      )
    if (preceding && certain(previous)) prefix = previous.text
    const hits = orderedHits(prefix, outline)
    const children = hits.map((h) => h.index)
    const number = preceding?.[0]?.match(/[三两四五六2-6]/u)?.[0]
    if (number && (Number(number) || '零一两三四五六'.indexOf(number)) !== children.length) return
    if (new Set(hits.map((h) => h.label)).size !== hits.length) return
    if (children.length >= 2 && children.length <= 12 && !hits.some((h) => h.label === goal[1])) {
      const leftover = hits
        .reduce((t, h) => t.replace(h.label, ''), prefix)
        .replace(
          /我们|上面|前面|刚才|之前|所说|讲过|提到|说的|说过|讲的|讲了|说了|提过|涉及|关于|连同|再加上|还有|以及|包括|接下来|首先|这[两三四五六几\d](?:个方面|件事|个问题|项|点)|这几件事|这些|其实|全部|一起|本质上|讨论的|[ 、，,。！!：:；;“”「」和与及的都把将]/gu,
          '',
        )
      if (!leftover)
        return {
          intent: 'associate',
          concept: goal[1],
          children,
          relation: '共同目的',
          previous: !!preceding,
        }
    }
  }
  const emphasis = t.match(emphasisCue)
  const label = emphasis
    ? t
        .slice(emphasis.index + emphasis[0].length)
        .replace(/^[，,：: 「“]+|[」”]$/gu, '')
        .replace(/(?:这件事|这一点|这件事情|这一项)$/u, '')
    : t.match(
        /^(?:今天|本次|这次)?([\p{Script=Han}a-zA-Z0-9]{2,12}?)(?:才是重点|是重点|最重要|尤其重要|是重中之重|是核心|是关键)$/u,
      )?.[1]
  if (validName(label)) return { intent: 'emphasize', concept: label, children: [], relation: '重点' }
}

// Keep provider evidence separate from transcript rows. ID and label must
// still refer to the same topic and the complete quoted turn must still match.
export function topicIndex(outline) {
  return outline
    .filter((b) => named(b) && /^t\d{1,9}$/.test(b.topicId) && b.label.length <= 12)
    .slice(0, 80)
    .map((b) => ({ id: b.topicId, label: b.label }))
}
export function analysisInput(s, refs) {
  const turns = []
  let length = 0
  for (const ref of (refs || s.records.map((_, i) => i)).slice().reverse()) {
    const r = s.records[ref]
    if (!usable(r) || r.text.length > 12000) continue
    length += r.text.length + 1
    if (turns.length >= 300 || length > 12001) break
    turns.push({ ref, text: r.text })
  }
  return { topicIndex: topicIndex(s.outline), turns: turns.reverse() }
}
const intents = [
  'add',
  'supplement',
  'return',
  'emphasize',
  'associate',
  'group',
  'compare',
  'correct',
  'decide',
]
export function bindEvents(s, events, refs, provider) {
  if (!Array.isArray(events)) return []
  const labels = new Map(topicIndex(s.outline).map((b) => [b.id, b.label]))
  return events.slice(-300).flatMap((event) => {
    const { intent, concept, topicIds, quote, ref, relation } = event || {}
    const row = s.records[ref]
    if (
      !Number.isInteger(ref) ||
      !refs.includes(ref) ||
      !usable(row) ||
      !intents.includes(intent) ||
      !validName(concept) ||
      typeof quote !== 'string' ||
      quote.length < 4 ||
      quote.length > 180 ||
      !row.text.includes(quote) ||
      !quote.includes(concept) ||
      !Array.isArray(topicIds) ||
      topicIds.length > 12 ||
      new Set(topicIds).size !== topicIds.length ||
      topicIds.some((id) => !labels.has(id)) ||
      (intent !== 'correct' && !certain(row))
    )
      return []
    if (intent === 'decide' && !/决定|确认通过|通过决议|确定|敲定|同意通过|就这么定/u.test(quote)) return []
    if (['group', 'associate', 'compare'].includes(intent) && topicIds.length < 2) return []
    const targets = topicIds.map((id) => labels.get(id))
    if (['group', 'associate'].includes(intent) && targets.includes(concept)) return []
    if (
      event.evidence &&
      (event.evidence !== row.text ||
        !Array.isArray(event.labels) ||
        event.labels.length !== targets.length ||
        event.labels.some((n, i) => n !== targets[i]))
    )
      return []
    const type = intent === 'group' && /为了|目的|服务于/u.test(row.text) ? 'associate' : intent
    return [
      {
        intent: type,
        concept,
        topicIds,
        labels: targets,
        ref,
        quote,
        evidence: row.text,
        provider,
        relation:
          type === 'associate' && (relation === '共同目的' || /为了|目的|服务于/u.test(row.text))
            ? '共同目的'
            : [
                  '新增',
                  '补充',
                  '回访',
                  '重点',
                  '关联',
                  '因果',
                  '先后',
                  '归属',
                  '对比',
                  '更正',
                  '决定',
                ].includes(relation)
              ? relation
              : '关联',
      },
    ]
  })
}
export function attachEvents(s, events, refs, provider) {
  const valid = bindEvents(s, events, refs, provider)
  const keys = new Set(valid.map((e) => e.ref + '|' + e.intent + '|' + e.concept))
  return [
    ...(s.semanticEvents || []).filter((e) => !keys.has(e.ref + '|' + e.intent + '|' + e.concept)),
    ...valid,
  ].slice(-300)
}

function time(at) {
  if (typeof at !== 'string' || !/^\d{1,2}:\d{2}(:\d{2})?$/.test(at)) return
  const parts = at.split(':').map(Number)
  if (parts.slice(1).some((n) => n > 59)) return
  return parts.reduce((n, x) => n * 60 + x, 0)
}
const factor = (x) => Math.max(0, Math.min(x, 1))
export function rankTopic({ explicit, links, decision, count, seconds, age }) {
  const parts = {
    explicit: +explicit,
    links: factor(links / 3),
    decision: +decision,
    mentions: factor(count / 4),
    duration: factor(seconds / 60),
    recent: factor(1 - age / 8),
  }
  return Math.round(Object.entries(priorityWeights).reduce((sum, [name, w]) => sum + parts[name] * w, 0))
}

export function eventKey(e) {
  return JSON.stringify([e.ref, e.evidence, e.intent, e.concept, e.topicIds, e.labels, e.relation, e.quote])
}

export function confirmedEvents(s) {
  const valid = bindEvents(
    s,
    s.semanticEvents,
    (s.records || []).map((_, i) => i),
  )
  return valid
    .filter((e) => !s.dismissedEvents?.includes(eventKey(e)))
    .map((e) => {
      const approved = !!s.acceptedEvents?.includes(eventKey(e))
      const children = e.topicIds.map((id) => s.outline.findIndex((b) => b.topicId === id))
      // Literal relations are automatic. Implicit references and changes of
      // parent are proposals until the presenter confirms them.
      const automatic =
        ['add', 'decide', 'correct'].includes(e.intent) ||
        (e.intent === 'emphasize' && emphasisCue.test(e.quote)) ||
        (['associate', 'compare'].includes(e.intent) &&
          e.labels.every((l) => e.quote.includes(l)) &&
          /为了|目的|服务于|关系到|共同|关联|对比|比较|影响/u.test(e.quote)) ||
        (['return', 'supplement'].includes(e.intent) &&
          e.labels.length === 1 &&
          e.quote.includes(e.labels[0]))
      return { ...e, children, approved, pending: !automatic && !approved }
    })
}

// The display tree has one parent per topic. Separate evidence-backed links
// are many-to-many, survive changing focus and never imply reparenting.
export function meetingGraph(
  session,
  { groups, focus, decisions, rows, blocked, emphasize, events, revisit },
) {
  const { outline, records = [] } = session
  const facts = []
  const plan = forecastSlots(records)
  const preparation = plan && !plan.complete ? plan : undefined
  for (const [ref, row] of records.entries()) {
    if (!usable(row)) continue
    if (revision.test(row.text)) {
      const namedFacts = facts.filter(
        (f) => row.text.includes(f.concept) || f.children.some((n) => row.text.includes(outline[n].label)),
      )
      const retract = namedFacts.length
        ? namedFacts
        : !orderedHits(row.text, outline).length
          ? facts.filter(
              (f) =>
                f.ref === ref - 1 || (/撤回|收回/u.test(row.text) && f.concept === facts.at(-1)?.concept),
            )
          : []
      for (const f of retract) facts.splice(facts.indexOf(f), 1)
      for (const event of events.filter((e) => e.ref === ref && e.intent === 'correct'))
        facts.push({ ...event, origin: '更正' })
      continue
    }
    const signal = localSignal(row, outline, records[ref - 1])
    if (
      signal &&
      signal.concept !== session.title &&
      !signal.children.some(
        (n) =>
          session.sources?.[outline[n].label]?.length &&
          !session.sources[outline[n].label].some((i) => i <= ref),
      )
    ) {
      facts.push({ ...signal, ref, origin: '原话' })
    }
    for (const event of events.filter((e) => e.ref === ref && !e.pending)) {
      if (!facts.some((f) => f.ref === ref && f.concept === event.concept && f.intent === event.intent))
        facts.push({ ...event, origin: event.approved ? '已确认' : '提纲' })
    }
  }
  const active = facts.filter(
    (f) =>
      (f.intent !== 'group' || groups.some((g) => g.ref === f.ref)) &&
      !blocked.has(f.concept) &&
      !f.children.some((n) => blocked.has(outline[n].label)),
  )
  const links = active.filter((f) => ['associate', 'compare'].includes(f.intent) && f.children.length > 1)
  const topics = outline.flatMap((b, index) => (named(b) ? [{ label: b.label, index }] : []))
  for (const name of [...active.map((f) => f.concept), ...groups.map((g) => g.label), focus?.label]) {
    if (name && !topics.some((t) => t.label === name)) topics.push({ label: name, index: -1 })
  }
  const latest = records.length - 1
  const priority = topics
    .filter((t) => !blocked.has(t.label))
    .map(({ label, index }) => {
      const related = active.filter((f) => f.concept === label)
      const explicit = related.some((e) => e.intent === 'emphasize')
      const neighbors = new Set()

      for (const f of [...links, ...groups]) {
        if ((f.concept || f.label) === label) for (const i of f.children) neighbors.add(i)
        if (f.children.includes(index)) neighbors.add(f.concept || f.label)
      }
      const sources = new Set([
        ...(Array.isArray(session.sources?.[label]) ? session.sources[label] : []),
        ...related.map((e) => e.ref),
      ])
      const refs = rows.filter((r) => r.text.includes(label) || sources.has(r.index))
      const seconds = Math.round(
        refs.reduce((n, r) => {
          const a = Number.isFinite(r.start) ? r.start : time(r.at),
            b = Number.isFinite(r.end) ? r.end : (time(r.to) ?? time(records[r.index + 1]?.at))
          return n + (b > a && b - a <= 120 ? b - a : 0)
        }, 0),
      )
      const count = refs.length,
        age = latest - (refs.at(-1)?.index ?? -100)
      const decision = decisions.includes(index) || related.some((e) => e.intent === 'decide')
      const score = rankTopic({ explicit, links: neighbors.size, decision, count, seconds, age })
      return { index, label, score, explicit, links: neighbors.size, decision, count, seconds, age }
    })
    .sort((a, b) => b.score - a.score || a.age - b.age || a.index - b.index)
  const latestReturn = active.findLast((e) => ['return', 'supplement'].includes(e.intent) && e.ref === latest)
  if (!revisit && latestReturn?.children.length === 1)
    revisit = { topic: latestReturn.children[0], point: -1 }
  let spotlight
  // Require a direct cue for a single-mention spotlight. Repeating a
  // phrase increases prominence but never creates a parent.
  if (emphasize && !revisit && !preparation) {
    const signals = active.filter(
      (f) =>
        ['emphasize', 'associate', 'compare'].includes(f.intent) &&
        latest - f.ref < 4 &&
        !groups.some((g) => g.label === f.concept),
    )
    const candidates = priority.filter((t) => signals.some((f) => f.concept === t.label))
    const winner =
      candidates.find((t) => signals.some((f) => f.concept === t.label && f.ref === latest)) || candidates[0]
    if (winner) {
      const same = signals.filter((e) => e.concept === winner.label)
      const link = same.findLast((f) => f.children.length >= 2)
      const recent = same.at(-1)
      const last = records.at(-1)
      if (
        (recent.ref === latest ||
          (certain(last) &&
            (last.text.includes(winner.label) ||
              link?.children.some((i) => last.text.includes(outline[i].label))))) &&
        !session.records.some((r) => r.speaker?.length > 1 && winner.label.includes(r.speaker))
      ) {
        spotlight = {
          label: winner.label,
          index: winner.index,
          children: link?.children || [],
          relation:
            link?.relation === '共同目的'
              ? '共同目的'
              : link?.intent === 'compare'
                ? '对比'
                : link
                  ? '关联'
                  : '重点',
          count: winner.count,
          explicit: winner.explicit,
          ref: recent.ref,
        }
      }
    }
  }
  const suggestions = events.filter(
    (e) =>
      e.pending &&
      ['associate', 'group', 'compare', 'return', 'supplement', 'emphasize'].includes(e.intent) &&
      !records.slice(e.ref + 1).some((r) => revision.test(r.text)) &&
      !groups.some((g) => g.ref === e.ref) &&
      (e.children.length || e.intent === 'emphasize') &&
      !blocked.has(e.concept),
  )
  return { priority, links, spotlight, preparation, suggestions, events: active, revisit }
}
