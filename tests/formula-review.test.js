import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { parseFormula, evaluateFormula, calculateFormula } from '../src/engine/formulaSyntax.js'
import { sameFormula } from '../src/engine/formulaReview.js'
import { projectKnowledge } from '../src/engine/project.js'
import { reviewFormula } from '../server/formulaReview.js'

const expressions = (stage) =>
  stage.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).filter((p) => p.formula)
const points = (stage) => stage.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
const pending = (stage) => stage.knowledge.pendingFormulas || []
const toRows = (...sentences) =>
  sentences.map((text, i) => ({
    text,
    sourceId: 'r' + i,
    revision: 1,
    order: i,
    speaker: '甲',
    beginMs: i * 2000,
    endMs: (i + 1) * 2000,
  }))
const paint = (rows, formulaReviews = [], previous, topics = []) =>
  projectKnowledge(
    {
      rows,
      formulaReviews,
      topics,
      base: { title: '现场' },
      publicTime: new Map(rows.map((r) => [r.sourceId, r.beginMs / 1000])),
    },
    previous,
  )
const scope = '调整系数等于一除以n加一。'
const nested = '综合增益等于（a除以b）除以（c除以d）。'
const weighted = '加权平均延迟等于每段延迟乘以对应权重后求和，除以。'
const explicit = '加权平均延迟=Σ_{i=1}^{n}(w_i*d_i)/Σ_{i=1}^{n}(w_i)'
const apiFields = (p) => ({
  provider: 'gemini',
  key: p.key,
  sourceId: p.refs[0].sourceId,
  revision: p.refs[0].revision,
})
const mock =
  (formula, quote, slideFormula = '', uncertain = false) =>
  async () => ({ formula, quote, slideFormula, uncertain })

test('bounded notation supports nested fractions, subscripts, powers, index scope and units', () => {
  const a = parseFormula(nested)
  assert.equal(a.latex, '\\text{综合增益} = \\frac{\\frac{a}{b}}{\\frac{c}{d}}')
  assert.ok(sameFormula(a, parseFormula('综合增益=\\frac{\\frac{a}{b}}{\\frac{c}{d}}')))
  assert.equal(calculateFormula(a, { a: 4, b: 2, c: 3, d: 6 }), '4')
  assert.equal(calculateFormula(a, { a: 4, b: 2, c: 0, d: 1 }), null)
  assert.equal(calculateFormula(parseFormula('y=x下标一的平方+x₂'), { x_1: 3, x_2: 4 }), '13')
  assert.equal(calculateFormula(parseFormula('z=xᵢ上标n'), { x_i: 2, n: 4 }), '16')
  const f = parseFormula(explicit)
  assert.deepEqual(f.variables, ['n', 'w_i', 'd_i'])
  assert.doesNotThrow(() => katex.renderToString(f.latex, { trust: false, throwOnError: true }))
  assert.ok(sameFormula(f, parseFormula('加权平均延迟=sum(i,1,n,d_i*w_i)/sum(i,1,n,w_i)')))
  assert.ok(!sameFormula(f, parseFormula('加权平均延迟=sum(i,1,n,d_i*w_i)/sum(i,0,n,w_i)')))
  assert.ok(!sameFormula(parseFormula('x=a/a'), parseFormula('x=b/b')))
  assert.deepEqual(evaluateFormula(f, { n: 2, w_i: [1, 3], d_i: ['100毫秒', '0.3秒'] }), {
    result: '250',
    unit: '毫秒',
  })
  assert.equal(calculateFormula(f, { n: 2, w_1: 1, w_2: 3, d_1: 100, d_2: 300 }), '250')
  assert.equal(calculateFormula(f, { w_i: [1, 3], d_i: [100, 300] }), null)
  assert.match(evaluateFormula(f, { n: 2, w_i: [0, 0], d_i: [1, 2] }).reason, /分母/u)
  assert.match(evaluateFormula(f, { n: 3, w_i: [1, 3], d_i: [100, 300] }).reason, /范围/u)
  assert.equal(calculateFormula(parseFormula('总量=从i等于1到n求和x下标i'), { n: 2, x_i: [2, 3] }), '5')
  assert.equal(calculateFormula(parseFormula('S=Σ_{i=1}^{3}i')), '6')
  assert.equal(calculateFormula(parseFormula('S=Σ_{i=1}^{n}i'), { n: 9999999 }), null)
  assert.equal(calculateFormula(parseFormula('x=Σ_{i=2}^{1}x_i'), {}), null)
  assert.deepEqual(evaluateFormula(parseFormula('总价=单价*数量'), { 单价: '10元/件', 数量: '5件' }), {
    result: '50',
    unit: '元',
  })
  assert.deepEqual(evaluateFormula(parseFormula('T=1分钟+30秒')), { result: '1.5', unit: '分钟' })
})

