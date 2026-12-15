import { refFor } from './evidence.js'

// An outline may paraphrase a claim. Match the two sides independently to a
// stated connective in the original speech. Lexical overlap alone is never an
// edge. The original row (including attribution) remains the revocable proof.
const compact = (s) => s.replace(/[\p{P}\s]/gu, '')
const excluded = /撤回|收回|口误|作废|说错|纠正|更正|【|[“”「」『』"‘’]|据说|听说|传闻|并非|不属实/u
const attribution = /有人说|有人认为|有些人认为|他们认为|他认为|她认为|他说|她说|转述/u
const denial =
  /(?:我|我们)(?:(?:却|并|都|也|坚决|完全|并非)*)(?:不相信|不同意|不赞同|不认同|反对|不这么认为)/u
const hypothetical = /如果|假设|假如|可能|也许|不一定|或许|预计|不排除|尚未|计划中|未必/u
const ordinal =
  /(?:^|[。！？；\s，,])第([一二三四五六七八九十1-9])(步|点|项|个方面)?(?:[，、,。:：\s]|就是|是|$)/u
const step = (k) => Number(k) || '〇一二三四五六七八九十'.indexOf(k)
const bridge =
  /(?:^|[。！；，:：,;])(?:但是|可是|然而|相反|反过来|与此同时|同时|而且|另外|除此之外|此外|并且|还要|另一方面|比如说|比如|例如|随后|然后|接着|再后来|原因是|这说明|这表明)/gu
const empty =
  /^(?:其实|的话|我们|这个|那个|就是|已经|部分|时候|还是|一个|之前|现在|的话|有个|所以|因为|一下|一些|当时|而且|比如|大家)$/u

function fit(assertion, excerpt, rest) {
  // Count distinct supported character pairs. Shared subjects and filler
  // words cannot choose a side. Require a multi-character unique anchor.
  const words = new Set()
  let unique = 0
  for (let i = 1; i < assertion.length; i++) {
    const term = assertion.slice(i - 1, i + 1)
    if (empty.test(term) || words.has(term) || !excerpt.includes(term)) continue
    words.add(term)
    if (!rest.includes(term)) unique++
  }
  return unique >= 2 && words.size >= Math.max(2, Math.min(6, (assertion.length - 1) * 0.3))
    ? unique + words.size / Math.max(1, assertion.length - 1)
    : 0
}

function best(points, text, opposite) {
  const a = compact(text),
    b = compact(opposite)
  const hits = []
  for (const p of points) {
    const claim = compact(p.label)
    const score = fit(claim, a, b)
    if (score && score > fit(claim, b, a)) hits.push({ point: p, score })
  }
  hits.sort((x, y) => y.score - x.score)
  return hits.length > 1 && hits[0].score - hits[1].score < 0.5 ? undefined : hits[0]?.point
}

// A change of subject, stage direction or remark to the audience may also
// start with a concessive. Require a shared dimension in the selected claims.
function comparable(a, b) {
  const units = (s) =>
    Array.from(
      s.matchAll(
        /(?:\d+(?:\.\d+)?|[零一二两三四五六七八九十百千万亿]+)\s*(个百分点|小时|分钟|毫秒|公斤|公里|千米|万元|秒|天|年|月|周|人|次|件|元|米|%|％)/gu,
      ),
      (m) => m[1].replace('％', '%'),
    )
  const other = units(b)
  if (units(a).some((u) => other.includes(u))) return true
  const strip = (s) =>
    s.replace(
      /我们|他们|这些|那个|这个|今年|去年|今天|昨天|已经|现在|还有|可以|大家|一个|需要|时候|关于|这次|通过|以前|非常|其实|有些|没有|还是|就是|项目|工作|问题|结果|现场|因为|所以|比较|不同|作为|可能|一下|出来|发现/gu,
      ' ',
    )
  a = strip(a)
  b = strip(b)
  for (let i = 1; i < a.length; i++) {
    const part = a.slice(i - 1, i + 1)
    if (/^[\p{L}]{2}$/u.test(part) && b.includes(part)) return true
  }
  return false
}

function meaning(word, a, b, left, right) {
  if (attribution.test(left + right)) {
    if (
      /^(?:但是|可是|然而)$/u.test(word) &&
      attribution.test(left) &&
      attribution.test(a) &&
      denial.test(right) &&
      denial.test(b) &&
      !attribution.test(right)
    )
      return ['rebut', true]
    return
  }
  if (hypothetical.test(left + right + a + b)) return
  if (/^(?:但是|可是|然而|相反|反过来)$/u.test(word)) return comparable(a, b) ? ['compare'] : undefined
  if (/^(?:比如说|比如|例如)$/u.test(word)) return ['example', true]
  if (/^(?:随后|接着|然后|再后来)$/u.test(word)) return ['progress']
  if (/^(?:原因是|这说明|这表明)$/u.test(word)) {
    // "因此" can introduce a conclusion and not an event's cause. Do not
    // infer causality from discourse markers or an unconfirmed model gloss.
    if (/不|没有|无法|未能|无需|并未|没能|为何|为什么/u.test(left + right)) return
    if (/^(?:这说明|这表明)$/u.test(word)) return ['support']
    if (word === '原因是') return ['cause', true]
    return
  }
  return ['parallel']
}

function pairClaims(row, points, register) {
  if (points.length < 2 || points.length > 10) return
  const text = row.text
  for (const cut of text.matchAll(bridge)) {
    const word = compact(cut[0])
    const i = cut.index + cut[0].length - word.length
    // A cue at a sentence boundary can license a relation across that
    // boundary only. Other sentences, including interjected questions,
    // cannot serve as its operands.
    const left = text
      .slice(0, i)
      .replace(/[。；！，,;\s]+$/u, '')
      .split(/[。；！？!?;\n]/u)
      .at(-1)
    const right = text.slice(i).split(/[。；！!;\n]/u)[0]
    if (!left || !right || /[?？]/u.test(left + right)) continue
    const a = best(points, left, right),
      b = best(points, right, left)
    if (!a || !b || a.id === b.id) continue
    const proposed = meaning(word, a.label, b.label, left, right)
    if (!proposed) continue
    const [kind, reverse] = proposed
    register(kind, reverse ? b.id : a.id, reverse ? a.id : b.id)
  }
}

// Keep ordinal context within this replay only. A masked interval, changed
// speaker, reset or missing numbered item breaks the chain. Numbered topics
// express parallelism, not chronology, unless both explicitly name steps.
export function claimReader(nodes) {
  const bySource = new Map()
  for (const p of nodes.values()) {
    if (
      !p.owner ||
      p.mathematical ||
      p.generated ||
      p.status !== 'confirmed' ||
      p.refs.length !== 1 ||
      p.role === 'question' ||
      !nodes.has(p.owner) ||
      nodes.get(p.owner).status !== 'confirmed' ||
      excluded.test(p.label)
    )
      continue
    const key = p.refs[0].sourceId
    if (!bySource.has(key)) bySource.set(key, [])
    bySource.get(key).push(p)
  }
  let prev, waiting, last
  return (row, known) => {
    if (!row || row.verifiedShort || row.provisional || row.text.length > 1800 || excluded.test(row.text)) {
      prev = waiting = last = undefined
      return []
    }
    if (
      last &&
      (last.speaker !== row.speaker ||
        (last.order != null && row.order != null && row.order !== last.order + 1))
    )
      prev = waiting = undefined
    last = row
    const points = bySource.get(row.sourceId) || []
    const result = []
    const register = (kind, from, to, requires = []) => {
      if (
        from === to ||
        [...known, ...result].some(
          (e) => (e.from === from && e.to === to) || (e.to === from && e.from === to),
        )
      )
        return
      result.push({ kind, from, to, ref: refFor(row), requires })
    }
    pairClaims(row, points, register)
    const match = ordinal.exec(row.text)
    const pending = waiting
    waiting = undefined
    if (!match && !pending) {
      if (prev) prev.gap++
      return result
    }
    const ref = refFor(row)
    const candidate = match ? { n: step(match[1]), unit: match[2], refs: [ref] } : pending
    const span = match ? row.text.slice(match.index + match[0].length) : row.text
    if (match && !compact(span)) {
      waiting = candidate
      return result
    }
    if (!match) candidate.refs.push(ref)
    const statement = span.split(/[。！？!?]/u)[0]
    const p =
      !attribution.test(row.text) &&
      !hypothetical.test(statement) &&
      !ordinal.test(span) &&
      !/[?？]/u.test(span.split(/[。！!]/u)[0])
        ? best(points, statement, '')
        : null
    if (!p) {
      prev = undefined
      return result
    }
    if (
      prev &&
      prev.n + 1 === candidate.n &&
      prev.gap <= 6 &&
      (!Number.isFinite(row.beginMs) || !Number.isFinite(prev.endMs) || row.beginMs - prev.endMs <= 90000)
    )
      // A later explicit step can resolve a bare preceding ordinal. An
      // explicit list unit ("point", "item") must not be reinterpreted.
      register(
        candidate.unit === '步' && (!prev.unit || prev.unit === '步') ? 'progress' : 'parallel',
        prev.id,
        p.id,
        [...prev.refs, ...candidate.refs.slice(0, -1)],
      )
    prev = { ...candidate, id: p.id, gap: 0, endMs: row.endMs }
    return result
  }
}
