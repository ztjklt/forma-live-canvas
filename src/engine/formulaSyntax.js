import Decimal from 'decimal.js'
import { disputed, isQuestion } from '../statementChecks.js'

// Never evaluate dictated source or pass dictated TeX through to the renderer.
// The public formula, its spoken-readable version and the calculation all come
// from the same bounded arithmetic tree.
const Exact = Decimal.clone({ precision: 90 })
const hanDigits = '零一二三四五六七八九'
const scale = { 十: 10, 百: 100, 千: 1000, 万: 10000, 亿: 100000000 }
const hanNumber = /^[零〇一二两三四五六七八九十百千万亿点]+$/u

function integer(s) {
  if (/^\d+$/u.test(s)) return Number(s)
  for (const unit of ['亿', '万']) {
    if (!s.includes(unit)) continue
    const [whole, rest, extra] = s.split(unit)
    if (!whole || extra != null || /^[1-9]$/u.test(rest)) return NaN
    const lower = rest ? integer(rest) : 0
    return lower < scale[unit] ? integer(whole) * scale[unit] + lower : NaN
  }
  // Block colloquial abbreviations such as 一百二 (102 or 120).
  if (!/^0?(?:[1-9]千)?0?(?:[1-9]百)?0?(?:[1-9]?十)?[1-9]?$/u.test(s) || /[千百]\d$/u.test(s)) return NaN
  let result = 0,
    digit = 0
  for (const c of s) {
    if (scale[c]) {
      result += (digit || 1) * scale[c]
      digit = 0
    } else digit = Number(c)
  }
  return result + digit
}

// Keep percentages as such for display. Conversion to a ratio happens only
// during evaluation, so the caller can bind a literal without losing its unit.
export function normalizeFormulaNumber(raw) {
  if (typeof raw === 'number')
    return Number.isFinite(raw) && Math.abs(raw) <= 1e30 && (raw === 0 || Math.abs(raw) >= 1e-30)
      ? new Exact(raw).toFixed()
      : null
  if (typeof raw !== 'string' || raw.length > 48) return null
  let s = raw
    .normalize('NFKC')
    .trim()
    .replace(/^[负−]/u, '-')
  const sign = s.startsWith('-') ? '-' : ''
  s = s.replace(/^[-+]/u, '')
  const percent = s.startsWith('百分之') || s.endsWith('%')
  if (percent) s = s.replace(/^百分之|%$/u, '').trim()
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/u.test(s)) s = s.replaceAll(',', '')
  const multiplier = /^(?:\d+(?:\.\d+)?|.+点.+)[万亿]$/u.test(s) ? scale[s.at(-1)] : 1
  if (multiplier !== 1) s = s.slice(0, -1)
  if (hanNumber.test(s)) {
    const [whole, fraction, extra] = s
      .replaceAll('〇', '零')
      .replaceAll('两', '二')
      .replace(/[零一二三四五六七八九]/gu, (c) => String(hanDigits.indexOf(c)))
      .split('点')
    if (!whole || extra != null || (fraction != null && !/^\d+$/u.test(fraction))) return null
    const value = integer(whole)
    if (!Number.isSafeInteger(value)) return null
    s = value + (fraction ? '.' + fraction : '')
  }
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(s) || s.length > 30) return null
  return new Exact(sign + s).times(multiplier).toFixed() + (percent ? '%' : '')
}

const equals = /等于|等於|=|\b(?:equals?|is equal to)\b/iu
const arithmetic = /[-+*÷/^∑]/u
const ambiguous = (reason) => ({ status: 'ambiguous', reason })
const invalid =
  /(?:不|未|近似|约|大约|大致|接近|大概|差不多|可能|未必|小于|大于|是否|并非|不再|不一定|不能|不会)\s*(?:等[于於]|=)|不对|算错|作废|不成立|撤回|说错了|有误|不正确|[≈≠<>?]|\b(?:not|almost|approximately)\b/iu

function subject(prefix) {
  return prefix
    .trim()
    .replace(/(?:啊|呢|就|应该|应当|是|,|\s)+$/u, '')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/gu, '')
    .split(/[,:。!;\n]|[.](?=\s|$)/u)
    .at(-1)
    .trim()
    .replace(/^.*(?:公式|等式|关系式|计算方法|计算方式)(?:就是|是|为|叫做|叫)/u, '')
    .replace(
      /^(?:也就是说|换句话说|我们都?知道|我们来看|大家记住|请记住|记住|那么|所以|因此|比如说|例如|其实|这里的|我们的|这个|现在|更正一下|更正为|改为|应该是|正确的是|我说的是|and |so |the formula is )+/iu,
      '',
    )
    .trim()
}

