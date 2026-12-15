import {
  calculateFormula,
  evaluateFormula,
  formulaQuantity,
  normalizeFormulaNumber,
  parseFormula,
} from './formulaSyntax.js'
import { confirmationFromSpeech, formulaRisk, reviewCandidate, termRef } from './formulaReview.js'
import { refFor, uniqueRefs, validRef } from './evidence.js'
import { proposalRef } from './proposals.js'

// Work only on the current, publishable revisions. A summarizer may identify
// a span. It is never a source of operators, parentheses, numbers or importance.
const operator =
  /[=＝×÷*/π²³^Σ∑]|(?:派|圆周率)\s*[rR]|等于|乘以?|除以|减去?|加上|次方|平方|立方|分之|上下?标|下标|求和|\b(?:equals?|times|divided by|minus|plus)\b/iu
const emphasis =
  /重点|关键(?:的)?(?:是|公式|指标)|核心|最重要|请记住|记住这|定义|定一个新|发现.{0,4}规律|总公式|归纳|一般公式|\b(?:key formula|important equation)\b/iu
const doubtful =
  /[?？]|不(?:是|一定|成立|代表|等于|确定|对)|并非|假如|假设|如果|据说|也许|大概|是否|有误|说错|待核|可能是|差不多|[吗吧]$|“|”|\b(?:maybe|not|wrong)\b/iu
const correction = /更正|修正|纠正|改为|改成|口误|改一下|说错|不对/u
const endsTurn = /[。！!？?；;\n]/u
const numbered = /^[一二三四五六七八九十\d]+维$/u
const symbol = /^[a-zA-Z]$/u
const compact = (s) =>
  s
    .replace(/\s/g, '')
    .replace(/[₀-₉ᵢⱼₖₙ]+/gu, (c) => '_' + c.normalize('NFKC'))
    .replace(/下标([一二三四五六七八九A-Za-z0-9])/gu, (_, x) => '_' + (normalizeFormulaNumber(x) ?? x))
    .normalize('NFKC')
const short = (text) => text.replace(/[。!?！？,，；;：:\s]+$/u, '').trim()
const adjacent = (a, b) =>
  a &&
  (!a.speaker || !b.speaker || a.speaker === b.speaker) &&
  (a.order == null || b.order == null || a.order + 1 === b.order) &&
  (!(a.endMs != null && b.beginMs != null) || b.beginMs - a.endMs <= 6000)
const mentions = (text, name) =>
  symbol.test(name)
    ? new RegExp('(?:^|[^A-Za-z])' + name + '(?![A-Za-z])', 'u').test(text)
    : name.includes('_')
      ? compact(text).includes(name)
      : text.includes(name)

// Preserve UTF-16 offsets. Join commas inside an operation, but don't let a
// separate question or a later example change the equation that precedes it.
function parts(row) {
  const list = []
  let start = 0
  const { text } = row
  function emit(end) {
    const slice = text.slice(start, end)
    const content = short(slice)
    if (content) {
      const from = start + slice.indexOf(content)
      list.push({
        row,
        text: content,
        ref: refFor(row, from, from + content.length),
        end: slice.trim().at(-1),
      })
    }
    start = end
  }
  for (const m of text.matchAll(/[，,。！？?!；;：:\n]/gu)) {
    const i = m.index
    // Short paired questions such as "四维呢？4 除以 R" contain an
    // explicit answer in the same final. A question alone stays a question.
    if (
      /^[一二三四五六七八九十A-Za-z0-9]+维呢$/u.test(text.slice(start, i).trim()) &&
      /^(?:就是|是)?\s*[一二三四五六七八九十A-Za-z0-9]+\s*(?:除以|÷)/u.test(text.slice(i + 1).trimStart())
    )
      continue
    if (/[，,]/u.test(m[0])) {
      const a = text.slice(start, i).trimEnd(),
        b = text.slice(i + 1, i + 16).trimStart()
      if (
        /(?:sum|Σ|∑)\s*\([^)]*$/u.test(a) ||
        /^(?:再|然后)?(?:求和|加总|相加)/u.test(b) ||
        /(?:等于|乘以|除以|减去|加上|就是|[=＝×÷+\-*/(（])$/u.test(a) ||
        /^(?:再|然后)?(?:等于|乘以|除以|加上|减去|[=＝×÷+\-*/）)])/u.test(b) ||
        (/\d$/u.test(a) && /^\d{3}\b/u.test(b))
      )
        continue
    }
    emit(i + 1)
  }
  emit(text.length)
  return list
}

