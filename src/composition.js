import { interviewRows, possibleQuestion } from './interview.js'
import { timeComparison, chartFor, chartTurn } from './live.js'
import { seriesFor } from './series.js'
import { catalogue as artworks } from './inkArt.js'
import { artCandidates } from './editorial.js'
import { isGesture, reactionFor, gestureIsAction } from './visuals.js'
import { relationFrame, relationNames } from './relations.js'
import { brainstormFrame } from './brainstorm.js'
import { excerptNumber } from './publicMap.js'
import { pollFrame } from './polls.js'

export const kindName = {
  ...relationNames,
  atlas: '章节导览',
  poll: '现场投票',
  brainstorm: '头脑风暴',
  illustration: '图文',
  quote: '原话',
  question: '提问',
  pair: '问答',
  bars: '对比图',
  points: '要点',
  idea: '观众投稿',
  focus: '讨论焦点',
}
export function chartForm(card) {
  if (card.kind !== 'bars' || card.bars.length === 2) return 'bars'
  return (
    seriesFor(
      card.bars.map((v) => v.label + ' ' + v.count + v.unit),
      card.label,
    )?.type || 'bars'
  )
}
export function cardName(card) {
  const form = chartForm(card)
  return form === 'line' ? '趋势图' : form === 'ring' ? '占比图' : kindName[card.kind]
}
const size = (text) => Array.from(text).length
const uncertain = /预计|将来|更正|口误|不对|假设|估计|可能|大概|如果|大约|至少|最多|暂定|[?？]/u

export function imageFor(text) {
  return artCandidates({ points: [text] })[0]?.asset.src
}

function comparison(label, points) {
  const chart = chartFor(points, label)
  if (!chart) return
  if (chart.metrics) return points.length <= 2 ? chart.metrics : undefined
  const values = chart.series.values
  const max = values.length === 1 ? 100 : Math.max(...values.map((v) => v.count))
  return values.map((v) => ({ ...v, width: (v.count / max) * 100 }))
}

// Do not truncate a long utterance or synthesize a missing conclusion. The
// speaker can select a shorter excerpt in the transcript picker.
export function arrange(records, outline = [], allowArt = true, showReactions = true, manual = new Map()) {
  const rows = interviewRows(records)
  const cards = []
  for (const [index, { text, speaker, at }] of rows.entries()) {
    if (
      records[index].partial ||
      records[index].final === false ||
      !text ||
      size(text) > 64 ||
      /^(嗯+|哦+|啊+|对|好的|是的|好)[。！.，,]*$/.test(text)
    )
      continue
    const base = { id: 'r' + index, indices: [index], text, speaker, at, source: '原文' }
    const durations = !uncertain.test(text) && timeComparison(text)
    const series = chartTurn(text)
    const rawPair =
      text.match(/^([\p{Script=Han}]{2,6})[：:]\s*(.+)$/u) ||
      text.match(/^([\p{Script=Han}]{1,4}(?:率|占比|比重|份额))[,，]?\s*(\d+(?:\.\d+)?[%％][。]?)$/u)
    const points =
      durations ||
      series?.points ||
      rawPair?.[2]
        .replace(/[。；;]$/u, '')
        .split(/[，,、；;]/u)
        .map((s) => s.trim())
    const label = durations ? '用时对比' : series?.label || rawPair?.[1]
    const asking = /[?？]|(?:吗|呢)[。！!]*$/.test(text)
    const bars = points && !asking && comparison(label, points)
    const before = possibleQuestion(rows, index)
    const mood = showReactions && !manual.has(index) && !bars && !asking && reactionFor(text)
    const img =
      !bars &&
      !asking &&
      size(text) <= 42 &&
      (manual.has(index)
        ? manual.get(index)?.src
        : allowArt && (!mood || gestureIsAction(mood)) && imageFor(text))
    if (bars) cards.push({ ...base, kind: 'bars', label, bars })
    else if (asking) cards.push({ ...base, kind: 'question' })
    else if (img) cards.push({ ...base, kind: 'illustration', img })
    else if (
      before === index - 1 &&
      before >= 0 &&
      !records[before].partial &&
      records[before].final !== false &&
      size(text) <= 44
    )
      cards.push({
        ...base,
        indices: [before, index],
        kind: 'pair',
        question: rows[before].text,
        host: rows[before].speaker,
      })
    else cards.push({ ...base, kind: 'quote', ...(mood ? { mood } : {}) })
  }
  for (const [index, b] of outline.entries()) {
    if (!b.points?.length || !b.label) continue
    const bars = comparison(b.label, b.points)
    const common = { label: b.label, source: '画布提纲', ...(b.from ? { excerpt: index + 1 } : {}) }
    if (bars) cards.push({ ...common, kind: 'bars', bars, id: 'b' + index })
    else
      for (let i = 0; i < b.points.length; i += 3)
        cards.push({ ...common, id: 'b' + index + '-' + i, kind: 'points', points: b.points.slice(i, i + 3) })
  }
  return cards
}

// Whitelist only fields that are actually drawn. No presenter notes, QR
// session, other suggestions, or source paragraphs are sent to a screen.
export function publishScene(card, theme, showNames = true) {
  const { kind } = card
  if (Object.hasOwn(relationNames, kind)) return { ...relationFrame(card, showNames), theme }
  if (kind === 'brainstorm') return { ...brainstormFrame(card, showNames), theme }
  if (kind === 'poll') return { kind, theme, source: '现场投票', ...pollFrame(card) }
  const frame = { kind, theme, source: card.source }
  if (kind === 'atlas') {
    frame.label = card.label
    if (artworks.some((a) => a.id === card.artId)) frame.artId = card.artId
    frame.items = card.items.slice(0, 4).map(({ text, tag }) => ({ text, tag }))
    return frame
  }
  if (kind === 'bars' || kind === 'points' || kind === 'focus') {
    if (kind === 'focus') {
      frame.count = card.count
      const bins = card.bins
      if (
        Array.isArray(bins) &&
        bins.length >= 2 &&
        bins.length <= 16 &&
        bins.every((b) => Number.isSafeInteger(b) && b >= 0) &&
        bins.reduce((a, b) => a + b, 0) === card.count
      )
        frame.bins = [...bins]
      if (card.pinned) frame.pinned = true
      if (card.scope) frame.scope = card.scope
    }
    const excerpt =
      card.excerpt || ((kind === 'focus' || card.source === '画布提纲') && excerptNumber(card.label))
    if (showNames && Number.isInteger(excerpt)) frame.excerpt = excerpt
    frame.label = !showNames && excerpt ? '片段 ' + excerpt : card.label
    if (kind === 'bars')
      frame.bars = card.bars.map(({ label, count, unit, width }) => ({ label, count, unit, width }))
    else frame.points = [...card.points]
  } else {
    frame.text = card.text
    if (kind === 'illustration') frame.img = card.img
    if (kind === 'quote' && isGesture(card.mood)) frame.mood = card.mood
    if (kind === 'pair') {
      frame.question = card.question
      if (showNames) frame.host = card.host
    }
  }
  if (showNames && card.speaker) frame.speaker = card.speaker
  if (card.at) frame.at = card.at
  return frame
}
