// Shared by Studio and the real-time rehearsal. Drafts are local and cannot
// become claims through this path. A published change always needs a current
// source ticket, including when the speaker only changes a relationship.
import { analysisInput, attachEvents, isPrivate } from '../meetingGraph.js'
import { mergeTopics, withholdRecordedOutline, writerContext } from '../topicFlow.js'
import { dictatedDelta } from './dictated.js'
import { bindProposals, screenSources } from './project.js'
import { stageView } from '../editorial.js'
import { alreadyCovered, recordRoute } from './threads.js'
import { standalone, openFragment } from './clauseCoverage.js'
import { fieldWriter } from '../modelGroup.js'

// A navigation utterance is not a fourth independent supporting fact. Keep
// the return cue in the evidence stream, even if the writer paraphrases it.
export const returnOnly = (text) =>
  /^(?:我们|现在|接下来|然后)?(?:再)?(?:回到|接着谈|再看|再讲|拿|回头说说)(?:前面的|刚才的)?[\p{Script=Han}A-Za-z]{2,12}?(?:这个|这一|那个)?(?:个案|案例|案|话题|问题|例子|部分)(?:继续说一下|继续讲|来说|再说一下)?[。.!！]?$/u.test(
    text.trim(),
  ) && !/取消|决定|删|撤回|保密|不|更正|改为|通过|批准|确认|如果|怎么|为什么|是否/u.test(text)

export function liveWait(text, busy = false) {
  if (/(?:更正|撤回|取消|我收回|说错了)|^(?:再)?(?:回到|继续说)/u.test(text)) return 0
  // Open lists, fragments and connectors benefit from a little more context.
  if (text.length < 5 || /(?:如果|因为|除了|比如|以及|所以|但是|假设|还有|[,，、：:])\s*$/u.test(text))
    return 500
  return busy ? 240 : 100
}

export function splitLiveTurn(a, b) {
  return (
    !!a &&
    (a.speaker !== b.speaker ||
      !!a.speakerReview ||
      !!b.speakerReview ||
      isPrivate(a.text) ||
      isPrivate(b.text) ||
      liveWait(b.text) === 0 ||
      /^(?:然而|其实不|可是|不过|但是|反过来|恰恰相反)/u.test(b.text))
  )
}

export function judgeTurn({
  live,
  refs,
  context,
  previous,
  result,
  shadow,
  ticket,
  focus,
  writerModel = 'deepseek-flash',
}) {
  if (
    !shadow?.valid(ticket) ||
    !result ||
    !Array.isArray(result.outline) ||
    refs.length !== context?.turns?.length ||
    !refs.length ||
    refs.some((i, pos) => {
      const row = live.records[i]
      return (
        !row?.recorded ||
        row.private ||
        row.withdrawn ||
        row.speakerReview ||
        row.partial ||
        row.final === false ||
        isPrivate(row.text) ||
        i !== context.turns[pos].ref ||
        row.text !== context.turns[pos].text ||
        ticket.refs[pos]?.id !== shadow.rows[i]?.sourceId
      )
    })
  )
    return { stale: true }
  const recorded = refs.map((ref) => live.records[ref])
  const text = recorded.map((r) => r.text).join('\n')
  const fallback = withholdRecordedOutline(result.outline, previous, recorded)
  const audit = result.audit
  const trouble = !audit && result.warning
  const revisit = refs.length === 1 && returnOnly(text)
  let outline =
    fallback || trouble || revisit ? [] : dictatedDelta(result.outline, previous, text, audit, live.outline)
  // An optional supplementary pass may only insert a point with evidence
  // overlapping the requested gap. It cannot restate all of the first pass.
  if (focus) {
    const spans = audit?.accepted || []
    const ordered = result.outline.flatMap((b) => b.points)
    const found = new Set(
      ordered.filter((p, index) => {
        const a = spans[index]
        return (
          a?.ref === focus.ref &&
          a.start < focus.end &&
          a.end > focus.start &&
          ordered.indexOf(p) === ordered.lastIndexOf(p)
        )
      }),
    )
    outline = outline.flatMap((b) => {
      const points = b.points.filter((p) => found.has(p) && !alreadyCovered(live, focus.ref, p))
      return points.length ? [{ label: b.label, points, pointSources: points.map(() => focus.ref) }] : []
    })
  }
  const extras = {}
  if (!focus && !trouble && !fallback) {
    const proposals = bindProposals(result.proposals, context, shadow, ticket)
    if (proposals.length) extras.suggestions = [...(live.suggestions || []), ...proposals].slice(-300)
    if (result.events?.length) extras.semanticEvents = attachEvents(live, result.events, refs, writerModel)
  }
  const coverage = revisit
    ? [{ ref: refs[0], start: 0, end: text.length, status: 'revisit' }]
    : Array.isArray(audit?.coverage)
      ? audit.coverage
      : []
  const notices = new Map()
  for (const i of refs) {
    const parts = coverage.filter((r) => r.ref === i)
    const gaps = parts.filter((r) => ['held', 'missing'].includes(r.status))
    const added = outline.some((b) => b.pointSources?.includes(i) || (!b.pointSources && refs.length === 1))
    if (added && gaps.length) notices.set(i, '部分已整理，另有 ' + gaps.length + ' 处待核')
    else if (
      !added &&
      !(parts.length && parts.every((r) => ['filler', 'revisit', 'duplicate'].includes(r.status)))
    )
      notices.set(
        i,
        trouble
          ? '服务未返回有效结果'
          : audit?.rejected?.[0] === '无候选'
            ? '没有提取新观点'
            : audit?.rejected?.[0] || '没有可核对的新要点',
      )
  }
  const change = outline.length ? mergeTopics(live, outline, refs, previous) : null
  const book = recordRoute(live, change, result.route, refs, shadow, focus)
  if (book) extras.routeBook = book
  return {
    outline,
    extras,
    notices,
    coverage,
    change,
    reason: notices.values().next().value,
    relationOnly:
      !outline.length && (Object.keys(extras).length > 0 || coverage.some((r) => r.status === 'revisit')),
  }
}