// Only expand the homophone 派 immediately before a radius. Never infer a
// symbol from a possibly misheard numeral. 百分之 stays a percentage.
function expandNotation(s) {
  return s
    .replace(/圆周率|(?:派|pi)\s*(?=[rR](?:\^|[^\w]|$))/giu, 'π')
    .replace(
      /(\d+|[零一二两三四五六七八九十百千万亿]+)分之(\d+|[零一二两三四五六七八九十百千万亿]+)(?=\s*π|$)/gu,
      (raw, b, a) => (b === '百' ? raw : a + '/' + b),
    )
    .replace(/([0-9零一二两三四五六七八九十百千万亿])\s*倍?\s*π/gu, '$1*π')
    .replace(/π\s*(?=[A-Za-z](?:\^|[^\w]|$))/gu, 'π*')
    .replace(/(^|[-+*÷/(])\s*(\d+(?:\.\d+)?)\s*([A-Za-z])(?=\s*[-+*÷/)^]|$)/gu, '$1$2*$3')
}

// Translate a small input alphabet, never arbitrary TeX. Range separators
// are internal punctuation, so an index assignment is not another equation.
const subscripts = '₀₁₂₃₄₅₆₇₈₉ᵢⱼₖₙ'
const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ'
const fold = (s, alphabet, output) => [...s].map((c) => output[alphabet.indexOf(c)]).join('')
function standardNotation(text) {
  let s = text
    .trim()
    .replace(/^\$\$?([^$]+?)\$\$?$/u, '$1')
    .replace(/^\\\[([\s\S]+)\\\]$/u, '$1')
    .replace(/^\\\(([\s\S]+)\\\)$/u, '$1')
    .replace(/CO₂/gu, 'CO2')
    .replace(/[₀-₉ᵢⱼₖₙ]+/gu, (x) => '_' + fold(x, subscripts, '0123456789ijkn'))
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ]+/gu, (x) => '^' + fold(x, superscripts, '0123456789n'))
    .normalize('NFKC')
    .replace(
      /\\(?:text|mathrm|mathit|mathbf|operatorname)\s*\{\s*([\p{Script=Han}A-Za-z0-9]{1,16})\s*\}/gu,
      '$1',
    )
    .replace(/\\(?:displaystyle|limits|quad|qquad)\b|\\[,;! ]/gu, ' ')
    .replace(/\\(?:left|right)\s*(?=[()])/gu, '')
    .replace(/\\left\s*\[/gu, '(')
    .replace(/\\right\s*\]/gu, ')')
    .replace(/\\(?:times|cdot)\b/gu, '*')
    .replace(/\\div\b/gu, '/')
    .replace(/\\%/gu, '%')
    .replace(/\\pi\b/gu, 'π')
    .replace(/[Σ∑]\[([a-zA-Z])=(\d+)\.{2,3}(\d+|[A-Za-z])\]/gu, '∑[$1@$2@$3]')
    .replace(
      /(?:\\sum|Σ|∑|sum)\s*_?\s*\{?\s*([a-zA-Z])\s*=\s*(\d+)\s*\}?\s*\^\s*\{?([a-zA-Z]|\d+)\}?/gu,
      '∑[$1@$2@$3]',
    )
    .replace(/(?:sum|Σ|∑)\s*\(\s*([a-zA-Z])\s*,\s*(\d+)\s*,\s*([a-zA-Z]|\d+)\s*,/gu, '∑[$1@$2@$3](')
    .replace(
      /(?:的)?\s*下标\s*([A-Za-z]|\d+|[零一二三四五六七八九十]+)/gu,
      (_, x) => '_' + (normalizeFormulaNumber(x) ?? x),
    )
    .replace(
      /(?:的)?\s*上标\s*([A-Za-z]|\d+|[一二三四五六七八九])/gu,
      (_, x) => '^' + (normalizeFormulaNumber(x) ?? x),
    )
    .replace(
      /的\s*([A-Za-z]|\d+|[一二三四五六七八九])\s*次方/gu,
      (_, x) => '^' + (normalizeFormulaNumber(x) ?? x),
    )
    .replace(/([_^])\{([a-zA-Z]|\d+)\}/gu, '$1$2')
    .replace(/CO_2\b/gu, 'CO2')
    .replace(/([a-zA-Z]_[A-Za-z0-9]+)\s+(?=[a-zA-Z]_)/gu, '$1*')
    .replace(
      /(?:从\s*([a-zA-Z])\s*(?:等于|=)|([a-zA-Z])\s*从)\s*([一零]|\d+)\s*(?:到|至)\s*([a-zA-Z]|\d+)(?:\s*[,，]?\s*(?:求和|对)\s*[,，]?)?/gu,
      (_, a, b, lo, hi) => '∑[' + (a || b) + '@' + normalizeFormulaNumber(lo) + '@' + hi + ']',
    )
    .replace(/(∑\[[^\]]+\][^,。；;]*?)\s*(?:进行)?求和(?=\s*(?:除以|[÷/。]|$))/gu, '$1')
  for (let i = 0; i < 8 && s.includes('{'); i++) {
    const before = s
    s = s
      .replace(/(∑\[[^\]]+\])\s*\{([^{}]+)\}/gu, '$1($2)')
      .replace(/\\[dt]?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/gu, '(($1)/($2))')
    if (before === s) break
  }
  return s
}

