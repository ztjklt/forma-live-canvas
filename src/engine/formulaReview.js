import { formulaName, parseFormula } from './formulaSyntax.js'

// The review key is private and changes with every source revision. The
// corresponding public point id intentionally does not change on confirmation.
function reviewKey(id, refs, index) {
  let hash = 2166136261
  const stamp = refs.map((r) => {
    const value = index.get(r.sourceId)?.text.slice(r.start, r.end) || ''
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619)
    return [r.sourceId, r.revision, r.start, r.end].join('.')
  })
  return id + ':' + stamp.join(':') + ':' + (hash >>> 0).toString(36)
}

export function formulaRisk(parsed, core = false) {
  if (parsed?.status !== 'ok') return ''
  let ops = 0,
    divisions = 0,
    series = false,
    powers = false
  function scan(node) {
    if (node.type === 'sum') {
      series = true
      scan(node.body)
    }
    if (node.type === 'binary') {
      ops++
      if (node.op === '/') divisions++
      if (node.op === '^' && !['2', '3'].includes(node.right.value)) powers = true
      scan(node.left)
      scan(node.right)
    }
  }
  scan(parsed.ast)
  if (series) return '需确认求和项、范围和分母'
  if (divisions > 1) return '需确认多层分式的范围'
  if (powers || [parsed.lhs, ...parsed.variables].some((x) => x.includes('_'))) return '需确认上下标'
  if (core && ops >= 4) return '核心公式需独立复核'
  return ''
}

// Exact structural equivalence only. Sorting operands of the same commutative
// operation is safe. Never cancel a denominator, erase a range, or prove an
// identity by finite sampling.
function canonical(n) {
  if (n.type === 'variable' || n.type === 'constant') return [n.type, n.name]
  if (n.type === 'number') return ['number', n.value, n.unit || '']
  if (n.type === 'sum') return ['sum', n.index, n.lower, n.upper, canonical(n.body)]
  const children = [canonical(n.left), canonical(n.right)]
  if (n.op === '*' || n.op === '+')
    children.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  return [n.op, ...children]
}
export function sameFormula(a, b) {
  return (
    a?.status === 'ok' &&
    b?.status === 'ok' &&
    a.lhs === b.lhs &&
    JSON.stringify(canonical(a.ast)) === JSON.stringify(canonical(b.ast))
  )
}

const operatorText = { '+': '加', '-': '减', '*': '乘', '/': '除以', '^': '次方' }
function differingTerm(a, b) {
  if (!a || !b) return ''
  if (a.type === 'sum') {
    if (a.index !== b.index) return a.index
    if (a.lower !== b.lower) return a.lower
    if (a.upper !== b.upper) return a.upper
    return differingTerm(a.body, b.body)
  }
  if (a.type === 'binary') {
    if (a.op !== b.op) return operatorText[a.op]
    return differingTerm(a.left, b.left) || differingTerm(a.right, b.right)
  }
  if (a.type !== b.type || a.name !== b.name || a.value !== b.value || a.unit !== b.unit)
    return a.name || a.value
  return ''
}

const vague =
  /^(?:指标|变量|概念|公式|结果|答案|所以|得到|算出来|最后|它|这|那|此|就是|所以它|那么|这个量|这个数)$/u
function labelFor(phrase, parsed) {
  const left =
    parsed?.lhs ||
    phrase
      .split(/等于|[=＝]|就是|是/u)[0]
      .trim()
      .replace(/^.*(?:公式|等式)(?:为|叫)/u, '')
      .replace(/^(?:我们定义|我们说|这个|其中|所以|这里的|那么|现在|更正)/u, '')
  return formulaName(left) &&
    !vague.test(left) &&
    !/(?:不|并非|未|约|是否|不能|可能|不一定|未必)$/u.test(left)
    ? left
    : ''
}

export function termRef(refs, index, term) {
  if (term)
    for (const ref of refs.slice().reverse()) {
      const slice = index.get(ref.sourceId)?.text.slice(ref.start, ref.end)
      const at = slice?.lastIndexOf(term)
      if (at >= 0) return { ...ref, start: ref.start + at, end: ref.start + at + term.length }
    }
  return refs.at(-1)
}

