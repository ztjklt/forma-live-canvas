import { unreliable, disputed, isQuestion } from './statementChecks.js'
import { arrange, cardName } from './composition.js'
import { materialId } from './assetMemory.js'
import { artCandidates } from './editorial.js'
import { cueList, findCorrections, reviewFor, sourceVersion } from './playbook.js'
import { forecastSlots, isPrivate } from './meetingGraph.js'
import { gestureIsAction } from './visuals.js'
import { isBackchannel } from './speechRhythm.js'

// The fixed budget describes what is legible on one screen. All entries
// compete locally using material that has already arrived.
export const criteria = {
  accuracy: '忠实',
  clarity: '易懂',
  fit: '可读',
  continuity: '连贯',
  cost: '耗时与费用',
}
const reasons = {
  bars: '数值和单位可核对，放在同一尺度上更容易看出差距',
  cause: '发言明确说出了原因和结果',
  contrast: '原话给出了两种可对照的情况',
  debate: '同一辩题有两方的完整发言',
  steps: '按讲者给出的先后顺序展开',
  timeline: '时间和事件可以一一对应',
  question: '保留讲者的问题，等待回答',
  pair: '把问题和紧接着的回答放在一起',
  illustration: '有已就绪的配图，原话也能完整保留',
  points: '已按预告的数量收齐原话',
  quote: '保留这句原话的语气和限定条件',
}

const changesTopic =
  /^(?:那|好|我们|咱们)?[，,\s]*(?:换(?:一|个|一下|一个)?(?:话题|问题)|说点别的|另外(?:一件事|[，,])|先不回答|这个问题(?:先|暂时)?(?:跳过|放一放|不回答|稍后再)|回到(?:刚才|之前|上个))/u
const ready = (r) =>
  r?.text &&
  !r.partial &&
  r.final !== false &&
  !r.speakerReview &&
  !isPrivate(r.text) &&
  !unreliable.test(r.text) &&
  !disputed.test(r.text)
export const ranked = (kind, name, reason, values, card) => {
  const scores = Object.fromEntries(Object.keys(criteria).map((k, i) => [k, values[i]]))
  return { kind, name, reason, scores, score: values.reduce((a, b) => a + b, 0), card }
}

// A forecast is a private, temporary plan. Slots can only be filled by
// consecutive, numbered and complete turns. Any digression cancels the plan.
export function prepareNext(live) {
  const plan = forecastSlots(live.records)
  if (!plan) return
  const { slots, filled, ref: i } = plan
  const candidates =
    live.autoArt === false
      ? []
      : artCandidates({
          label: plan.subject,
          points: slots.map((s) => s.text).filter(Boolean),
          library: live.library,
          theme: live.theme,
        })
  const complete = filled === plan.count
  let card
  if (complete && slots.length <= 3) {
    const step = plan.kind === 'steps'
    card = {
      kind: plan.kind,
      id: 'plan-' + i,
      label: plan.subject || plan.noun,
      indices: [i, ...slots.map((s) => i + s.order)],
      source: '原文',
      ...(step
        ? { items: slots.map((s) => ({ text: s.text, tag: '第' + s.order + '步' })) }
        : { points: slots.map((s) => s.text) }),
    }
  }
  return { ...plan, slots, filled, complete, card, asset: candidates[0]?.asset }
}

function mapReason(live, last) {
  const s = live.structure || {}
  const g = s.groups?.find((g) => g.ref === last)
  if (g) return '讲者明确归组，只移动「' + g.children.map((n) => live.outline[n].label).join('、') + '」'
  if (s.revisit) return '回到「' + live.outline[s.revisit.topic].label + '」，在原位置补充'
  const f = s.spotlight
  if (f)
    return f.children.length
      ? f.children.length + ' 个话题与「' + f.label + '」相关，保留原层级'
      : '讲者明确强调「' + f.label + '」，一次也可以成为重点'
  if (s.focus && live.records[last]?.text.includes(s.focus.label))
    return '多次提及「' + s.focus.label + '」，突出主题并保留现有连线'
}

function currentCards(live, last, reactions) {
  // Bounded look-back. Avoid re-searching the entire asset library for
  // every line of an hour-long recording when only the tail can be new.
  const start = Math.max(last - 7, 0)
  const records = live.records.slice(start)
  const sources = Object.fromEntries(
    Object.entries(live.sources || {})
      .filter(([, indices]) => Array.isArray(indices) && indices.includes(last))
      .map(([name, indices]) => [name, indices.map((n) => n - start)]),
  )
  const context = {
    ...live,
    autoArt: false,
    records,
    sources,
    outline: (live.outline || []).filter((t) => sources[t.label]?.includes(last - start)),
  }
  const raw = arrange([records.at(-1)], [], false, reactions)[0]
  if (raw && isQuestion(raw.text)) {
    const { text, speaker, at, source } = raw
    return [{ kind: 'question', id: 'r' + last, indices: [last], text, speaker, at, source }]
  }
  const { deck } = cueList(records, context, false, [], 'interview', reactions)
  if (raw?.kind === 'bars') deck.push({ ...raw, indices: [records.length - 1] })
  const result = deck
    .filter((c) => c.indices?.at(-1) === records.length - 1)
    .map((c) => ({ ...c, indices: c.indices.map((i) => i + start) }))
  const latest = result.find((c) => c.text && c.kind !== 'debate')
  if (
    latest &&
    latest.kind !== 'question' &&
    latest.kind !== 'bars' &&
    latest.kind !== 'illustration' &&
    (!latest.mood || gestureIsAction(latest.mood)) &&
    latest.text.length >= 6 &&
    latest.text.length <= 42 &&
    live.autoArt !== false &&
    !context.outline.some(
      (t) => Object.hasOwn(live.photos || {}, t.label) && !live.photos[t.label]?.automatic,
    )
  ) {
    const match = artCandidates({
      points: [latest.text],
      library: live.library,
      theme: live.theme,
      history: live.artHistory,
      topicId: context.outline[0]?.topicId,
    })[0]
    if (match && (match.manual || match.score >= 4.5 || match.asset.celebration)) {
      // Keep this local copy as plain text. Otherwise a previous portrait's
      // continuity bonus can make “我来介绍” outrank the thing being introduced.
      delete latest.mood
      result.push({
        kind: 'illustration',
        id: 'pic-' + last,
        indices: [last],
        source: '原文',
        text: latest.text,
        speaker: latest.speaker,
        at: latest.at,
        img: match.asset.src,
      })
    }
  }
  if (latest && latest.kind !== 'question')
    result.push({
      kind: 'quote',
      source: '原文',
      text: latest.text,
      at: latest.at,
      speaker: latest.speaker,
      indices: [last],
      id: 'original-' + last,
    })
  return result
}

