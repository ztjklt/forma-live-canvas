import { collect } from './live.js'
import { pastedExcerpts, sourceRows } from './launch.js'
import { interviewRows } from './interview.js'
import { literalTurn } from './topicFlow.js'

// Convert explicit pasted speaker prefixes once. Don't reinterpret a hand-written
// heading as a person's name, or strip whitespace from a previous split.
export function transcriptRows(records) {
  return records.map((r) => {
    if (r.at || r.speaker) return r
    const [{ at, speaker, text }] = interviewRows([r])
    return speaker ? { ...r, at, speaker, text } : r
  })
}

export function splitAt(text, offset) {
  if (!Number.isInteger(offset) || offset <= 0 || offset >= text.length) return null
  // The DOM caret counts UTF-16 units. Never cut a surrogate pair.
  if (/[\uD800-\uDBFF]/.test(text[offset - 1])) return null
  const first = text.slice(0, offset),
    second = text.slice(offset)
  return first.trim() && second.trim() ? { text: first, second } : null
}

function shift(ids, index, split) {
  if (!split) return ids
  return ids.flatMap((i) => (i === index ? [i, i + 1] : [i > index ? i + 1 : i]))
}

// Rebuild a recording with the same grouping as live capture. Keep the source
// row for each excerpt even if the same phrase occurs in another turn.
export function appendExcerpt(outline, sources, record, index) {
  const next = collect(outline, record)
  const last = next.at(-1)
  if (!last || (next.length === outline.length && last.points.length === outline.at(-1).points.length))
    return { outline, sources }
  const ids = sources?.[last.label] || []
  return { outline: next, sources: { ...sources, [last.label]: [...ids, index] } }
}

function excerpts(session, records, changedText) {
  if (session.speech === 'local') {
    // Adding names to a structured paste must not turn its headings into dialogue.
    if (!changedText)
      return { outline: session.outline, sources: session.sources ?? sourceRows(session.outline, records) }
    const structured = session.outline.length && session.outline.every((b) => !b.from)
    return pastedExcerpts(structured ? records.map(({ text }) => ({ text })) : records)
  }
  let result = { outline: [], sources: {} }
  records.forEach((record, i) => {
    const next = literalTurn({ ...result, records, writer: 'excerpt' }, record, i)
    result = next
      ? { outline: next.outline, sources: next.sources }
      : appendExcerpt(result.outline, result.sources, record, i)
  })
  return result
}

export function correctionPatch(session, draft) {
  const { index, text, second, all } = draft
  const records = transcriptRows(session.records)
  const original = records[index]
  if (!original) throw Error('原文已变化，请重新选择这段发言')
  const speaker = draft.speaker.trim()
  const split = typeof second === 'string'
  const nextSpeaker = draft.nextSpeaker?.trim()
  if (!text.trim() || (split && !second.trim())) throw Error('发言内容不能为空')
  if (split && (!speaker || !nextSpeaker || speaker === nextSpeaker)) throw Error('请填写两位不同的发言人')
  if (all && (!original.speaker || !speaker)) throw Error('整场改名需要原名和新名字')
  if (all) {
    records.forEach((r, i) => {
      if (r.speaker === original.speaker) records[i] = { ...r, speaker }
    })
  }
  // The two turns share the recording's original time span. Never invent a
  // second timestamp from character counts or change unrelated record fields.
  records[index] = { ...original, speaker, text }
  if (split) records.splice(index + 1, 0, { ...original, speaker: nextSpeaker, text: second })
  const patch = {
    records,
    aiReport: undefined,
    ...(split || original.text !== text
      ? { semanticEvents: undefined, acceptedEvents: undefined, dismissedEvents: undefined }
      : {}),
    pendingBatches: (session.pendingBatches || []).map((batch) => shift(batch, index, split)),
  }
  if (session.writer === 'excerpt' && !session.corrected) {
    const next = excerpts(session, records, split || original.text !== text)
    // A serial number can move after splitting a recording. Follow the source
    // row for explicitly placed pictures, including an explicit removal.
    if (session.speech !== 'local' && session.photos) {
      const photos = {}
      for (const [label, photo] of Object.entries(session.photos)) {
        const row = session.sources?.[label]?.[0]
        const target =
          row == null
            ? null
            : Object.keys(next.sources).find((key) =>
                next.sources[key].includes(split && row > index ? row + 1 : row),
              )
        photos[target || label] = photo
      }
      patch.photos = photos
    }
    return { ...patch, ...next }
  }
  // These links describe the input batch, not a verbatim quote. stageView
  // checks the current text again before showing a speaker beside a quote.
  const sources = Object.fromEntries(
    Object.entries(session.sources || {}).map(([key, ids]) => [key, shift(ids, index, split)]),
  )
  const remap = (split || original.text !== text) && session.outline.some((b) => Array.isArray(b.pointSources))
  const outline = !remap ? session.outline : session.outline.map((b) => {
    if (!Array.isArray(b.pointSources)) return b
    // The original wording no longer identifies a half after a split.
    return { ...b, pointSources: b.pointSources.map((i) =>
      i === index ? null : split && i > index ? i + 1 : i,
    ) }
  })
  return { ...patch, outline, sources, needsReview: !!session.outline.length }
}

export function correctionUndo(session) {
  const {
    records,
    sources,
    outline,
    page,
    needsReview,
    aiReport,
    photos,
    pendingBatches,
    semanticEvents,
    acceptedEvents,
    dismissedEvents,
  } = session
  return {
    records,
    sources,
    outline,
    page,
    needsReview,
    aiReport,
    photos,
    pendingBatches,
    semanticEvents,
    acceptedEvents,
    dismissedEvents,
  }
}

// Literal, case-insensitive search. Map normalized text back to DOM offsets so
// full-width letters and emoji are highlighted without rewriting the original.
export function matchRanges(text, query) {
  const needle = query.trim().normalize('NFKC').toLowerCase()
  if (!needle) return []
  const offsets = []
  let value = '',
    pos = 0
  for (const char of text) {
    const folded = char.normalize('NFKC').toLowerCase()
    for (let i = 0; i < folded.length; i++) offsets.push(pos)
    pos += char.length
    value += folded
  }
  const ranges = []
  for (let at = value.indexOf(needle); at !== -1; at = value.indexOf(needle, at + needle.length)) {
    const last = offsets[at + needle.length - 1]
    const end = last + (text.codePointAt(last) > 0xffff ? 2 : 1)
    if (offsets[at] >= (ranges.at(-1)?.[1] ?? 0)) ranges.push([offsets[at], end])
  }
  return ranges
}

// Never pass a filtered array index to an edit, source link or undo operation.
export function reviewMatches(rows, { query = '', speaker = null, pending = false } = {}) {
  return rows.flatMap((row, index) => {
    if (speaker !== null && (row.speaker || '') !== speaker) return []
    if (pending && !row.speakerReview) return []
    const ranges = matchRanges(row.text, query)
    if (query.trim() && !ranges.length) return []
    return [{ index, ranges }]
  })
}