function candidates(item, hints, prior) {
  const { row, text, ref, end } = item
  const joined =
    prior &&
    prior.row !== row &&
    adjacent(prior.row, row) &&
    (/(?:等于|乘以|除以|加上|减去|[=＝×÷+\-*/])$/u.test(prior.text) ||
      (/^(?:乘以|除以|加上|减去|[=＝×÷+*/])/u.test(text) && /(?:是|等于|[=＝])/u.test(prior.text)))
  const phrase = joined ? prior.text + text : text.replace(/维呢[?？,，]/u, '维呢')
  const refs = joined ? [prior.ref, ref] : [ref]
  if (!operator.test(phrase)) return null
  if (/^[你我他她它]们?(?:也|还|只)?(?:就是|是)/u.test(phrase) && !/[=＝×÷*/]|乘以|除以|等于/u.test(phrase))
    return null
  const raw = parseFormula(phrase)
  const suggested = hints.find((r) => r.start >= ref.start && r.end <= ref.end)
  const proposed = suggested && parseFormula(row.text.slice(suggested.start, suggested.end))
  const uncertain = (reason) => ({ reason, refs, phrase })
  if (!raw && !proposed) return /(?:等于|[=＝])$/u.test(phrase) ? uncertain('等号右侧尚未说清') : null
  if (
    doubtful.test(phrase) ||
    /[?？]/u.test(end) ||
    (prior?.row === row &&
      !endsTurn.test(prior.end) &&
      /^(?:假如|假设|如果|据说|听说|有人说|可能|我猜|并不是|举个反例)/u.test(prior.text))
  )
    return uncertain('原话有疑问或限制条件')
  // A quote may trim only introductory words, never the rest of a fraction.
  const complete =
    proposed?.status === 'ok' &&
    suggested.end === ref.end &&
    !operator.test(row.text.slice(ref.start, suggested.start))
  if (complete && raw?.status === 'ok' && raw.plain !== proposed.plain)
    return uncertain('模型定位与本地解析不一致')
  const parsed = raw || (complete ? proposed : null)
  if (!parsed) return null
  if (parsed.status !== 'ok') return uncertain(parsed.reason)
  if (/^(?:所以|算出来|得到|它|这|那|就是|结果|所以它|那么|最后)$/u.test(parsed.lhs))
    return uncertain('未说清计算对象')
  if (parsed.ast.op === '/' && parsed.ast.right.value === '0') return uncertain('分母不能为零')
  if (parsed.variables.includes(parsed.lhs)) return uncertain('等式两边重复使用同一未知量')
  if (/维$/u.test(parsed.lhs) && parsed.ast.op === '/' && /^(?:二|2)$/u.test(parsed.ast.right.value))
    return uncertain('分母可能是字母或数字')
  return { parsed, refs, phrase, confirmedByWriter: complete && proposed.plain === parsed.plain }
}