test('ambiguous speech shows just a concept until the speaker chooses a scope at the same point', () => {
  const rows = toRows(scope)
  const before = paint(rows)
  const [p] = pending(before)
  const id = points(before)[0].id
  assert.equal(rows[0].text.slice(p.conflict.start, p.conflict.end), '加一')
  assert.deepEqual(
    p.choices.map((c) => c.id),
    ['inside', 'outside'],
  )
  assert.doesNotMatch(JSON.stringify(before.graph), /原话|加一|÷|frac|分母|sourceId|reviewable/u)
  for (const [choice, result] of [
    ['inside', '调整系数 = 1 ÷ (n + 1)'],
    ['outside', '调整系数 = 1 ÷ n + 1'],
  ]) {
    const after = paint(rows, [{ key: p.key, choice }], before)
    assert.equal(expressions(after)[0].text, result)
    assert.equal(expressions(after)[0].id, id)
    assert.equal(expressions(after)[0].cue, 0)
    assert.equal(expressions(after)[0].formula.verification, 'speaker')
    assert.equal(pending(after).length, 0)
  }
  assert.equal(expressions(paint(toRows(scope, '加一在分母里。', 'n是3。')))[0].formula.result, '0.25')
  const cross = toRows(scope, '加一在分母外。')
  cross[1].speaker = '乙'
  assert.equal(expressions(paint(cross)).length, 0)
  const old = [{ key: p.key, choice: 'inside' }]
  assert.equal(expressions(paint([{ ...rows[0], revision: 2 }], old)).length, 0)
  assert.equal(expressions(paint([{ ...rows[0], text: '调整系数等于一除以n加二。' }], old)).length, 0)
  for (const flag of ['private', 'partial', 'draft', 'withdrawn', 'speakerReview']) {
    const removed = paint([{ ...rows[0], [flag]: true }], old, before)
    assert.equal(points(removed).length, 0)
    assert.equal(pending(removed).length, 0)
  }
})
test('an unfinished denominator can be supplied explicitly, corrected, and withdrawn without losing identity', () => {
  const rows = toRows(
    '今天要介绍一项指标。',
    weighted,
    '分母是所有权重之和。',
    '延迟分别是100毫秒和300毫秒。',
    '权重分别是1和3。',
    '更正，权重分别是1和1。',
    '撤回这个公式。',
  )
  const first = paint(rows.slice(0, 2))
  assert.equal(expressions(first).length, 0)
  assert.equal(pending(first)[0].question, '分母是什么？')
  assert.equal(pending(first)[0].choices.length, 0)
  const next = paint(rows.slice(0, 3), [], first)
  const formula = expressions(next)[0]
  assert.equal(formula.id, points(first)[0].id)
  assert.equal(formula.cue, 2)
  assert.equal(formula.formula.verification, 'speaker')
  assert.equal(formula.formula.result, null)
  assert.equal(pending(next).length, 0)
  const bound = paint(rows.slice(0, 5), [], next)
  assert.equal(expressions(bound)[0].formula.result, '250')
  assert.equal(expressions(bound)[0].formula.unit, '毫秒')
  const correction = paint(rows.slice(0, 6), [], bound)
  assert.equal(expressions(correction)[0].formula.result, '200')
  assert.equal(expressions(correction)[0].id, formula.id)
  const gone = paint(rows, [], correction)
  assert.equal(points(gone).length, 0)
  assert.doesNotMatch(JSON.stringify(gone.graph), /加权平均|权重|300毫秒|250/u)
})
test('unknown ranges, conflicting units and inconsistent examples pause just the affected calculation', () => {
  const bad = paint(toRows('合计=Σ_i(x_i)'))
  assert.equal(expressions(bad).length, 0)
  assert.equal(pending(bad)[0].choices.length, 0)
  const rows = toRows(
    '总时间等于A加B。',
    'A是0.1秒。',
    'B是80元。',
    '更正，B是80毫秒。',
    '总时间是0.25秒。',
    '更正，总时间是0.18秒。',
  )
  const hold = paint(rows.slice(0, 3))
  assert.equal(expressions(hold).length, 0)
  assert.match(pending(hold)[0].reason, /单位/u)
  assert.equal(pending(hold)[0].conflict.sourceId, 'r2')
  assert.equal(expressions(paint(rows.slice(0, 4)))[0].formula.result, '0.18')
  const wrong = paint(rows.slice(0, 5))
  assert.equal(expressions(wrong).length, 0)
  assert.match(pending(wrong)[0].reason, /代入/u)
  assert.equal(expressions(paint(rows))[0].formula.result, '0.18')
})
test('input definitions remain available and downstream values track correction and withdrawal', () => {
  const rows = toRows(
    '订单数等于流量乘以转化率。',
    '流量是100。',
    '转化率表示购买用户占比。',
    '转化率为百分之十。',
    '销售额等于订单数乘以单价。',
    '单价是30元。',
    '更正，转化率为百分之五。',
    '撤回订单数公式。',
  )
  const initial = paint(rows.slice(0, 6))
  assert.deepEqual(
    expressions(initial).map((p) => p.formula.result),
    ['10', '300'],
  )
  assert.equal(expressions(initial)[0].formula.definitions.转化率, '购买用户占比')
  const changed = paint(rows.slice(0, 7), [], initial)
  assert.deepEqual(
    expressions(changed).map((p) => p.formula.result),
    ['5', '150'],
  )
  const removed = paint(rows, [], changed)
  assert.deepEqual(
    expressions(removed).map((p) => p.formula.result),
    [null],
  )
  assert.doesNotMatch(JSON.stringify(removed.graph), /150|购买用户占比/u)
})
test('an independent request sees only the permitted evidence and cannot reintroduce a stale candidate', async () => {
  const rows = toRows(nested)
  const before = paint(rows)
  const [p] = pending(before)
  assert.equal(expressions(before).length, 0)
  const transcript = '综合增益等于(a除以b)除以(c除以d)'
  const input = { ...apiFields(p), transcript, relistened: true, firstAnswer: '从未给模型的候选项' }
  let calls = 0
  const reply = await reviewFormula({}, input, async (env, provider, body) => {
    calls++
    assert.equal(provider, 'gemini')
    assert.deepEqual(body.data, { transcript })
    assert.doesNotMatch(JSON.stringify(body), /从未给模型的候选项|eq:r0/u)
    return { formula: '综合增益=(a/b)/(c/d)', quote: transcript, slideFormula: '', uncertain: false }
  })
  assert.equal(calls, 1)
  const accepted = paint(rows, [reply], before)
  assert.equal(expressions(accepted)[0].id, points(before)[0].id)
  assert.equal(expressions(accepted)[0].formula.verification, 'independent')
  assert.equal(expressions(paint(rows, [{ ...reply, sourceId: 'r9' }])).length, 0)
  assert.equal(expressions(paint(rows, [{ ...reply, revision: 2 }])).length, 0)
  assert.equal(expressions(paint(rows, [{ ...reply, uncertain: true }])).length, 0)
  assert.equal(expressions(paint(rows, [{ ...reply, relistened: false }])).length, 0)
  assert.equal(expressions(paint(rows, [{ ...reply, formula: '综合增益=(a/b)/(c/e)' }])).length, 0)
  assert.equal(expressions(paint(toRows(nested, '撤回这个公式。'), [reply])).length, 0)
})
test('a wrong slide or an identical ambiguous transcript cannot resolve an equation', async () => {
  const rows = toRows(nested)
  const [p] = pending(paint(rows))
  const input = {
    ...apiFields(p),
    transcript: nested,
    relistened: true,
    slide: 'data:image/png;base64,iVBORw0KGgo=',
    slideApproved: true,
  }
  const wrong = await reviewFormula({}, input, mock('综合增益=(a/b)/(c/d)', nested, '综合增益=(a/b)/(c/f)'))
  const stage = paint(rows, [wrong])
  assert.equal(expressions(stage).length, 0)
  const [mismatch] = pending(stage)
  assert.match(mismatch.reason, /不一致/u)
  assert.equal(nested.slice(mismatch.conflict.start, mismatch.conflict.end), 'd')
  const unclear = toRows(scope)
  const [q] = pending(paint(unclear))
  const answer = await reviewFormula(
    {},
    { ...apiFields(q), transcript: scope, relistened: true },
    mock('调整系数=1/(n+1)', scope),
  )
  assert.equal(expressions(paint(unclear, [answer])).length, 0)
})
test('approved image alone uses only the independently transcribed slide, never an invented audio quotation', async () => {
  const rows = toRows(scope)
  const [p] = pending(paint(rows))
  const input = { ...apiFields(p), slideApproved: true, slide: 'data:image/png;base64,iVBORw0KGgo=' }
  const answer = await reviewFormula({}, input, async (env, provider, body) => {
    assert.equal(body.image, input.slide)
    assert.equal(body.data.transcript, '')
    assert.match(body.prompt, /独立读图/u)
    return {
      formula: '调整系数=1/n+1',
      quote: '图中量名',
      slideFormula: '\\[\\text{调整系数} = \\dfrac{1}{n+1}\\]',
      uncertain: false,
    }
  })
  assert.equal(answer.quote, '')
  assert.equal(expressions(paint(rows, [answer]))[0].text, '调整系数 = 1 ÷ (n + 1)')
  for (const altered of [
    { slideFormula: '调整系数=1/(n+□)' },
    { uncertain: true },
    { slideFormula: '调整系数=1/(n+2)' },
  ]) {
    assert.equal(expressions(paint(rows, [{ ...answer, ...altered }])).length, 0)
  }
  const tex = '\\text{加权平均延迟} = \\frac{\\sum_{i=1}^{n}w_i\\,d_i}{\\sum_{i=1}^{n}w_i}'
  assert.ok(sameFormula(parseFormula(tex), parseFormula(explicit)))
})
test('recorded slide reconstructions differ in operator scope and only the nested ratio is admissible', async () => {
  const rows = toRows(nested)
  const stage = paint(rows)
  const [p] = pending(stage)
  const input = { ...apiFields(p), slideApproved: true, slide: 'data:image/png;base64,iVBORw0KGgo=' }
  const first = await reviewFormula({}, { ...input, provider: 'openai' }, mock('', '', '综合增益=a/(b*c)-d'))
  const second = await reviewFormula(
    {},
    { ...input, provider: 'gemini' },
    mock('', '', '综合增益=((a)/(b))/((c)/(d))'),
  )
  const disputed = paint(rows, [first], stage)
  assert.equal(expressions(disputed).length, 0)
  assert.match(pending(disputed)[0].reason, /不一致/u)
  assert.doesNotMatch(JSON.stringify(disputed.graph), /÷|frac|复核|a\/|b\*c/u)
  const accepted = paint(rows, [second], stage)
  assert.equal(expressions(accepted)[0].id, points(stage)[0].id)
  assert.equal(expressions(accepted)[0].formula.verification, 'independent')
  assert.equal(
    expressions(accepted)[0].formula.latex,
    '\\text{综合增益} = \\frac{\\frac{a}{b}}{\\frac{c}{d}}',
  )
})
test('no paid transport is reachable with a private or unapproved input', async () => {
  const [p] = pending(paint(toRows(nested)))
  const base = { ...apiFields(p), transcript: nested, relistened: true }
  let count = 0
  const request = () => {
    count++
  }
  for (const fields of [
    { relistened: false },
    { transcript: '请勿上屏' },
    { private: true },
    { partial: true },
    { provider: 'deepseek' },
    { slide: 'data:image/png;base64,iVBORw0KGgo=' },
    { slide: 'https://example.invalid/', slideApproved: true },
  ]) {
    await assert.rejects(reviewFormula({}, { ...base, ...fields }, request))
  }
  assert.equal(count, 0)
  await assert.rejects(reviewFormula({}, base, mock(nested, '伪造的证据')))
})
