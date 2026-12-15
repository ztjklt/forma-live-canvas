import { hiddenSpeech } from '../speechRelations.js'
import { evidenceIndex, refFor, validRef, versionKey } from './evidence.js'

export const relationLabels = Object.freeze({
  related: '关联',
  parallel: '并列',
  compare: '对比',
  progress: '先后',
  purpose: '为了',
  contains: '包含',
  example: '举例',
  support: '支持',
  rebut: '反驳',
  condition: '条件',
  cause: '导致',
  input: '变量',
  defines: '解读',
})

const fields = new Set(['op', 'ref', 'rev', 'quote', 'start', 'end', 'target', 'from', 'to', 'requires'])
const unsafe = (s) => hiddenSpeech(s) || /[<>]|(?:https?|javascript|data|file):|www\.|:\/\//iu.test(s)

// If the same quote occurs twice a range supplied by the caller is required.
// A later correction invalidates all dependencies, including optional context.
export function proposalRef(item, row) {
  const start = item.start ?? row.text.indexOf(item.quote)
  return refFor(row, start, item.end ?? start + item.quote.length)
}

function problem(p, index, allowed, versions) {
  if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some((s) => !fields.has(s)))
    return 'schema'
  const unary = p.op === 'resume' || (p.op === 'example' && 'target' in p)
  const quoteOnly = p.op === 'formula'
  // Only deterministic parsing may create mathematical dependencies.
  if (
    typeof p.op !== 'string' ||
    ['input', 'defines'].includes(p.op) ||
    (!quoteOnly && !unary && !Object.hasOwn(relationLabels, p.op))
  )
    return 'operation'
  if (quoteOnly && ('target' in p || 'from' in p || 'to' in p || p.requires?.length)) return 'endpoints'
  if (!quoteOnly && (unary ? 'from' in p || 'to' in p : 'target' in p || p.from === p.to)) return 'endpoints'
  const ids = quoteOnly ? [] : unary ? [p.target] : [p.from, p.to]
  if (ids.some((id) => unsafe(id) || !allowed.has(id))) return 'target'
  const row = index.get(p.ref)
  if (!row || p.rev !== row.revision || unsafe(p.ref)) return 'version'
  if (unsafe(p.quote) || p.quote.length > 512 || !p.quote.trim()) return 'quote'
  if ('start' in p || 'end' in p) {
    if (!Number.isSafeInteger(p.start) || !Number.isSafeInteger(p.end)) return 'range'
  } else if (row.text.indexOf(p.quote) !== row.text.lastIndexOf(p.quote)) return 'ambiguous_quote'
  const ref = proposalRef(p, row)
  if (!validRef(ref, index) || row.text.slice(ref.start, ref.end) !== p.quote) return 'quote'
  // Exact substrings can still reverse a number or omit its unit. Never
  // present “14” as evidence for “114 分钟”, or “1” for “1.8%”.
  const quantities =
    /[+−-]?\d+(?:[.,，]\d+)*(?:\s*(?:%|％|分钟|小时|秒钟?|天|个月|年|公里|千米|厘米|米|千克|公斤|克|万元|亿元|元|美元|倍|人次|人|次))?/gu
  for (const m of row.text.matchAll(quantities)) {
    const end = m.index + m[0].length
    if (m.index < ref.end && end > ref.start && (ref.start > m.index || ref.end < end)) return 'quantity'
  }
  if (
    'requires' in p &&
    (!Array.isArray(p.requires) ||
      p.requires.length > 12 ||
      p.requires.some((key) => unsafe(key) || !versions.has(key)))
  )
    return 'dependency'
}

// The caller provides the request's actual, allowed rows and endpoint ids,
// not every object in the meeting. Passing this filter grants no graph edit.
export function validateProposals(proposals, { rows, ids, baseVersion, expectedVersion }) {
  const accepted = [],
    rejected = []
  const fail = (reason) => ({ accepted, rejected: [{ reason }] })
  if (!Array.isArray(proposals) || proposals.length > 40) return fail('batch')
  if (expectedVersion !== undefined && expectedVersion !== baseVersion) return fail('base_version')
  if (!proposals.length) return { accepted, rejected }
  const index = evidenceIndex(rows)
  const allowed = new Set(ids)
  const versions = new Set(Array.from(index.values(), versionKey))
  const seen = new Set()
  for (const [i, p] of proposals.entries()) {
    const reason = problem(p, index, allowed, versions)
    if (reason) {
      rejected.push({ index: i, reason })
      continue
    }
    const { start, end } = proposalRef(p, index.get(p.ref))
    const key = JSON.stringify([
      p.op,
      p.from,
      p.to,
      p.target,
      p.ref,
      start,
      end,
      [...(p.requires || [])].sort(),
    ])
    if (!seen.has(key)) accepted.push(p)
    seen.add(key)
  }
  return { accepted, rejected }
}