const withUnit = (q) => q.value + (q.unit || '')
function binding(name, clause, previous) {
  const s = compact(clause.text)
  const prefix = s.indexOf(name)
  if (!s || /[?？]/u.test(clause.end) || doubtful.test(s) || s.length > 96) return
  let tail
  if (
    prefix >= 0 &&
    /^(?:那么|其中|这里|刚才|这个|那个|目前|当前|你的|我们的|这次|现在|我们|取|设|假定|实际|更正|更正一下|再看|把|所以|因此|算出|算出来|得到)*$/u.test(
      s.slice(0, prefix),
    )
  ) {
    tail = s
      .slice(prefix + name.length)
      .replace(
        /^(?:呢|啊)?(?:就)?(?:分别)?(?:代表的是|表示的是|指的是|是指|等于|表示|代表|取值为|改为|修正为|改成|为|是|=)/u,
        '',
      )
    if (tail === s.slice(prefix + name.length)) return
  } else if (
    previous &&
    mentions(previous.text, name) &&
    /(?:代表什么|指什么|什么意思|是什么)$/u.test(previous.text) &&
    (previous.row === clause.row || adjacent(previous.row, clause.row))
  ) {
    tail = s.replace(/^(?:那|那么)?(?:它|这个)?(?:就)?(?:代表|表示|是)/u, '')
    if (tail === s) return
  }
  if (!tail) return
  const quantity = formulaQuantity(tail)
  if (quantity)
    return { value: withUnit(quantity), text: withUnit(quantity), ref: clause.ref, valueRef: clause.ref }
  const series = tail.split(/和|、|以及|与/u)
  if (series.length > 1 && series.length <= 128) {
    const values = series.map(formulaQuantity)
    if (values.every(Boolean))
      return {
        value: values.map(withUnit),
        text: values.map(withUnit).join('、'),
        ref: clause.ref,
        valueRef: clause.ref,
      }
  }
  if (
    !/^[\p{Script=Han}A-Za-z]{2,22}$/u.test(tail) ||
    operator.test(tail) ||
    /^(?:一个|怎么|什么|很大|很小|多少)|[呢啊吗了]$/u.test(tail)
  )
    return
  const definition = tail.replace(/^(?:很简单的|就是)/u, '')
  return { text: definition, definition, ref: clause.ref, definitionRef: clause.ref }
}

function continuation(held, item, index) {
  if (
    !held ||
    held.row.speaker !== item.row.speaker ||
    (held.row !== item.row && !adjacent(held.row, item.row)) ||
    doubtful.test(item.text) ||
    /[？?]/u.test(item.end)
  )
    return
  const { hit, entry } = held
  const answer = confirmationFromSpeech(entry, item.text)
  if (answer) {
    const reviewed = reviewCandidate({ ...hit, id: entry.id }, index, [answer])
    if (reviewed.parsed)
      return {
        parsed: reviewed.parsed,
        refs: [...hit.refs, item.ref],
        id: entry.id,
        verified: true,
        phrase: hit.phrase,
      }
  }
  const m = item.text.match(/^(?:确认|补充|是)?(?:分母(?:应为|就是|是|为)|除以|÷)(.+)$/u)
  if (!m || !/(?:[÷/]|除以|求和|乘积之和)(?:没听清|不知道|待定)?$/u.test(hit.phrase)) return
  const phrase = hit.phrase.replace(/[,，]?(?:[÷/]|除以)(?:没听清|不知道|待定)?$/u, '') + '除以' + m[1]
  const parsed = parseFormula(phrase)
  if (parsed?.status === 'ok' && parsed.lhs === entry.label && parsed.ast.op === '/')
    return { parsed, refs: [...hit.refs, item.ref], id: entry.id, verified: true, phrase }
}