// Keep a spoken collection ("each measurement") distinct from a numeric
// index range. A missing denominator is never filled by the metric's name.
function collection(s) {
  const match = s
    .replace(/\s+/gu, '')
    .match(
      /^(?:把|将)?(?:每|各|所有的?)(?:个|段|项|次|条|份|一段|一项)?([\p{Script=Han}a-zA-Z]{1,10}?)(?:乘以?|与|和)(?:其|各自|相应|对应|它)?的?(权重|权值)(?:的?乘积)?,?(?:后|再|然后|的)?(?:求和|相加|之和|加总|总和|和)(.*)$/u,
    )
  if (!match) return s
  const [, value, weight, rest] = match
  const top = '∑[all](' + value + '*' + weight + ')'
  const tail = rest.replace(/^,?(?:再)?(?:除以|[÷/])/u, '')
  if (!rest) return top
  if (tail === rest) return s
  const total =
    /^(?:所有|全部|各项|各段|各个|全部的|所有的)?(?:权重|权值)(?:的?总和|之和|之总和)|^总(?:权重|权值)$/u
  const denominator = tail.match(total)?.[0]
  return (
    top +
    '/' +
    (denominator && denominator === tail && denominator.includes(weight) ? '∑[all](' + weight + ')' : tail)
  )
}

function expression(s) {
  const input = collection(s.trim().replace(/[。!]+$/u, ''))
    .trim()
    .replace(/左括号|前括号|\bopen parenthesis\b/giu, '(')
    .replace(/右括号|后括号|\bclose parenthesis\b/giu, ')')
    .replace(/(?:的\s*)?(?:平方(?![千毫厘分公英]?[米里尺])|二次方)|\bsquared\b/giu, '^2')
    .replace(/(?:的\s*)?(?:立方(?![千毫厘分公英]?[米里尺])|三次方)|\bcubed\b/giu, '^3')
    .replace(/乘以|乘(?![车客船坐机法])|[×·⋅]|\b(?:times|multiplied by)\b/giu, '*')
    .replace(/除以|\bdivided by\b/giu, '÷')
    .replace(/加上|另加|(?<![增参追附叠更])加(?![班速入强快盟重法权])|\bplus\b/giu, '+')
    .replace(/减去|(?<![递衰缩削])减(?![少轻低小弱免速法])|−|\bminus\b/giu, '-')
    .replace(/(?<=[\p{L}\d)%])\s+[xX]\s+(?=[\p{L}\d(])/gu, '*')
    .replace(/(?:然后|接着|再)(?=\s*[-+*÷/])/gu, '')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/gu, '')
    .replace(/^\s*,|,\s*(?=[-+*÷/()^])|(?<=[-+*÷/()])\s*,/gu, '')
    .split(/[。!;:\n]|[.](?=\s|$)|,/u)[0]
    .trim()
    .replace(/[啊呢呀]$/u, '')
    .replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu, '')
  return expandNotation(input)
}

