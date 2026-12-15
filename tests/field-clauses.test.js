import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldDraft } from '../server/fieldDraft.js'
import { liveDeepOutline, supportedNumbers } from '../server/providers.js'
import { dictatedDelta } from '../src/engine/dictated.js'
import { clauses } from '../src/engine/clauseCoverage.js'

const point = (text, quote = text, ref = 3, label) => ({ text, quote, ref, label })
function draft(text, points, label = '生产记录') {
  return fieldDraft({ label, points }, { turns: [{ ref: 3, text }] }, supportedNumbers)
}
function response(item) {
  return Response.json({ choices: [{ message: { content: JSON.stringify(item) } }] })
}
const env = { DEEPSEEK_API_KEY: 'test' }
const input = (text) => ({ title: '现场', turns: [{ ref: 3, text }], topicIndex: [], text, engineVersion: 2 })
const flat = (d) => d.branches.flatMap((b) => b.points)

test('同一批多主题各自保留核验引用，跳过重复主题后仍能回到正确发言', () => {
  const rows = [
    { ref: 3, text: '样品全部寄出。' },
    { ref: 8, text: '设备已经校准。' },
    { ref: 11, text: '研发人员已经签收样品。' },
  ]
  const result = fieldDraft(
    {
      label: '样品',
      points: rows.map(({ ref, text }, i) => point(text, text, ref, i === 1 ? '设备' : undefined)),
    },
    { turns: rows },
    supportedNumbers,
  )
  assert.deepEqual(
    result.audit.accepted.map((r) => r.ref),
    [3, 11, 8],
  )
  assert.equal(result.branches.length, 2)
  const prior = [result.branches[0]]
  const changes = dictatedDelta(result.branches, prior, rows.map((r) => r.text).join('\n'), result.audit)
  assert.deepEqual(changes, [{ label: '设备', points: ['设备已经校准'], pointSources: [8] }])
  assert.doesNotMatch(JSON.stringify(result.audit), /样品|设备|签收|人员|校准/u)
})

test('一个分支可确认六条独立意思，超限的第七条被标明待补', () => {
  const points = Array.from({ length: 7 }, (_, i) => '第' + (i + 1) + '组完成校验')
  const output = draft(
    points.join('。'),
    points.map((t) => point(t)),
  )
  assert.deepEqual(flat(output), points.slice(0, 6))
  assert.equal(output.audit.coverage.at(-1).status, 'missing')
})

test('全段引用掩盖不了后面的否定结果，按不同位置补回字面证据', () => {
  const text = '模具在2021年的时候已经修复了，样品已经交付，后来没有人再复查。'
  const output = draft(text, [point('模具在2021年已经修复，样品已交付', text)])
  assert.deepEqual(flat(output), ['模具在2021年已经修复，样品已交付', '后来没有人再复查'])
  assert.equal(output.audit.coverage.at(-1).status, 'recovered')
  const { start, end } = output.audit.accepted.at(-1)
  assert.equal(text.slice(start, end), '后来没有人再复查')
})

test('模型捏造因果时分别核查双方事实，保留原话中的约数和单位', () => {
  const text = '有五个展柜基本给搬走，现场大概600件样品给撤了。'
  const outcome = draft(text, [point('约600件样品因五个展柜搬走而被撤', text)])
  assert.deepEqual(flat(outcome), ['有五个展柜基本给搬走', '现场大概600件样品给撤了'])
  assert.ok(outcome.audit.rejected.includes('因果待核'))
  assert.ok(outcome.audit.coverage.every((c) => c.status === 'recovered'))
  for (const p of flat(outcome)) assert.ok(text.includes(p))
})

test('假设、传闻、撤回和问句中的后续动作都不能直接补回', () => {
  for (const prefix of ['如果', '据说', '讲者撤回', '听说', '假如']) {
    const text = prefix + '测试已经通过，后来没有人再复查。'
    const outcome = draft(text, [point(prefix + '测试已经通过')])
    assert.equal(outcome.audit.coverage.at(-1).status, 'held', prefix)
    assert.doesNotMatch(JSON.stringify(outcome.branches), /再复查/u)
  }
  for (const [raw, text] of [
    ['有人说社区不会参加', '社区不会参加'],
    ['他认为社区不会参加', '社区不会参加'],
    ['专家说公园已经开放', '我认为公园已经开放'],
    ['据称项目已经启动', '项目已经启动'],
    ['没有发现厂商获得批准的证据', '厂商没有获得批准'],
    ['配件价格大概15元', '配件价格15元'],
    ['我们不能接受，新样品可能不合格', '新样品不合格'],
    ['如果通过复核，产线就会启动', '产线就会启动'],
    ['样品是否会推迟交付？', '样品会推迟交付'],
  ])
    assert.deepEqual(flat(draft(raw, [point(text, raw)])), [], raw)
})