// Build each formula from today's surviving evidence. Stable source-based ids
// follow a formula when the audience first sees it inline and later as a core.
export function deriveFormulas(index, proposals = [], safe = () => true, reviews = []) {
  const hints = new Map()
  for (const p of proposals) {
    if (p?.op !== 'formula') continue
    const row = index.get(p.ref)
    if (!row || row.revision !== p.rev || typeof p.quote !== 'string') continue
    const r = proposalRef(p, row)
    if (validRef(r, index) && row.text.slice(r.start, r.end) === p.quote)
      hints.set(p.ref, [...(hints.get(p.ref) || []), r])
  }
  const current = new Map(),
    pending = [],
    numericExamples = new Set(),
    suppressed = new Set()
  const rows = [...index.values()]
  const history = []
  let prior, last, focus, held
  for (const row of rows) {
    if (!safe(row.text) || row.decision?.action === 'hold') {
      prior = last = held = null
      continue
    }
    if (prior && !adjacent(prior.row, row)) {
      prior = last = held = null
      history.length = 0
    }
    let serial = 0
    if (
      !current.size &&
      !operator.test(row.text) &&
      !emphasis.test(row.text) &&
      !prior &&
      !/(?:是|为|取值|代表)(?:[零一二两三四五六七八九十百\d]|百分之)/u.test(row.text)
    )
      continue
    for (const item of parts(row)) {
      const { text, ref } = item
      const context = prior && (prior.row === row || adjacent(prior.row, row)) ? prior.text : ''
      const emphasisHere = emphasis.test(text) || emphasis.test(context)
      const fix = correction.test(text) || correction.test(context)
      const named = text.match(/^(?:撤回|收回|取消)(?:刚才的?)?(.+?)(?:的)?(?:公式|算式)$/u)?.[1]
      const target = named ? current.get(named) : null
      if (target && target.speaker === row.speaker && !/[?？]/u.test(item.end)) {
        suppressed.add(row.sourceId)
        current.delete(named)
        for (const r of target.refs) suppressed.add(r.sourceId)
        for (const b of target.bindings.values()) suppressed.add(b.ref.sourceId)
        if (last === target) last = null
        prior = item
        continue
      }
      if (
        (last || held) &&
        !/[?？]/u.test(item.end) &&
        /^(?:刚才的?|上一个|这[个条]|前面那个)?(?:公式|算式)(?:有误|错了|作废|说错了|不对)|^(?:撤回|收回|取消)(?:刚才的?|上一个|这[个条]|前面那个)?(?:公式|算式)$/u.test(
          text,
        ) &&
        (held ? held.row.speaker : last.speaker) === row.speaker
      ) {
        suppressed.add(row.sourceId)
        if (held) {
          pending.splice(pending.indexOf(held.entry), 1)
          held = null
          prior = item
          continue
        }
        current.delete(last.parsed.lhs)
        for (const r of last.refs) suppressed.add(r.sourceId)
        for (const b of last.bindings.values()) suppressed.add(b.ref.sourceId)
        last = null
        prior = item
        continue
      }
      // Keep a spoken numeric example separate from the symbolic rule. Only
      // attach a shorthand to an immediately preceding equation of the same
      // shape. A new speaker or a new row cannot inherit a pronoun.
      const shorthand =
        last?.refs[0].sourceId === row.sourceId &&
        text.match(/^(?:所以|那么|也)?(?:它|这个)?(?:就是|是|等于)(.+)$/u)
      const example = shorthand && parseFormula(last.parsed.lhs + '=' + shorthand[1])
      if (
        example?.status === 'ok' &&
        example.ast.op === last.parsed.ast.op &&
        example.ast.left?.type === 'number' &&
        !doubtful.test(text) &&
        !/[?？]/u.test(item.end) &&
        (example.ast.right.type === 'number' ||
          (symbol.test(example.ast.right.name || '') &&
            context.includes(example.ast.right.name) &&
            /代表|代替|表示/u.test(context)))
      ) {
        const value = calculateFormula(example)
        if (value !== null || example.variables.length) {
          const rhs = example.plain.split(' = ')[1]
          const label = value === null ? '符号表示' : '代入示例'
          ;(last.examples ||= new Map()).set(label, {
            text: rhs + (value === null ? '' : ' = ' + value),
            ref,
          })
          focus = { id: last.id, ref }
          history.push(item)
          prior = item
          continue
        }
      }
      let hit =
        (held?.entry.refs.at(-1) === prior?.ref && continuation(held, item, index)) ||
        candidates(item, hints.get(row.sourceId) || [], prior)
      if (hit) {
        const id = hit.id || current.get(hit.parsed?.lhs)?.id || 'eq:' + hit.refs[0].sourceId + ':' + serial++
        const reviewed = hit.verified
          ? { parsed: hit.parsed, verification: 'speaker' }
          : reviewCandidate({ ...hit, id, core: emphasisHere }, index, reviews)
        if (
          held &&
          (hit.verified ||
            ((fix || held.entry.label === reviewed.parsed?.lhs) &&
              held.entry.label === hit.parsed?.lhs &&
              held.row.speaker === row.speaker))
        ) {
          pending.splice(pending.indexOf(held.entry), 1)
          hit.id = held.entry.id
        }
        if (reviewed.pending) {
          const entry = reviewed.pending
          if (fix && entry.label && current.get(entry.label)?.speaker === row.speaker)
            current.delete(entry.label)
          pending.push(entry)
          held = { entry, hit, row }
          for (const r of hit.refs) suppressed.add(r.sourceId)
          prior = item
          continue
        }
        held = null
        hit = { ...hit, id: hit.id || id, parsed: reviewed.parsed, verification: reviewed.verification }
        const { parsed, refs } = hit
        const old = current.get(parsed.lhs)
        const same = old?.parsed.plain === parsed.plain
        if (old && !same && (!fix || old.speaker !== row.speaker)) {
          pending.push(
            reviewCandidate({ ...hit, id, reason: '同名公式的运算不同，需核对原话' }, index).pending,
          )
          suppressed.add(row.sourceId)
          prior = item
          continue
        }
        if (old && !same) for (const r of old.refs) suppressed.add(r.sourceId)
        const value = same
          ? old
          : {
              id: old?.id || hit.id,
              parsed,
              verification: hit.verification,
              phrase: hit.phrase,
              refs,
              speaker: row.speaker,
              bindings: new Map(),
              visits: new Set(),
              emphasis: old?.emphasis || false,
            }
        value.confirmedByWriter ||= !!hit.confirmedByWriter
        const intro = history.at(-2)
        if (context === parsed.lhs && intro && emphasis.test(intro.text) && !doubtful.test(intro.text)) {
          value.emphasis = true
          value.refs = uniqueRefs([...value.refs, intro.ref, prior.ref])
        }
        value.emphasis ||= emphasisHere
        value.visits.add(row.sourceId)
        value.refs = uniqueRefs([...value.refs, ...refs])
        value.returns = !!same && value.visits.size >= 2
        if (!same) {
          // An earlier definition can only be used in the same local,
          // uninterrupted context and if it names this exact variable.
          for (const name of parsed.variables) {
            for (const h of history.slice(-10).reverse()) {
              if (h.row.speaker !== row.speaker) break
              const b = binding(name, h)
              if (b) {
                value.bindings.set(name, b)
                break
              }
            }
          }
        }
        current.set(parsed.lhs, value)
        suppressed.add(row.sourceId)
        last = value
        focus = { id: value.id, ref }
      } else if (current.size) {
        const terms = []
        for (const f of current.values()) {
          if (row.speaker !== f.speaker) continue
          const stated = binding(f.parsed.lhs, item)
          if (typeof stated?.value === 'string') f.stated = stated
          if (mentions(text, f.parsed.lhs) && !doubtful.test(text) && !/[？?]/u.test(item.end)) {
            f.visits.add(row.sourceId)
            f.emphasis ||= emphasisHere
            if (f.visits.size >= 3 || /再看|回到|再说|继续|反复|再次|再算/u.test(text)) {
              f.returns = true
              f.refs = uniqueRefs([...f.refs, ref])
              focus = { id: f.id, ref }
              last = f
            }
          }
          for (const name of f.parsed.variables) {
            if (!mentions(text, name) && !(prior && mentions(prior.text, name))) continue
            const b = binding(name, item, prior)
            if (b) terms.push({ f, name, b })
          }
        }
        for (const { f, name, b } of terms) {
          if (terms.some((t) => t.f !== f && t.name === name) && f !== last) continue
          // A literal input already has a variable node. Do not repeat it
          // in a generic excerpt, including after correction or retraction.
          if (b.value != null && compact(row.text).replace(/[。！!，,；;]+$/u, '') === compact(text)) {
            numericExamples.add(row.sourceId)
            suppressed.add(row.sourceId)
          }
          const old = f.bindings.get(name)
          if (
            old?.value != null &&
            b.value != null &&
            JSON.stringify(b.value) !== JSON.stringify(old.value) &&
            !fix
          ) {
            if (b.value != null) {
              f.bindings.delete(name)
              pending.push(
                reviewCandidate(
                  { ...f, refs: [old.ref, b.ref], reason: '同一变量有两个数值，暂停计算' },
                  index,
                ).pending,
              )
            }
            continue
          }
          if (old && fix) suppressed.add(old.ref.sourceId)
          f.bindings.set(name, { ...old, ...b })
          f.active = name
          focus = { id: f.id, ref }
          last = f
        }
      }
      history.push(item)
      prior = item
    }
  }
  for (const f of current.values()) {
    f.central = f.emphasis || f.returns || f.bindings.size >= 2
    f.reason = f.emphasis
      ? '讲者明确强调或定义'
      : f.returns
        ? '多次讲到同一公式'
        : f.central
          ? '已解释多个变量'
          : '随当前话题展示'
    if (f.verification === 'literal' && formulaRisk(f.parsed, f.central)) {
      const review = reviewCandidate({ ...f, core: f.central }, index, reviews)
      if (review.pending) {
        pending.push(review.pending)
        current.delete(f.parsed.lhs)
      } else f.verification = review.verification
    }
  }
  const list = resolveValues(groupSeries(current, index), index, pending, suppressed)
  return {
    list,
    pending,
    numericExamples,
    suppressed,
    active: focus && focus.ref.sourceId === rows.at(-1)?.sourceId ? focus.id : null,
  }
}