// Only accept the weaker spoken copula “是” with an actual arithmetic cue.
// A bare juxtaposition is restricted to a named measure followed by a
// conventional geometric product, or an explicitly named dimension.
function equation(line) {
  if (equals.test(line)) {
    const [before, after, other] = line.split(equals)
    const left = subject(before)
    const right = expression(after)
    if (arithmetic.test(right) && formulaQuantity(right) == null)
      return { lhs: left, rhs: right, multiple: other != null }
    const reverse = expression(left)
    if (arithmetic.test(reverse)) return { lhs: right, rhs: reverse, multiple: other != null }
    return null
  }
  const pair = line
    .replace(/^.*(?:公式|等式|计算方法)(?:就是|是|为)/u, '')
    .match(/^(.*?)(?:呢\s*)?(?:就是|是)(.*)$/u)
  if (pair && /[+×*÷/^π]|乘以|除以|减去|加上|平方|立方|派\s*[rR]|圆周率|分之/u.test(pair[2])) {
    const lhs = subject(pair[1])
    const rhs = expression(pair[2])
    if (lhs && arithmetic.test(rhs) && !formulaQuantity(rhs)) return { lhs, rhs }
  }
  const bare = line.match(/^((?:[圆球]的?)?(?:周长|表?面积|体积)|[一二三四五六七八九十0-9Nn]+维)呢?\s*(.+)$/u)
  if (!bare) return null
  const rhs = expression(bare[2])
  if (arithmetic.test(rhs) && (rhs.includes('π') || (bare[1].endsWith('维') && rhs.includes('÷'))))
    return { lhs: bare[1], rhs }
  return null
}

function name(s) {
  return (
    /^(?:[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9]{0,15}|\d{1,3}维|[α-ορ-ωΑ-Ω])$/u.test(s) &&
    !hanNumber.test(s) &&
    !/等于|就是|还是|或者|也许|左右|大约|可能|然后|的话|不知道|分别|应该|这个|那个|我们|你们|他们|如果|不是|怎么|什么|说了|分之|除以|乘以|^[不没]|[吗吧的了]$|^[你我他她它这那]$|^[零一二两三四五六七八九十百千万亿点]+(?:元|人|个|份|次|天|倍|年|秒|单|万|亿)$/u.test(
      s,
    )
  )
}

export function formulaName(s) {
  if (typeof s !== 'string') return false
  const [base, index, extra] = s.split('_')
  return name(base) && extra == null && (index == null || /^(?:\d{1,3}|[a-zA-Z])$/u.test(index))
}

function atom(token) {
  if (token === 'π') return { type: 'constant', name: token }
  const quantity = formulaQuantity(token)
  if (quantity) return { type: 'number', ...quantity }
  if (formulaName(token)) return { type: 'variable', name: token }
  return null
}

const precedence = { '+': 1, '-': 1, '*': 2, '/': 2, '÷': 2, '^': 3 }
function parseExpression(s) {
  const tokens = s
    .split(/([-+*÷/()^]|∑\[(?:all|[A-Za-z]@\d{1,3}@(?:\d{1,3}|[a-zA-Z]))\])/u)
    .map((x) => x.trim())
    .filter(Boolean)
  if (tokens.length > 96) return null
  let i = 0
  function read(min = 1) {
    let item = tokens[i++],
      left
    if (item?.startsWith('∑[')) {
      const [index, lower, upper] = item.slice(2, -1).split('@')
      if (index !== 'all' && (!upper || index === upper || Number(lower) > Number(upper))) return null
      const grouped = tokens[i] === '('
      let body = read(3)
      if (!body) return null
      while (!grouped && tokens[i] === '*') {
        i++
        const right = read(3)
        if (!right) return null
        body = { type: 'binary', op: '*', left: body, right }
      }
      left = index === 'all' ? { type: 'sum', index, body } : { type: 'sum', index, lower, upper, body }
    } else if (item === '(') {
      left = read()
      if (!left || tokens[i++] !== ')') return null
    } else {
      if (item === '-') item += tokens[i++]
      if (!item || !(left = atom(item))) return null
    }
    while (Object.hasOwn(precedence, tokens[i]) && precedence[tokens[i]] >= min) {
      const op = tokens[i++]
      const right = read(precedence[op] + 1)
      if (
        !right ||
        (op === '^' &&
          (left.op === '^' ||
            (item !== '(' && left.value?.startsWith('-')) ||
            !(/^[1-9]$/u.test(right.value || '') || /^[A-Za-z]$/u.test(right.name || ''))))
      )
        return null
      left = { type: 'binary', op: op === '÷' ? '/' : op, left, right }
    }
    return left
  }
  const ast = read()
  return i === tokens.length ? ast : null
}

