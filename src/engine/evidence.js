import { hiddenSpeech } from '../speechRelations.js'

// A journal is already ordered and holds at most one version per source. Fail
// closed on conflicting snapshots, drafts, withdrawn and non-retainable rows.
export function evidenceIndex(rows) {
  const index = new Map()
  const seen = new Set()
  for (const row of rows) {
    const id = row?.sourceId
    if (seen.has(id)) {
      index.delete(id)
      continue
    }
    seen.add(id)
    if (
      typeof id === 'string' &&
      id &&
      Number.isSafeInteger(row.revision) &&
      row.revision > 0 &&
      !row.private &&
      !row.draft &&
      !row.withdrawn &&
      !row.partial &&
      row.final !== false &&
      !row.speakerReview &&
      row.kind !== 'withdraw' &&
      !hiddenSpeech(row.text) &&
      row.text.trim()
    )
      index.set(id, row)
  }
  return index
}

export const refFor = ({ sourceId, revision, text }, start = 0, end = text.length) => ({
  sourceId,
  revision,
  start,
  end,
})

const dividesCharacter = (text, i) =>
  /[\udc00-\udfff]/u.test(text[i] || '') && /[\ud800-\udbff]/u.test(text[i - 1] || '')

export function validRef(ref, index) {
  const row = index.get(ref?.sourceId)
  if (!row || row.revision !== ref.revision) return false
  const { start, end } = ref
  return (
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    start < end &&
    end <= row.text.length &&
    !dividesCharacter(row.text, start) &&
    !dividesCharacter(row.text, end)
  )
}

export const versionKey = ({ sourceId, revision }) => sourceId + '@' + revision
export const refKey = (r) => versionKey(r) + '/' + r.start + '-' + r.end

export function uniqueRefs(refs) {
  return [...new Map(refs.map((r) => [refKey(r), r])).values()]
}

// Only trusted outline adapters may use short source ids. A proposal or
// correction MUST be bound to the exact source revision and UTF-16 range.
export function resolveRefs(values, index) {
  const refs = []
  for (const value of values || []) {
    const row = typeof value === 'string' && index.get(value)
    if (row) refs.push(refFor(row))
    else if (validRef(value, index)) refs.push(refFor(index.get(value.sourceId), value.start, value.end))
  }
  return uniqueRefs(refs)
}