test('引述不能变成讲者观点，原话反驳和他人看法可同时显示', () => {
  const quote = '有人说一般客户不会使用这个软件'
  const rebut = '我们不相信，最熟悉这套流程的是一线客户'
  const text = quote + '。' + rebut + '。'
  const output = draft(text, [point(quote), point(rebut)])
  assert.deepEqual(flat(output), [quote, rebut])
  assert.deepEqual(flat(draft(text, [point('一般客户不会使用这个软件')])), [])
  assert.deepEqual(flat(draft(quote + '，可是' + rebut + '。', [point(quote), point(rebut)])), [quote, rebut])
  assert.deepEqual(flat(draft(text, [point(rebut)])), [quote, rebut])
  assert.deepEqual(flat(draft('他们刚发出通知。' + rebut + '。', [point(rebut)])), [rebut])
  assert.deepEqual(flat(draft('有人说客户不愿意下单。后来另有结果。' + rebut + '。', [point(rebut)])), [
    rebut,
  ])
})

test('组织名相符不能担保姓名正确', () => {
  const raw = '本期嘉宾陈小乔，是人文交流协会总干事。'
  assert.deepEqual(flat(draft(raw, [point('陈陈小乔是人文交流协会总干事', raw)])), [])
  assert.deepEqual(flat(draft(raw, [point('陈小乔是人文交流协会总干事', raw)])), [
    '陈小乔是人文交流协会总干事',
  ])
})

test('回访、重复、无信息和不明确的引用均有独立去向', () => {
  assert.equal(draft('继续说预算方案。', []).audit.coverage[0].status, 'revisit')
  assert.equal(draft('谢谢各位。', []).audit.coverage[0].status, 'filler')
  const repeated = draft('设备已校准，设备已校准。', [point('设备已校准')])
  assert.equal(repeated.audit.coverage.at(-1).status, 'duplicate')
  assert.deepEqual(repeated.branches, [])
  const previous = [{ label: '设备', points: ['设备已经校准'] }]
  const incoming = [{ label: '设备', points: ['其实，设备已经校准', '设备尚未校准'] }]
  const update = dictatedDelta(incoming, previous, '其实，设备已经校准。设备尚未校准。')
  assert.deepEqual(update[0].points, ['设备尚未校准'])
})

test('引用切分保留千分位和非 BMP 文本的 UTF-16 偏移', () => {
  const value = '🙂 材料消耗 1,750.8 公斤，设备完成校准。'
  const terms = clauses(value)
  assert.equal(terms.length, 2)
  assert.deepEqual(
    terms.map(({ start, end }) => value.slice(start, end)),
    ['🙂 材料消耗 1,750.8 公斤', '设备完成校准'],
  )
})

test('无新增提纲的合法回访仍交给图处理，不走原文摘录', async (t) => {
  const text = '回到预算方案。'
  const prop = { op: 'resume', ref: 3, quote: text, target: 't1' }
  t.mock.method(globalThis, 'fetch', async () =>
    response({ label: '预算方案', points: [], proposals: [prop] }),
  )
  const answer = await liveDeepOutline(env, { ...input(text), topicIndex: [{ id: 't1', label: '预算方案' }] })
  assert.deepEqual(answer.outline, [])
  assert.deepEqual(answer.proposals, [prop])
  assert.equal(answer.audit.coverage[0].status, 'revisit')
  assert.equal(answer.warning, undefined)
})

test('限额补提只接受缺失范围内的一条信息，不允许补提顺带修改图', async (t) => {
  const first = '样品已经寄出',
    second = '研发组已经复查'
  const text = first + '，' + second + '。'
  const gap = draft(text, [point(first)]).audit.coverage.at(-1)
  assert.equal(gap.status, 'missing')
  const repair = { ref: 3, start: gap.start, end: gap.end }
  const calls = t.mock.method(globalThis, 'fetch', async (url, init) => {
    const payload = JSON.parse(JSON.parse(init.body).messages[1].content)
    assert.deepEqual(payload.补提范围, { ref: 3, 原话: second })
    return response({
      label: '生产记录',
      points: [point(first), point(second)],
      proposals: [{ op: 'formula', ref: 3, quote: text }],
    })
  })
  const answer = await liveDeepOutline(env, { ...input(text), repair })
  assert.deepEqual(answer.outline, [{ label: '生产记录', points: [second] }])
  assert.deepEqual(answer.proposals, [])
  for (const options of [
    { ...input(text), repair: { ...repair, start: 1 } },
    { ...input(text), repair: { ...repair, ref: 2 } },
    { ...input('不要上屏。' + text), repair },
    { ...input('撤回' + text), repair },
  ])
    assert.deepEqual((await liveDeepOutline(env, options)).outline, [])
  assert.equal(calls.mock.calls.length, 1)
})