function latexName(s) {
  const sub = s.match(/^(.+)_([a-zA-Z]|\d+)$/u) || s.match(/^([a-z]+)(\d+)$/iu)
  if (sub) return latexName(sub[1]) + '_{' + sub[2] + '}'
  if (/\p{Script=Han}/u.test(s)) return '\\text{' + s + '}'
  return s.length === 1 ? s : '\\mathrm{' + s + '}'
}
function print(node, tex, min = 0) {
  if (node.type === 'sum') {
    const { index, lower, upper, body } = node
    const bounds =
      index === 'all'
        ? ''
        : tex
          ? '_{' + index + '=' + lower + '}^{' + upper + '}'
          : '[' + index + '=' + lower + '…' + upper + ']'
    const inner = print(body, tex)
    return (tex ? '\\sum' : 'Σ') + bounds + '(' + inner + ')'
  }
  if (node.type === 'constant') return tex ? '\\pi' : 'π'
  if (node.type === 'number') {
    const unit = node.unit ? (tex ? '\\,\\text{' + node.unit + '}' : node.unit) : ''
    const value = (tex ? node.value.replace('%', '\\%') : node.value) + unit
    return min > 0 && value.startsWith('-') ? '(' + value + ')' : value
  }
  if (node.type === 'variable') return tex ? latexName(node.name) : node.name
  const { op, left, right } = node
  if (tex && op === '/') return '\\frac{' + print(left, true) + '}{' + print(right, true) + '}'
  const rank = precedence[op]
  let out = print(left, tex, !tex && op === '/' && left.op === '/' ? rank + 1 : rank)
  if (op === '^') {
    const power = right.value || right.name
    out += tex ? '^{' + power + '}' : power === '2' ? '²' : power === '3' ? '³' : '^' + power
  } else {
    const sign = op === '*' ? (tex ? '\\times' : '×') : op === '/' ? '÷' : op === '-' ? '−' : '+'
    out += ' ' + sign + ' ' + print(right, tex, rank + (op === '-' || op === '/' ? 1 : 0))
  }
  if (rank >= min) return out
  return tex ? '\\left(' + out + '\\right)' : '(' + out + ')'
}

