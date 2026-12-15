import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { parseFormula, calculateFormula, normalizeFormulaNumber } from '../src/engine/formulaSyntax.js'

function read(sentence) {
  const f = parseFormula(sentence)
  assert.equal(f?.status, 'ok', sentence)
  assert.deepEqual(JSON.parse(JSON.stringify(f)), f)
  assert.doesNotThrow(() => katex.renderToString(f.latex, { trust: false, throwOnError: true }))
  return f
}

test('spoken formulas survive pauses and derive repeatable values from variable bindings', () => {
  const f = read('今天最重要的公式是销售额呢，就等于，流量，乘以转化率，再乘以客单价。')
  assert.equal(f.plain, '销售额 = 流量 × 转化率 × 客单价')
  assert.deepEqual(f.variables, ['流量', '转化率', '客单价'])
  const values = { 流量: '一万', 转化率: '百分之二点五', 客单价: '99.9' }
  assert.equal(calculateFormula(f, values), '24975')
  assert.equal(calculateFormula(f, { ...values, 转化率: '３％' }), '29970')
  assert.equal(calculateFormula(f, { ...values, 转化率: 0 }), '0')
  assert.equal(calculateFormula(f, { ...values, 转化率: null }), null)
  assert.equal(calculateFormula(f, { 流量: 100, 客单价: 10 }), null)
})

test('the subject can follow the operands, and named ratios have a denominator', () => {
  const f = read('我们都知道收益减成本等于利润')
  assert.equal(f.plain, '利润 = 收益 − 成本')
  assert.deepEqual(f, read('收益减去成本等于利润'))
  assert.equal(calculateFormula(f, { 收益: '12.01', 成本: '25.02' }), '-13.01')
  const ratio = read('抗内卷率就是抗内卷的人数除以总人数')
  assert.deepEqual(ratio.variables, ['抗内卷的人数', '总人数'])
  assert.match(ratio.latex, /\\frac/u)
  assert.equal(calculateFormula(ratio, { 抗内卷的人数: 1, 总人数: 100 }), '0.01')
  assert.equal(calculateFormula(ratio, { 抗内卷的人数: 1, 总人数: 0 }), null)
})

test('implicit products, π, powers and dimension labels preserve the dictated symbols', () => {
  assert.deepEqual(read('周长是2πr'), read('周长是二派r'))
  assert.deepEqual(read('周长是2派R'), read('周长是2πR'))
  assert.deepEqual(read('面积是πR平方'), read('面积是派R的平方'))
  assert.deepEqual(read('面积是派R平方'), read('面积是πR平方'))
  assert.equal(read('表面积四倍πr平方').plain, '表面积 = 4 × π × r²')
  const volume = read('体积三分之四派R立方')
  assert.deepEqual(read('体积4/3派R立方'), volume)
  assert.deepEqual(volume.variables, ['R'])
  assert.match(volume.latex, /\\frac\{4\}\{3\}.*\\pi.*R\^\{3\}/u)
  assert.equal(calculateFormula(volume, { R: 2, π: 3 }), null)
  for (const sentence of ['一维是一除以R', '二维是二除以R', '三维是3除以R', '四维呢4除以R']) {
    assert.deepEqual(read(sentence).variables, ['R'])
  }
  const n = read('N维呢就是N除以R')
  assert.deepEqual(read('N维呢，就是N除以R'), n)
  assert.equal(n.lhs, 'N维')
  assert.equal(calculateFormula(n, { N: 4, R: 10 }), '0.4')
  assert.deepEqual(read('抗内卷率等于一除以二').variables, [])
})