// Return alternatives made only by inserting explicit grouping. No symbol
// replacement, invented denominator or external rewrite is accepted here.
function scopeOptions(phrase) {
  const match = phrase.match(
    /^(.+?)(?:等于|[=＝]|就是|是)([^()（）÷/]+?)(?:除以|÷)([^+＋\-−加减÷/()（）]+?)((?:加上?|减去?|[+＋\-−])[^+＋\-−加减÷/()（）]+)$/u,
  )
  if (!match) return
  const [, lhs, top, bottom, extra] = match
  const inside = parseFormula(lhs + '=' + top + '/(' + bottom + extra + ')')
  const outside = parseFormula(lhs + '=(' + top + '/' + bottom + ')' + extra)
  if (inside?.status !== 'ok' || outside?.status !== 'ok') return
  return {
    extra,
    choices: [
      ['inside', '在分母里', inside],
      ['outside', '在分母外', outside],
    ],
  }
}

export function reviewCandidate({ id, refs, phrase, parsed, reason, core }, index, reviews = []) {
  const risk = reason || formulaRisk(parsed, core)
  if (!risk) return { parsed, verification: 'literal' }
  const key = reviewKey(id, refs, index)
  const label = /原话有疑问|未说清计算对象/u.test(risk) ? '' : labelFor(phrase, parsed)
  const scope = /除法范围/u.test(risk) ? scopeOptions(phrase) : null
  const forms =
    scope?.choices || (!reason && parsed?.status === 'ok' ? [['confirm', '与原话一致', parsed]] : [])
  const missing = /(?:除以|[÷/])(?:没听清|不知道|待定)?$/u.exec(phrase)?.[0]
  const term = scope?.extra || missing || phrase.match(/求和|Σ|∑|除以|下标|上标|[÷/^_]/u)?.[0]
  const pending = {
    id,
    key,
    refs,
    label,
    reason: missing ? '分母未说清' : risk,
    conflict: termRef(refs, index, term),
    question: scope
      ? '“' + scope.extra.trim() + '”是在分母里吗？'
      : missing
        ? '分母是什么？'
        : forms.length
          ? '请核对' +
            (label || '这条公式') +
            '的' +
            (/求和/u.test(risk) ? '求和范围和分母' : /上下标/u.test(risk) ? '上下标' : '括号和分式范围') +
            '。'
          : risk,
    choices: forms.map(([id, label, p]) => ({ id, label, plain: p.plain, latex: p.latex })),
    reviewable: !!forms.length,
  }
  const answers = Array.isArray(reviews) ? reviews.filter((r) => r?.key === key) : []
  const manual = answers.findLast(
    (r) => (r.kind == null || r.kind === 'speaker') && typeof r.choice === 'string',
  )
  if (manual) {
    const chosen = forms.find(([id]) => id === manual.choice)
    if (chosen) return { parsed: chosen[2], verification: 'speaker' }
    return { pending }
  }
  const second = answers.findLast(
    (r) =>
      r.kind === 'independent' &&
      refs.some((ref) => r.sourceId === ref.sourceId && r.revision === ref.revision),
  )
  if (!second || !forms.length) return { pending }
  const evidence = parseFormula(second.quote)
  const rebuilt = parseFormula(second.formula)
  const slide = second.slide ? parseFormula(second.slideFormula) : null
  const choice = forms.find(([, , p]) => sameFormula(p, rebuilt))
  const anchored = second.relistened === true && sameFormula(evidence, rebuilt)
  const exactSlide = second.slide === true && sameFormula(slide, rebuilt)
  if (
    second.uncertain === false &&
    choice &&
    (anchored || exactSlide) &&
    (!second.slide || exactSlide) &&
    (!second.relistened || anchored)
  )
    return { parsed: choice[2], verification: 'independent' }
  const first = forms[0][2]
  const mismatch = [slide, rebuilt, evidence].find((p) => p?.status === 'ok' && !sameFormula(p, first))
  if (mismatch) {
    const difference = mismatch.lhs !== first.lhs ? first.lhs : differingTerm(first.ast, mismatch.ast)
    pending.conflict = termRef(refs, index, difference || term)
    pending.reason = '复核依据与原话不一致'
    pending.question = scope
      ? pending.question
      : '请核对' + (difference ? '“' + difference + '”' : '原式') + '，复核结果不同。'
  } else pending.reason = '复核依据不足，仍需讲者确认'
  return { pending }
}

export function confirmationFromSpeech(pending, text) {
  if (!pending?.choices?.some((c) => c.id === 'inside') || /[?？]|不确定|猜|可能|或者|也许/u.test(text))
    return
  const match = text.match(/^(?:我说的是|确认|更正)?(.{1,12}?)(?:是)?在分母(里面?|内|外面?)(?:的)?$/u)
  if (!match || !pending.question.includes('“' + match[1] + '”')) return
  return { key: pending.key, choice: match[2].startsWith('外') ? 'outside' : 'inside' }
}