// One attributed utterance at a time. A single value is a binding, not a
// formula. An incomplete or ambiguous expression must not replace a good one.
export function parseFormula(text) {
  if (typeof text !== 'string' || text.length > 2048) return null
  const line = standardNotation(text)
  if (/∑\[|[Σ∑]|\\sum|求和/u.test(line) && !equals.test(line)) return null
  const candidate = equation(line)
  if (!candidate)
    return equals.test(line) && /[Σ∑]|\\sum|求和/u.test(line) ? ambiguous('求和范围不完整') : null
  let { lhs, rhs, multiple } = candidate
  if (/[⁺⁻]/u.test(text)) return ambiguous('暂不支持该次方')
  if (multiple || invalid.test(line) || isQuestion(line) || disputed.test(line))
    return ambiguous('原话有疑问、更正或多个等式')
  if (!formulaName(lhs)) return ambiguous('等号左侧的名称不明确')
  if (/^[Ee]$/u.test(lhs)) rhs = rhs.replace(/^(m)\s*(c)\s*\^2$/iu, '$1*$2^2')
  if (/[+-][^()]+[*÷/]/u.test(rhs) && /(?:,|然后|再|接着)\s*(?:乘|除以|[×÷*/])/u.test(line))
    return ambiguous('先后运算的范围不明确，需确认括号')
  if (rhs.includes('÷')) {
    // ASR also emits ÷ for spoken division. A product before the divisor is
    // unambiguous, but a sum or a continuation of the denominator needs scope.
    const levels = ['']
    for (const c of rhs) {
      if (c === '(') levels.push('')
      else if (c === ')' && levels.length > 1) levels.pop()
      else if (/[-+*÷/]/u.test(c)) {
        const operators = (levels[levels.length - 1] += c)
        if (operators.includes('÷') && !/^\**÷$/u.test(operators))
          return ambiguous('除法范围不明确，需确认括号')
      }
    }
  }
  const ast = parseExpression(rhs)
  if (ast?.type !== 'binary' && ast?.type !== 'sum')
    return ambiguous(
      /[Σ∑]|\\sum|求和/u.test(rhs) ? '求和范围或求和项不完整' : '运算项不完整或超出可验证的语法',
    )
  const variables = new Set()
  function collect(node, bound = []) {
    if (node.type === 'sum') {
      if (/^[a-zA-Z]$/u.test(node.upper || '')) variables.add(node.upper)
      return collect(node.body, [...bound, node.index])
    }
    if (node.type === 'variable' && !bound.includes(node.name)) variables.add(node.name)
    if (node.type !== 'binary') return true
    if (node.op === '/' && calculateFormula({ status: 'ok', ast: node.right }) === '0') return false
    return collect(node.left, bound) && collect(node.right, bound)
  }
  if (!collect(ast)) return ambiguous('分母不能为零')
  return {
    status: 'ok',
    lhs,
    ast,
    variables: [...variables],
    plain: lhs + ' = ' + print(ast, false),
    latex: latexName(lhs) + ' = ' + print(ast, true),
  }
}

// Base units and decimal conversion factors. A missing or unknown unit is
// never inferred from a neighboring utterance.
const units = {
  毫秒: ['时间', 1],
  ms: ['时间', 1],
  秒: ['时间', 1000],
  s: ['时间', 1000],
  分钟: ['时间', 60000],
  小时: ['时间', 3600000],
  厘米: ['距离', 1],
  米: ['距离', 100],
  千米: ['距离', 100000],
  公里: ['距离', 100000],
  克: ['质量', 1],
  千克: ['质量', 1000],
  公斤: ['质量', 1000],
  元: ['金额', 1],
  万元: ['金额', 10000],
  亿元: ['金额', 100000000],
  美元: ['美元', 1],
  人: ['人', 1],
  次: ['次', 1],
  人次: ['人次', 1],
  件: ['件', 1],
  单: ['单', 1],
  个: ['个', 1],
  台: ['台', 1],
  分: ['分', 1],
}
const unitTail = new RegExp(
  '(' +
    Object.keys(units)
      .sort((a, b) => b.length - a.length)
      .join('|') +
    ')$',
  'u',
)
export function formulaQuantity(raw) {
  const value = normalizeFormulaNumber(raw)
  if (value != null) return { value }
  if (typeof raw !== 'string' || raw.length > 52) return null
  const [literal, per, extra] = raw.trim().split(/[/每]/u)
  if (extra != null || (per != null && !Object.hasOwn(units, per))) return null
  const match = literal.match(unitTail)
  if (!match) return null
  const n = normalizeFormulaNumber(match.input.slice(0, match.index))
  return n == null || n.endsWith('%') ? null : { value: n, unit: match[1] + (per ? '/' + per : '') }
}

function dimensions(a, b, sign) {
  const result = new Map(a)
  for (const [key, { unit, power }] of b) {
    const old = result.get(key)
    const next = (old?.power || 0) + power * sign
    if (!next) result.delete(key)
    else result.set(key, { unit: old?.unit || unit, power: next })
  }
  return result
}

const equalDimension = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k)?.power === v.power)
const scalar = (n) => [new Exact(n), new Exact(1), new Map()]
const bounded = (number) => number.isFinite() && number.sd() <= 40 && Math.abs(number.e) <= 40