// Recompute from surviving evidence, including indirect inputs. A formula may
// still be meaningful with one unbound input. A contradiction is different:
// the speaker must resolve it before any dependent value can be published.
function resolveValues(list, index, pending, suppressed) {
  const resolving = new Set()
  function solve(f) {
    if (f.answer) return f.answer
    if (resolving.has(f)) return
    resolving.add(f)
    const values = Object.fromEntries(
      [...f.bindings].filter(([, b]) => b.value != null).map(([k, b]) => [k, b.value]),
    )
    const origin = [
      ...f.refs,
      ...[...f.bindings.values()].flatMap((b) => [b.ref, b.definitionRef, b.valueRef].filter(Boolean)),
    ]
    for (const name of f.parsed.variables) {
      if (Object.hasOwn(values, name)) continue
      const parent = list.find((item) => item !== f && item.speaker === f.speaker && item.parsed.lhs === name)
      if (!parent) continue
      const answer = solve(parent)
      if (answer?.result == null || parent.invalid) continue
      values[name] = answer.result + answer.unit
      origin.push(...parent.allRefs)
    }
    const answer = evaluateFormula(f.parsed, values)
    const claimed = f.stated
    if (claimed && answer.result != null) {
      origin.push(claimed.ref)
      const delta = evaluateFormula(parseFormula('差值=a-b'), {
        a: answer.result + answer.unit,
        b: claimed.value,
      })
      if (delta.result !== '0') answer.reason = delta.reason || '代入结果与讲者报出的数值不一致'
    }
    f.allRefs = uniqueRefs(origin)
    f.answer = answer
    f.values = Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, Array.isArray(v) ? '[' + v.join('，') + ']' : v]),
    )
    if (answer.reason) {
      const { pending: entry } = reviewCandidate({ ...f, refs: f.allRefs, reason: answer.reason }, index)
      const issue = claimed?.ref || f.bindings.get(answer.variable)?.ref
      if (issue) entry.conflict = termRef([issue], index, claimed?.value || answer.variable)
      pending.push(entry)
      for (const r of f.allRefs) suppressed.add(r.sourceId)
      f.invalid = true
    }
    resolving.delete(f)
    return answer
  }
  for (const f of list) solve(f)
  return list.filter((f) => !f.invalid)
}

