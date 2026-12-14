// Lightweight state and public display mapping for the live speech capture.
import { projectRelations } from './speechRelations.js'

export function emptySynthesis() {
  return { title: '演讲现场', branches: [], activeId: null, serial: 0, turns: 0 }
}
export function findPoint(state, id) {
  for (const b of state.branches) {
    const p = b.points.find((p) => p.id === id)
    if (p) return { b, p }
  }
}
// Compare what was actually said with what the model proposes. "A gap of
// three weeks" does not establish who came first. Never guess a direction.
export function unsupportedOrder(text, evidence) {
  const relative =
    /(?:早于|晚于|先于|迟于|提前|推迟|早|晚|迟|快|慢)了?(?:整整|将近|大约|约)?[零一二两三四五六七八九十百千半\d.]+(?:年|个月|月|天|日|星期|周|小时|分钟|秒)/
  const claim = text.match(relative)?.[0]
  if (!claim) return false
  const earlier = /^(?:早|先|提前|快)/u
  const phrases = evidence.match(new RegExp(relative, 'g')) || []
  if (phrases.length) return !phrases.some((s) => earlier.test(s) === earlier.test(claim))
  return earlier.test(claim) ? !/更早|之前|以前|领先/u.test(evidence) : !/更晚|之后|以后|落后/u.test(evidence)
}
// Compare a spoken count with a written count without detaching its unit.
// Keep unrecognised expressions literal rather than guessing a conversion.
function countValue(raw) {
  if (/^[+-]?\d/.test(raw)) return raw
  const digits = '零一二三四五六七八九'
  const s = raw.replaceAll('两', '二').replaceAll('〇', '零')
  if (!/[十百千]/u.test(s)) return Array.from(s, (c) => digits.indexOf(c)).join('')
  let total = 0,
    value = 0,
    last = 10000
  for (const c of s) {
    const place = { 十: 10, 百: 100, 千: 1000 }[c]
    if (!place) {
      if (value) return raw
      value = digits.indexOf(c)
    } else {
      if (place >= last || (!value && !(place === 10 && total === 0))) return raw
      total += (value || 1) * place
      last = place
      value = 0
    }
  }
  if (last > 10 && value && !s.includes('零')) return raw
  return String(total + value)
}
export function writtenCounts(s) {
  const counts = new Set()
  const pattern =
    /((?<!\d)[+-]?\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千]+)\s*(?:个)?(小时|分钟|秒钟?|星期|周|年|月|日|天|次|倍|名|人|位|公里|英里|千米|平方米|米|公斤|千克|吨|万元|元|辆|台|%|万|亿|点钟?)?/gu
  for (const [, raw, unit] of s.normalize('NFKC').matchAll(pattern)) {
    if (!unit && !/^[+-]?\d/.test(raw)) continue
    counts.add(countValue(raw) + (unit === '秒钟' ? '秒' : unit || ''))
  }
  return counts
}

function norm(t) {
  return t
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Script=Han}\da-z]/gu, '')
}
function keySet(t) {
  return new Set(norm(t).match(/[a-z]+|\d+|[\p{Script=Han}]/gu) || [])
}
export function similarPoint(a, b) {
  // Punctuation normalization must not turn 1.5 into 15, or a percentage
  // into a plain number before testing whether two points are duplicates.
  const amounts = (s) => [...writtenCounts(s)].join('|')
  if (amounts(a) !== amounts(b)) return false
  const x = norm(a),
    y = norm(b)
  if (!x || !y) return false
  if (x === y) return true
  const numbers = (s) => s.match(/\d+|[一二三四五六七八九十百千]+/g)?.join('|') || ''
  if (numbers(x) !== numbers(y)) return false
  const polar = (s) =>
    s
      .match(/不|未|无|没|否|禁止|增|减|先|后|早|晚|反对|支持|赞成|拒绝|(?:大|小|高|低|长|短)于/g)
      ?.join('|') || ''
  if (polar(x) !== polar(y)) return false
  const ax = keySet(x),
    ay = keySet(y),
    same = [...ax].filter((k) => ay.has(k)).length
  if (same < 5) return false
  const pairs = (s) => new Set(Array.from(s.slice(1), (_, i) => s.slice(i, i + 2)))
  const px = pairs(x),
    py = pairs(y)
  const coverage = [...px].filter((p) => py.has(p)).length / Math.max(px.size, py.size)
  return (2 * same) / (ax.size + ay.size) >= 0.8 && coverage >= 0.62
}

export function synthesisGraph(state) {
  return {
    title: state.title,
    theme: 'iris',
    emblem: true,
    presentation: true,
    activeId: state.activeId,
    ...projectRelations(state),
    branches: state.branches.map((b) => ({
      id: b.id,
      label: b.label,
      side: b.side,
      groups: [{ items: b.points.map(({ id, text, image }) => ({ id, text, image })) }],
    })),
  }
}