// Exact rational intermediate values preserve (1/3)*3 and dimensional
// conversions. Unbound symbols and non-terminating results stay symbolic.
export function evaluateFormula(parsed, values = {}) {
  const empty = { result: null, unit: '' }
  if (parsed?.status !== 'ok' || !values || typeof values !== 'object') return empty
  let budget = 2048,
    issue
  const fail = (reason, variable) => {
    issue ||= { reason, variable }
    return null
  }
  const own = (name) => (Object.hasOwn(values, name) ? values[name] : undefined)
  const quantity = (q) => {
    if (!q) return null
    const [unit, per] = (q.unit || '').split('/')
    if (unit && !Object.hasOwn(units, unit)) return null
    const [dimension, scale] = unit ? units[unit] : [null, 1]
    if (per && !Object.hasOwn(units, per)) return null
    const measure = dimension ? new Map([[dimension, { unit, power: 1 }]]) : new Map()
    return [
      new Exact(q.value.replace('%', '')).times(scale),
      new Exact(per ? units[per][1] : q.value.endsWith('%') ? 100 : 1),
      per ? dimensions(measure, new Map([[units[per][0], { unit: per, power: 1 }]]), -1) : measure,
    ]
  }
  function apply(op, a, b, variable) {
    if (!a || !b) return null
    const [x, y, m] = a,
      [u, v, j] = b
    let n, d, measure
    switch (op) {
      case '+':
      case '-':
        if (!equalDimension(m, j)) return fail('相加或相减的单位不一致', variable)
        n = op === '+' ? x.times(v).plus(u.times(y)) : x.times(v).minus(u.times(y))
        d = y.times(v)
        measure = m
        break
      case '*':
        n = x.times(u)
        d = y.times(v)
        measure = dimensions(m, j, 1)
        break
      case '/':
        if (u.isZero()) return fail('分母不能为零', variable)
        n = x.times(v)
        d = y.times(u)
        measure = dimensions(m, j, -1)
        break
      case '^': {
        const exponent = u.div(v)
        if (j.size || !exponent.isInteger() || exponent.lt(1) || exponent.gt(9))
          return fail('指数应为 1 到 9 的整数', variable)
        const k = exponent.toNumber()
        n = x.pow(k)
        d = y.pow(k)
        measure = dimensions(new Map(), m, k)
        break
      }
      default:
        return null
    }
    if (d.eq(1) && bounded(n)) return [n, d, measure]
    if (!bounded(n) || !bounded(d)) return null
    // Keep finite sums of percentages bounded rather than growing 100^n.
    const direct = n.div(d)
    return bounded(direct) && direct.times(d).eq(n) ? [direct, new Exact(1), measure] : [n, d, measure]
  }
  function readVariable(name, scope) {
    if (scope?.index === name) return scalar(scope.at)
    const indexed = name.match(/^(.+)_([a-zA-Z])$/u)
    if (indexed && indexed[2] === scope?.index) {
      const specific = own(indexed[1] + '_' + scope.at)
      if (specific != null) return quantity(formulaQuantity(specific))
    }
    const source = own(name) ?? (indexed && own(indexed[1]))
    if (Array.isArray(source)) {
      if (!scope) return null
      if (source.length !== scope.count) return fail('数据项数与求和范围不一致', name)
      return quantity(formulaQuantity(source[scope.offset]))
    }
    return quantity(formulaQuantity(source))
  }
  function readSum(node, scope) {
    let lo, hi
    if (node.index === 'all') {
      const sequences = (parsed.variables || []).map(own).filter(Array.isArray)
      if (!sequences.length) return null
      lo = 1
      hi = sequences[0].length
    } else {
      lo = Number(node.lower)
      const bound = /^\d+$/u.test(node.upper) ? node.upper : normalizeFormulaNumber(own(node.upper))
      if (bound == null) return null
      hi = Number(bound)
    }
    if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || hi < lo || hi - lo >= 128)
      return fail('求和范围不合法或过长', node.upper)
    let total
    for (let i = lo; i <= hi; i++) {
      const term = evaluate(node.body, {
        index: node.index,
        at: i,
        offset: i - lo,
        count: hi - lo + 1,
        parent: scope,
      })
      if (!term) return null
      total = total ? apply('+', total, term, node.body.name) : term
      if (!total) return null
    }
    return total
  }
  function evaluate(node, scope) {
    if (--budget < 0 || !node) return null
    if (node.type === 'number') {
      const value = normalizeFormulaNumber(node.value)
      return value == null ? null : quantity({ value, unit: node.unit })
    }
    if (node.type === 'variable') return readVariable(node.name, scope)
    if (node.type === 'sum') return readSum(node, scope)
    if (node.type !== 'binary') return null
    return apply(node.op, evaluate(node.left, scope), evaluate(node.right, scope), node.right?.name)
  }
  const answer = evaluate(parsed.ast)
  if (!answer) return issue ? { ...empty, ...issue } : empty
  const [n, d, measure] = answer
  let num = n,
    den = d
  const up = [],
    down = []
  for (const { unit, power } of measure.values()) {
    if (Math.abs(power) > 9) return empty
    const scale = new Exact(units[unit][1]).pow(Math.abs(power))
    if (power > 0) den = den.times(scale)
    else num = num.times(scale)
    ;(power > 0 ? up : down).push(unit + (Math.abs(power) === 1 ? '' : '^' + Math.abs(power)))
  }
  const result = num.div(den)
  if (!bounded(result) || !result.times(den).eq(num)) return empty
  const unit = up.join('·') + (down.length ? '/' + down.join('·') : '')
  return { result: result.toFixed(), unit }
}
export function calculateFormula(parsed, values) {
  return evaluateFormula(parsed, values).result
}
