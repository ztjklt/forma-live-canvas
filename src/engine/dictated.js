import { publicTerms, headingTerms } from './publicTerms.js'

// Evidence check for incremental, dictated summaries. Passing this test
// establishes a lexical anchor, not that a paraphrase is logically entailed.
// Exclude copied context before testing the new material. Otherwise an old
// summary can silently return as if the speaker had just said it.
const weak =
  /^(?:这个|那个|我们|你们|他们|大家|已经|就是|其实|或者|还是|时候|因为|所以|然后|这样|一些|一个|有人|问题|可以|怎么|没有|主要|真的|知道|可能|需要|内容|一下|非常|以及|什么|而且|如果|一定|不是|比较|只是|这样|这些|现在|今天|自己|事情|关于|也是|还有|那么|有些|这里|那种|只有|不能|后来|刚才|最后|很多|应该|通过|觉得|能够|时候|影响|不管|好像|之前|这个时候)$/u
const clean = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ \t]+/g, ' ')
    .trim()
const words = (s) => clean(s).match(/[\p{Script=Han}]+|[a-z][a-z0-9]+|\d+(?:\.\d+)?/gu) || []
export function anchored(point, source) {
  source = clean(source)
  if (source.includes(clean(point))) return true
  const matching = new Set()
  for (const word of words(point)) {
    if (/^[a-z]/u.test(word) && words(source).includes(word)) return true
    if (!/^\p{Script=Han}/u.test(word)) continue
    for (let i = 0; i + 1 < word.length; i++) {
      const pair = word.slice(i, i + 2)
      if (!weak.test(pair) && source.includes(pair)) matching.add(pair)
    }
  }
  return matching.size >= (point.length > 11 ? 2 : 1)
}
const causal = /导致|致使|造成|源于|缘于|因为|由于|因此|使得|引发|因[^为而，。]{1,19}而/u
// Fold oral filler and punctuation only. Retain polarity, time, person,
// approximation, obligation, question marks and numbers in the fingerprint.
function fingerprint(text) {
  return clean(text)
    .replace(/^(?:而且|然后|那么|就是说|其实)[，,]?/u, '')
    .replace(/(?<!\d)[，,。！!、\s]|[，,。！!、\s](?!\d)/gu, '')
}
// The model sees the full topic index, even when the rolling writer
// context contains only three topics. A reused label must earn its link.
function repeatedSubject(points, source) {
  if (points.length < 2) return
  // Only a complete word sequence present in *each* accepted claim may
  // replace a rejected old title. Do not invent a category or a cause.
  const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
  if (!segmenter) return
  const terms = new Set()
  const tokens = Array.from(segmenter.segment(points[0]), (p) => p.segment)
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i + 1; j <= Math.min(tokens.length, i + 3); j++) {
      const term = tokens.slice(i, j).join('')
      if (
        term.length < 3 ||
        term.length > 8 ||
        weak.test(term) ||
        !headingTerms(term).includes(term) ||
        /[吗呢吧的了不未无没]|同时|目前|发现|认为|建议|因为|所以|决定|必须|包括|用于|计划/u.test(term)
      )
        continue
      if (source.includes(term) && points.every((p) => p.includes(term))) terms.add(term)
    }
  }
  return [...terms].sort((a, b) => b.length - a.length)[0]
}
function spokenHeading(label, points, text, known) {
  const old = known.some((b) => b.label === label)
  const seen = anchored(label, text)
  const pairs = new Set()
  for (let i = 1; i < label.length; i++) {
    const pair = label.slice(i - 1, i + 1)
    if (!weak.test(pair) && text.includes(pair)) pairs.add(pair)
  }
  if (seen && (label.length < 5 || text.includes(label) || pairs.size >= 2)) return label
  // Prefer a specific, literal title over a loosely related prior place
  // name. A generic shared word like "标准" cannot establish its domain.
  const literal = points
    .flatMap(publicTerms)
    .find(
      (term) =>
        text.includes(term) &&
        /(?:标准|规定|流程|规划|评估|评价|预算|政策|方案|制度|报告|项目|规范|条款|决策|协议|机制|措施|接口|方法|定义|模型|系统|算法)$/u.test(
          term,
        ),
    )
  return literal || (!old || seen ? label : repeatedSubject(points, text))
}
export function dictatedDelta(outline, previous, text, audit, known = previous) {
  const source = clean(text)
  if (!source) return []
  const result = []
  const refs = audit?.accepted
  const aligned = Array.isArray(refs) && outline.reduce((n, b) => n + b.points.length, 0) === refs.length
  let offset = 0
  for (const b of outline) {
    const start = offset
    offset += b.points.length
    const label = audit ? spokenHeading(b.label, b.points, text, known) : b.label
    if (!label) continue
    const before = known.find((p) => p.label === label)
    const seen = new Set((before?.points || []).map(fingerprint))
    const fresh = b.points.filter((point) => {
      const key = fingerprint(point)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (!fresh.length || b.label.startsWith('原文片段')) continue
    // An existing heading carries context on its own. Don't attach a
    // presenter introduction, aside or sign-off to an unrelated topic.
    if (before && !anchored(label, source) && !before.points.some((p) => anchored(p, source))) continue
    let points = fresh.filter((p) => anchored(p, source))
    if (audit) points = points.filter((p) => !causal.test(p) || causal.test(text))
    if (!points.length) continue
    // Never turn a short, stand-alone question into a claim or a command.
    if (/^[^。！？!?;\n；]{2,19}[?？]$/u.test(text.trim())) points = [text.trim()]
    // Grouping points by label also groups their offsets. Discarding a
    // branch must not shift the source of a point from another speaker.
    const pointSources = aligned
      ? points.map((point) =>
          b.points.includes(point) ? refs[start + b.points.indexOf(point)]?.ref : undefined,
        )
      : null
    result.push({
      label,
      points,
      ...(pointSources?.every(Number.isSafeInteger) ? { pointSources } : {}),
    })
  }
  return result
}