export function chooseVisual(
  live,
  { width = 1200, current = 'map', mode = live?.sceneMode || 'auto', reactions = true } = {},
) {
  const records = live?.records || []
  const last = records.length - 1
  const row = records[last]
  const map = (reason, values) => ranked('map', live?.overview ? '总览' : '导图', reason, values)
  const fallback = (reason, blocked = true) => {
    const winner = ranked('hold', '保持画面', reason, [35, 20, 15, 15, 10])
    return { winner, ranked: [winner], blocked, ref: last }
  }
  if (!row || row.partial || row.final === false) return fallback('等待完整发言', false)
  if (!ready(row) || live.needsReview || live.summaryReview)
    return fallback('有保密、待核对或尚未确定的内容，暂停自动切换')
  if (isBackchannel(row.text)) return fallback('简短回应不改变画面', false)
  const prep = prepareNext(live)
  if (prep && !prep.complete)
    return { ...fallback('已预排 ' + prep.count + ' 个位置，等讲者说出具体内容', false), prep }
  const anchor = mapReason(live, last)
  const choices = [
    anchor
      ? map(anchor, [35, 25, 15, 15, 10])
      : map('保留上下文，沿用已有位置', [
          35,
          9,
          live.overview && width < 640 ? 7 : 13,
          current === 'map' ? 15 : 8,
          10,
        ]),
  ]
  const start = Math.max(0, last - 12)
  const endRecords = records.slice(start)
  const checks = findCorrections(endRecords)
  const cards = currentCards(live, last, reactions)
  if (prep?.card) cards.unshift(prep.card)
  for (const c of cards) {
    if (
      !c.indices.every((i) => ready(records[i])) ||
      reviewFor({ ...c, indices: c.indices.map((i) => i - start) }, { ...live, records: endRecords }, checks)
    )
      continue
    if (c.kind === 'question' && (!isQuestion(c.text) || c.text.length > 48)) continue
    if (
      (c.kind === 'pair' || c.answerChart) &&
      (!/[？?]$/u.test(c.question || c.label) || /[？?]/u.test(c.text) || changesTopic.test(c.text))
    )
      continue
    if (
      c.kind === 'bars' &&
      (!c.bars.length ||
        c.bars.some(
          (b) => !Number.isFinite(b.width) || b.width < 0 || b.width > 100 || !String(b.count).trim(),
        ))
    )
      continue
    const simple = ['quote', 'question'].includes(c.kind)
    const textSize =
      c.items?.reduce((n, item) => n + item.text.length, 0) ||
      (c.text?.length || 0) + (c.question?.length || 0)
    const content =
      {
        bars: 25,
        quote: c.mood ? 17 : 9,
        question: mode === 'interview' ? 21 : 14,
        pair: mode === 'interview' ? 24 : 21,
        illustration: 20,
      }[c.kind] ?? 24
    const fit =
      15 -
      (textSize > 44 ? 3 : 0) -
      (width < 640 && (textSize > 28 || c.items?.length > 2 || c.bars?.length > 3) ? 5 : 0)
    const continuity = c.kind === current ? 15 : 10
    const rating = ranked(
      c.kind,
      cardName(c),
      c.answerChart ? '用原问题作标题，统一尺度对比两次用时' : reasons[c.kind],
      [
        c.answerChart || simple || c.kind === 'bars' ? 35 : 34,
        content,
        fit,
        continuity,
        c.kind === 'illustration' ? 9 : 10,
      ],
      c,
    )
    const idx = choices.findIndex((x) => x.kind === rating.kind)
    if (idx < 0) choices.push(rating)
    else if (choices[idx].score < rating.score || c.answerChart) choices[idx] = rating
  }
  if (!anchor && current !== 'map' && choices.every((c) => !c.card || c.kind === 'quote'))
    choices[0] = map('新内容回到导图，避免沿用上一个话题的画面', [35, 15, 14, 9, 10])
  choices.push(ranked('hold', '保持画面', '切换收益有限时保留当前画面', [32, 9, 14, 15, 10]))
  choices.sort((a, b) => b.score - a.score)
  const winner = choices[0]
  const key = JSON.stringify([
    live.id,
    last,
    winner.kind,
    winner.card?.img ? materialId(winner.card.img) : null,
    sourceVersion(winner.card?.indices || [last], records),
  ])
  return { winner, ranked: choices, key, ref: last, prep }
}