// A run of explicit cases followed by the general expression is one
// argument. A matching denominator alone is insufficient. Require the spoken
// dimension, numerator and denominator to match for every included case.
function groupSeries(current, index) {
  const combined = new Set()
  for (const f of current.values()) {
    const { lhs, ast } = f.parsed
    const match = lhs.match(/^([A-Za-z])维$/u)
    if (!match || ast.op !== '/' || ast.left.name !== match[1] || !ast.right.name) continue
    const source = f.refs[0].sourceId
    const cases = [...current.values()].filter(
      (c) =>
        c.refs[0].sourceId === source &&
        numbered.test(c.parsed.lhs) &&
        c.parsed.ast.op === '/' &&
        c.parsed.ast.right.name === ast.right.name &&
        normalizeFormulaNumber(c.parsed.lhs.slice(0, -1)) === c.parsed.ast.left.value,
    )
    if (cases.length < 2) continue
    f.central = true
    f.reason = '多个算例归纳为通式'
    f.examples = new Map()
    for (let i = 0; i < cases.length; i += 2) {
      const pair = cases.slice(i, i + 2)
      for (const c of pair) combined.add(c)
      f.examples.set(pair.map((c) => c.parsed.lhs).join('  ·  '), {
        text: pair.map((c) => c.parsed.plain.split(' = ')[1]).join('　·　'),
        ref: pair[0].refs[0],
      })
    }
    // Recover a named metric only from an explicit recent "continue
    // calculating X" cue, never from the topic of the talk or a slide.
    const at = index.get(source)
    const target = [...current.values()].filter(
      (c) =>
        c !== f &&
        c.central &&
        c.parsed.ast.op === '/' &&
        c.refs.some((ref) => {
          const row = index.get(ref.sourceId)
          return (
            row &&
            row.speaker === at.speaker &&
            adjacent(row, at) &&
            /继续.{0,4}算|再.{0,3}计算/u.test(row.text.slice(Math.max(0, ref.start - 6), ref.end)) &&
            row.text.slice(ref.start, ref.end).includes(c.parsed.lhs)
          )
        }),
    )
    if (target.length === 1) {
      f.generalizes = target[0]
      const named = parseFormula(target[0].parsed.lhs + '=' + ast.left.name + '/' + ast.right.name)
      if (named?.status === 'ok') f.display = named
    }
  }
  return [...current.values()].filter((c) => !combined.has(c))
}