test('explicit notation and spoken English use the same tree and operator precedence', () => {
  const f = read('CO₂ equals P times S times E times C')
  assert.deepEqual(f, read('CO2 = P x S x E x C'))
  assert.deepEqual(f.variables, ['P', 'S', 'E', 'C'])
  assert.deepEqual(read('E=mc²'), read('E 等于 m 乘以 c 的平方'))
  assert.equal(calculateFormula(read('利润率＝（收入－成本）/收入'), { 收入: 80, 成本: 20 }), '0.75')
  assert.deepEqual(read('x = a + b*a').variables, ['a', 'b'])
  assert.deepEqual(read('y = a + x + b').variables, ['a', 'x', 'b'])
  assert.equal(calculateFormula(read('x = a + b*a'), { a: '0.1', b: 2 }), '0.3')
  assert.equal(calculateFormula(read('x = (a+b)²'), { a: '0.1', b: '0.2' }), '0.09')
  assert.equal(calculateFormula(read('x = 3*(1/3)')), '1')
  assert.equal(calculateFormula(read('x = 1/3')), null)
  assert.equal(calculateFormula(read('x = 120 × 15%')), '18')
  assert.equal(calculateFormula(read('y = 2.5x + 1'), { x: 2 }), '6')
  assert.equal(calculateFormula(read('2.5 + 成本等于总价'), { 成本: 1 }), '3.5')
  assert.equal(calculateFormula(read('x = (-2)²')), '4')
  assert.equal(calculateFormula(read('x = y⁴+z'), { y: 2, z: 1 }), '17')
  assert.equal(calculateFormula(read('x = 三分之二')), null)
  assert.equal(calculateFormula(read('x = 四分之三')), '0.75')
})

test('mixed spoken division requires an explicit scope', () => {
  for (const sentence of [
    'x等于a除以b加c',
    'x equals a divided by b plus c',
    'a除以b加c等于x',
    'x等于a÷b加c',
    'x等于a加b，再乘以c',
  ]) {
    const f = parseFormula(sentence)
    assert.equal(f.status, 'ambiguous')
    assert.match(f.reason, /括号/u)
    assert.equal(calculateFormula(f, { a: 1, b: 1, c: 1 }), null)
  }
  assert.equal(calculateFormula(read('x等于a除以左括号b加c右括号'), { a: 1, b: 1, c: 1 }), '0.5')
  assert.equal(calculateFormula(read('x等于（a除以b）加c'), { a: 1, b: 1, c: 1 }), '2')
  assert.equal(calculateFormula(read('x等于a乘以b除以c'), { a: 2, b: 3, c: 4 }), '1.5')
})

test('normalization rejects missing, invalid and uncertain quantities', () => {
  assert.equal(normalizeFormulaNumber('负二十一点五'), '-21.5')
  assert.equal(normalizeFormulaNumber('一千零二十'), '1020')
  assert.equal(normalizeFormulaNumber('九万八千七百六十五'), '98765')
  assert.equal(normalizeFormulaNumber('百分之二点五'), '2.5%')
  assert.equal(normalizeFormulaNumber('3.25万'), '32500')
  assert.equal(normalizeFormulaNumber('1,234.56'), '1234.56')
  for (const raw of [
    null,
    false,
    undefined,
    NaN,
    Infinity,
    {},
    '大约30',
    '一百二',
    '3%元',
    '2+3',
    '01.2.3',
    '',
  ]) {
    assert.equal(normalizeFormulaNumber(raw), null)
  }
})

test('other speech and assignments are ignored, doubtful formulas and markup cannot be projected', () => {
  for (const sentence of [
    '销售额',
    '等于我们白忙了',
    '工作等于加班',
    '这片区域是38平方公里',
    '涨幅等于-30%',
    '转化率等于百分之三',
    '已知 a 除以 b 加 c',
  ]) {
    assert.equal(parseFormula(sentence), null, sentence)
  }
  for (const sentence of [
    '三分之是πr立方',
    '所以它是一除以R',
    '销售额不等于流量乘以客单价',
    '销量等于流量乘以转化率吗？',
    '利润等于收益减成本，不对',
    'x = (a + b',
    'x = (:) * 3',
    'x = y^50',
    'x = y⁵⁰+z',
    'x = a / 0',
    'x = a / (3-3)',
    'x = a = b+c',
    'a = b ×',
    'x = a + \\href{evil}{b}',
    'x = a + <script>',
    'x = (globalThis.secret) + a',
    'x = ' + 'a+'.repeat(60) + 'b',
    'x = ' + 'a'.repeat(3000),
  ]) {
    assert.notEqual(parseFormula(sentence)?.status, 'ok', sentence)
  }
})
