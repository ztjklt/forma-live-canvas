// Deterministic release checks. These are development examples, not
// estimates of ASR accuracy. The two model outputs are archived responses.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
const dir = process.argv[2] || 'output/观众探索验证'
const archive = (name) => JSON.parse(readFileSync(join(dir, name, 'response.json'), 'utf8'))
const nested = archive('复核Gemini').transcript
const weights = [
  '加权平均延迟等于每段延迟乘以对应权重后求和，除以。',
  '分母是所有权重之和。',
  '延迟分别是100毫秒和300毫秒。',
  '权重分别是1和3。',
]
const coefficient = '调整系数等于一除以n加一。'
const units = [
  '总时间等于A加B。',
  'A是0.1秒。',
  'B是80元。',
  '更正，B是80毫秒。',
  '总时间是0.25秒。',
  '更正，总时间是0.18秒。',
]
const cases = [
  ['括号未界定', [coefficient]],
  ['明确分母内', [coefficient, '加一在分母里。', 'n是3。'], ['0.25']],
  ['明确分母外', [coefficient, '加一在分母外。', 'n是2。'], ['1.5']],
  ['分式仅一次听写', [nested]],
  ['GPT 读式冲突', [nested], null, '复核读图修正'],
  ['Gemini 读式吻合', [nested], ['综合增益'], '复核Gemini'],
  ['遗漏求和范围', ['合计=Σ_i(x_i)']],
  ['下标和求和待核', ['加权平均延迟=Σ_{i=1}^{n}(w_i*d_i)/Σ_{i=1}^{n}(w_i)']],
  ['漏读分母', weights.slice(0, 1)],
  ['讲者补足', weights, ['250']],
  ['更正权重', [...weights, '更正，权重分别是1和1。'], ['200']],
  ['收回公式', [...weights, '撤回这个公式。'], []],
  ['单位冲突', units.slice(0, 3)],
  ['更正单位', units.slice(0, 4), ['0.18']],
  ['代入不符', units.slice(0, 5)],
  ['更正算例', units, ['0.18']],
]
const stats = { publishedCorrect: 0, publishedWrong: 0, heldCorrect: 0, withdrawn: 0, missed: 0, failures: 0 }
const samples = []
for (const [name, texts, expected, folder] of cases) {
  const source = folder && archive(folder)
  const shadow = createShadow('city-trial')
  const live = {
    id: 'city-trial',
    writer: 'excerpt',
    outline: [],
    sources: {},
    records: texts.map((text) => ({ text })),
    title: '公式核对',
  }
  shadow.sync(live.records)
  const start = performance.now()
  const result = projectStage(live, shadow, { formulaReviews: source ? [source.response] : [] })
  const ms = +(performance.now() - start).toFixed(3)
  const points = result.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  const formulas = points.filter((p) => p.formula)
  const labels = formulas.map((p) => p.text)
  const values = formulas.map((p) => p.formula.result ?? p.text.split(' = ')[0])
  const reasons = result.knowledge.pendingFormulas.map((p) => p.reason)
  const decision = values.length
    ? JSON.stringify(values) === JSON.stringify(expected)
      ? 'publishedCorrect'
      : 'publishedWrong'
    : !expected && reasons.length
      ? 'heldCorrect'
      : expected?.length === 0 && !reasons.length
        ? 'withdrawn'
        : 'missed'
  stats[decision]++
  if (['publishedWrong', 'missed'].includes(decision)) stats.failures++
  samples.push({ name, decision, expected: expected || 'hold', labels, values, reasons, ms })
}
const q = samples.map((s) => s.ms).sort((a, b) => a - b)
const result = {
  type: '开发样例与两份留存读图结果，仅测本地建图，不含云端、听写、显示及讲者等待',
  stats,
  medianMs: q[7],
  p95Ms: q[15],
  samples,
}
writeFileSync(join(dir, '公式矩阵.json'), JSON.stringify(result, null, 2))
console.log(
  stats,
  result.medianMs,
  result.p95Ms,
  samples.filter((s) => ['missed', 'publishedWrong'].includes(s.decision)),
)
if (stats.failures) process.exitCode = 1