const mathematical = (s) =>
  /[=＝×÷*/π²³^Σ∑_]|等于|乘以|除以|加上|减去|次方|平方|立方|分之|派\s*[rR]|求和|分母|分子|下标|上标/u.test(s)
const variableRole = (tree, name) =>
  tree.op === '/' && tree.right.name === name
    ? '分母'
    : tree.op === '/' && tree.left.name === name
      ? '分子'
      : tree.op === '*'
        ? '因子'
        : '变量'

// A dependency points at the actual formula point, not its section heading.
// This pass deliberately doesn't create speculative dependencies from a
// common noun in an unrelated paraphrase.
export function formulaTopics(input, index) {
  const { list, pending, suppressed, numericExamples, active } = deriveFormulas(
    index,
    input.proposals,
    input.safe,
    input.formulaReviews,
  )
  if (!list.length && !pending.length && !suppressed.size) return { topics: input.topics }
  const { topics: originals } = input
  const uses = (t, ids) => t.refs?.some((r) => ids.has(r.sourceId || r))
  const hidden = new Set(pending.flatMap((p) => p.refs.map((r) => r.sourceId)))
  const mathOrRetraction = (s) =>
    mathematical(s) ||
    /(?:收回|撤回|取消).{0,16}(?:公式|算式)|(?:公式|算式)(?:有误|错了|作废|说错了|不对)/u.test(s)
  const topics = originals
    .filter((t) => !(uses(t, suppressed) && mathOrRetraction(t.label)))
    .map((t) => {
      if (!uses(t, suppressed) && !t.points?.some((p) => uses(p, suppressed)))
        return { ...t, points: [...(t.points || [])] }
      const points = (t.points || []).filter(
        (p) =>
          !(/^片段\s*\d+$/u.test(t.label) && p.refs?.length === 1 && uses(p, numericExamples)) &&
          !uses(p, hidden) &&
          (!uses(p, suppressed) ||
            (!mathOrRetraction(p.text) &&
              !/(?:还没|尚未|没有|暂未)(?:有)?(?:说|讲|提到|提供|解释|说明)/u.test(p.text))),
      )
      return { ...t, points }
    })
  const details = new Map(),
    relations = [],
    cores = new Set(),
    decisions = []
  const connect = (kind, from, to, ref, requires = []) => {
    if (from !== to) relations.push({ kind, from, to, ref, requires })
  }
  const shown = new Set(list.map((f) => f.id))
  for (const { id, refs, label } of pending) {
    if (!id || !label || shown.has(id) || !refs.every((r) => validRef(r, index))) continue
    shown.add(id)
    const point = { id, text: label, refs }
    const owners = topics.filter((t) => !t.formula && t.label === label)
    if (owners.length === 1) owners[0].points.unshift(point)
    else topics.push({ id: 'topic:' + id, label, refs, formula: true, points: [point] })
    details.set(id, { role: 'claim' })
  }
  for (const f of list) {
    const { id, parsed, bindings, central, refs } = f
    const { lhs, plain, latex, variables, ast } = f.display || parsed
    const sources = new Set(refs.map((r) => r.sourceId))
    const relevant = topics.filter((t) => !t.formula && uses(t, sources))
    const owners = relevant.filter((t) => t.label === lhs)
    const reviewed = f.verification !== 'literal'
    const container = reviewed
      ? topics.find((t) => !t.formula && t.label === lhs)
      : !central && (owners.length === 1 ? owners[0] : relevant.length === 1 ? relevant[0] : null)
    const owner = container || {
      id: 'topic:' + id,
      label: f.generalizes ? parsed.lhs + '通式' : lhs,
      refs,
      points: [],
      formula: true,
    }
    if (central && !container && !f.generalizes) for (const t of owners) t.label = lhs + '的含义'
    if (f.generalizes) connect('progress', f.generalizes.id, id, refs[0], f.generalizes.refs)
    if (!container) topics.push(owner)
    if (central) cores.add(owner.id)
    const values = f.values
    const { result, unit } = f.answer
    const definitions = Object.fromEntries(
      [...bindings].filter(([, b]) => b.definition).map(([name, b]) => [name, b.definition]),
    )
    const allRefs = uniqueRefs([...f.allRefs, ...(f.generalizes?.refs || [])])
    owner.points.unshift({ id, text: plain, refs: allRefs })
    const formula = {
      lhs,
      latex,
      variables,
      values,
      central,
      result,
      unit,
      definitions,
      verification: f.verification,
      active: f.active || null,
    }
    details.set(id, { role: 'formula', formula })
    decisions.push({ id, refs: allRefs, reason: f.reason, central, confirmedByWriter: !!f.confirmedByWriter })
    for (const [i, [label, example]] of [...(f.examples || [])].entries()) {
      const pid = 'sample:' + id + ':' + i
      owner.points.push({ id: pid, text: example.text, refs: [example.ref] })
      details.set(pid, { role: 'variable', variable: { label, bound: false } })
      connect('example', pid, id, example.ref, refs)
    }
    for (const [pos, name] of variables.entries()) {
      const binding = bindings.get(name)
      const other = list.filter((t) => t !== f && t.parsed.lhs === name)
      const external = topics.filter(
        (t) =>
          !t.formula &&
          t.id !== owner.id &&
          t.label === name &&
          t.refs?.some((r) => index.get(r.sourceId || r)?.text.includes(name)),
      )
      const hasTarget = other.length === 1 || external.length === 1
      if (hasTarget) {
        const target = other.length === 1 ? other[0].id : external[0].id
        connect('input', target, id, refs[0], refs.slice(1))
      }
      if ((!binding && !central) || (!binding && hasTarget)) continue
      const pid = 'var:' + id + ':' + pos
      const text = binding?.text || name
      const ref = binding?.ref || refs[0]
      owner.points.push({ id: pid, text, refs: [ref] })
      details.set(pid, {
        role: 'variable',
        variable: { name, label: variableRole(ast, name), bound: !!binding },
      })
      connect('input', pid, id, ref, refs)
    }
    // Only link a prior explanation when the speaker actually uses the
    // result's name, and the summary still refers to it.
    if (f.generalizes) continue
    for (const t of topics) {
      if (t === owner || t.formula || !t.points.length) continue
      if (!mentions(t.label, lhs) && !t.points.some((p) => mentions(p.text, lhs))) continue
      const evidence = t.refs
        ?.map((r) => index.get(r.sourceId || r))
        .find((r) => r && mentions(r.text, lhs) && !doubtful.test(r.text) && t.label.includes(lhs))
      if (evidence) connect('defines', id, t.id, refFor(evidence), refs)
    }
  }
  return {
    topics: topics.filter((t) => t.points.length || !uses(t, suppressed)),
    details,
    relations,
    cores,
    decisions,
    pending,
    active,
  }
}

export function attachFormulas(plan, anchors, claims, index) {
  if (!plan.details) return
  const { nodes, resolve } = anchors
  const valid = (r) => validRef(r, index) && !claims.withdrawn.has(r.sourceId)
  for (const [id, info] of plan.details) {
    const node = nodes.get(id)
    if (!node || node.status !== 'confirmed' || node.role === 'example' || !node.refs.every(valid)) continue
    Object.assign(node, info)
  }
  for (const r of plan.relations) {
    const from = resolve(r.from),
      to = resolve(r.to)
    if (!nodes.has(from) || !nodes.has(to) || !valid(r.ref) || !r.requires.every(valid)) continue
    if (!nodes.get(to).formula && !nodes.get(from).formula) continue
    claims.facts.push({ ...r, from, to })
  }
  if (nodes.get(plan.active)?.formula) claims.activeId = plan.active
}