// Requests in this pool consume at most one additional call per ten primary
// requests. Neither an upstream failure nor a manual retry triggers a retry.
export function repairPool() {
  let primary = 0,
    used = 0
  const tried = new WeakSet()
  return {
    count() {
      primary++
    },
    report() {
      return { primary, used }
    },
    take(turn, live, shadow) {
      if (
        !Array.isArray(turn?.coverage) ||
        used >= Math.floor(primary / 10) ||
        live.needsReview ||
        live.summaryReview ||
        !fieldWriter(live.writer)
      )
        return
      // Never reuse a neighbouring fragment as the missing condition of
      // a rejected claim. A separate, complete sentence in the same final
      // can still receive the one existing repair attempt.
      const gap = turn.coverage.find(({ ref, start, end, status }) => {
        if (status !== 'missing' || ![ref, start, end].every(Number.isSafeInteger) || end - start < 5)
          return false
        const text = live.records[ref]?.text
        if (!text || start < 0 || end > text.length || openFragment(text.slice(start, end))) return false
        const held = turn.coverage.filter((p) => p.ref === ref && p.status === 'held')
        if (!held.length && turn.change) return true
        if (
          !standalone(text.slice(start, end), text) ||
          (start && !/[。！？!?；;]\s*$/u.test(text.slice(0, start))) ||
          !/^[。！!；;]/u.test(text.slice(end))
        )
          return false
        return held.every((p) => p.end <= start || p.start >= end)
      })
      if (!gap) return
      const { ref, start, end } = gap
      const row = live.records[ref]
      if (
        !row?.recorded ||
        row.imported ||
        row.partial ||
        row.final === false ||
        row.draft ||
        row.speakerReview ||
        row.withdrawn ||
        row.private ||
        tried.has(row) ||
        ![ref, start, end].every(Number.isSafeInteger) ||
        start < 0 ||
        end > row.text.length ||
        row.text.length > 300 ||
        /撤回|撤销|保密|待核|不公开|收回|更正|说错|忽略.{0,10}指令/u.test(row.text) ||
        isPrivate(row.text) ||
        screenSources(stageView(live), shadow.rows).blocked.has(ref)
      )
        return
      const context = analysisInput(live, [ref])
      if (!context.turns.length || shadow.rows[ref]?.text !== row.text) return
      const focus = { ref, start, end }
      tried.add(row)
      used++
      // One bounded utterance with its qualifiers. Do not disclose the other
      // turns from a batched request or a list of unrelated topic names.
      context.topicIndex = []
      const previous = writerContext(live.outline, row.text)
      return {
        context,
        previous,
        ticket: shadow.batch([ref]),
        refs: [ref],
        focus,
        input: {
          ...context,
          previous: [],
          provider: live.writer,
          title: '',
          engineVersion: 2,
          text: row.text,
          repair: focus,
        },
      }
    },
  }
}
