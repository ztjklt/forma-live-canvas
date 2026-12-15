import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldDraft } from '../server/fieldDraft.js'
import { supportedNumbers } from '../server/providers.js'
import { createShadow } from '../src/engine/adapters.js'
import { repairPool } from '../src/engine/liveTurns.js'

const point = (text, quote = text, label) => ({ text, quote, label, ref: 0 })
const draft = (text, points, label = '设备检修', repair) =>
  fieldDraft({ label, points }, { turns: [{ ref: 0, text }], topicIndex: [] }, supportedNumbers, repair)
const flat = (d) => d.branches.flatMap((b) => b.points)

test('首句定稿保留显式归属与相邻反驳，拒绝不明归属、假设、撤回与半句', () => {
  const statement = '有人说普通顾客不会看懂售后条款'
  const text = statement + '。但我们反对，因为顾客有权知道条款。'
  for (const points of [[], [point(statement)], [point('顾客不会看懂售后条款', statement)]]) {
    const d = draft(text, points)
    assert.deepEqual(flat(d), [statement, '我们反对'])
    assert.deepEqual(
      d.audit.accepted.map((p) => text.slice(p.start, p.end)),
      flat(d),
    )
  }
  for (const s of [
    '保密工作。' + text,
    '假如' + text,
    '这只是传闻。' + text,
    text + '我收回刚才的话。',
    statement + '。我们反对吗？',
    statement + '。随后我们反对。',
    '质检已经先把那个。',
    '大家好，设备已经验收。',
  ])
    assert.deepEqual(flat(draft(s, [])), [], s)
  assert.deepEqual(flat(draft('设备校准已经完成。', [])), ['设备校准已经完成'])
})

test('错误总标题、数值错误与未完宾语不连带否决其他独立命题', () => {
  const first = '首批交付了12套仪器',
    second = '测试中心已经签收',
    third = '电工先把那个'
  const source = first + '。' + second + '。' + third + '。'
  const d = draft(
    source,
    [point('首批交付了12台仪器', first, '交付记录'), point(second), point(third, third, '下一步安排')],
    '工业仪器交接验收过程中发生的事情',
  )
  assert.deepEqual(flat(d), [second])
  assert.deepEqual(d.audit.rejected, ['数值不符', '要点格式'])
  assert.deepEqual(
    d.audit.coverage.map((p) => p.status),
    ['held', 'covered', 'held'],
  )
  assert.deepEqual(flat(draft(source, [point(second, second, '签收')], '方案：新标题')), [second])
  assert.deepEqual(flat(draft(source, [point(second, second, '签收')], '保密内容')), [])
  assert.deepEqual(flat(draft(source, [point(second)], '计划交付999套')), [second])
})

test('口头承诺、暂缓和计量单位不能升级或改换', () => {
  for (const [quote, rewritten] of [
    ['供应商口头承诺替换电池', '供应商承诺替换电池'],
    ['剧院暂不出售套票', '剧院不出售套票'],
    ['计划明年开放参观', '明年开放参观'],
    ['分馆装配了24台电脑', '分馆装配了24套电脑'],
    ['材料长度是60毫米', '材料长度是60厘米'],
    ['最低库存至少为32件', '最低库存为32件'],
    ['参观时长为15至30分钟', '参观时长为30分钟'],
    ['营业额下降40%', '营业额下降'],
  ]) {
    assert.deepEqual(flat(draft(quote, [point(rewritten, quote)])), [], quote)
    assert.deepEqual(flat(draft(quote, [point(quote)])), [quote])
  }
})

test('整段无合格首轮提炼时，补提只触及与待核部分隔开的完整句，拒绝越界引文', () => {
  const first = '仓库交付12件配件',
    second = '采购部已经签收'
  const take = (separator) => {
    const source = first + separator + second + '。'
    const d = draft(source, [point('仓库交付13件配件', first)])
    assert.deepEqual(flat(d), [])
    const pool = repairPool(),
      shadow = createShadow('test')
    const live = {
      title: '采购',
      writer: 'deepseek',
      records: [{ text: source, recorded: true }],
      outline: [],
      sources: {},
    }
    shadow.sync(live.records)
    for (let i = 0; i < 10; i++) pool.count()
    const turn = { change: null, coverage: d.audit.coverage }
    const request = pool.take(turn, live, shadow)
    if (request) assert.equal(pool.take(turn, live, shadow), undefined)
    return { source, request }
  }
  assert.equal(take('，').request, undefined)
  const { source, request } = take('。')
  assert.equal(source.slice(request.focus.start, request.focus.end), second)
  assert.deepEqual(flat(draft(source, [point(second, source)], '签收', request.focus)), [])
  assert.deepEqual(flat(draft(source, [point(second)], '签收', request.focus)), [second])
})
