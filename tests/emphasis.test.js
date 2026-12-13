import test from 'node:test'
import assert from 'node:assert/strict'
import { repeatedTopics, focusCards } from '../src/emphasis.js'

const rows = (...texts) => texts.map((text) => ({ text }))
const bus = [{ label: '末班车', points: ['末班车早于散场', '提前散场或安排短驳', '第三条'] }]

test('The demo counts turns including objections, and an exact title keeps its first two points', () => {
  const records = [
    { speaker: '许言', text: '末班车几点走，决定了活动能办到多晚。' },
    { speaker: '许言', text: '我查过时刻表，末班车比散场早十分钟。' },
    { speaker: '陈晨', text: '我更在意照明，站台附近需要补两盏灯。' },
    { speaker: '林舟', text: '我不同意改末班车时间，可以让表演早点结束。' },
    { speaker: '陈晨', text: '如果末班车不变，建议安排一趟短驳。' },
  ]
  const stages = records.map((_, i) => repeatedTopics(bus, records.slice(0, i + 1)).末班车)
  assert.deepEqual(
    stages.map((t) => [t?.count, t?.level]),
    [
      [undefined, undefined],
      [2, 1],
      [2, 1],
      [3, 2],
      [4, 2],
    ],
  )
  assert.deepEqual(focusCards(bus, { 末班车: stages[1] }), [])
  assert.deepEqual(focusCards(bus, { 末班车: stages[4] }), [
    {
      id: 'focus-末班车',
      kind: 'focus',
      label: '末班车',
      source: '讨论焦点',
      count: 4,
      points: ['末班车早于散场', '提前散场或安排短驳'],
    },
  ])
})

test('Aliases count once per final turn and unnamed voices do not satisfy the second speaker rule', () => {
  const records = [
    { text: '末班车、末班公交、末班公交车', speaker: '许言' },
    { text: '末班车', speaker: '林舟', partial: true },
    { text: '末班车', speaker: '林舟', final: false },
  ]
  assert.deepEqual(repeatedTopics(bus, records), {})
  records.push({ text: '末班公交', speaker: ' 许言 ' }, { text: '末班公交车' })
  assert.deepEqual(repeatedTopics(bus, records).末班车, { term: '末班车', count: 3, level: 1 })
  records.push({ text: '末班车' })
  assert.deepEqual(repeatedTopics(bus, records).末班车, { term: '末班车', count: 4, level: 2 })
})

test('Two-character points qualify after two turns and shared aliases prefer an exact title', () => {
  const outline = [
    { label: '出行', points: ['请调整票价'] },
    { label: '财务', points: ['预算不足'] },
    { label: '接驳', points: ['骑单车'] },
    { label: '自行车', points: ['补足停车位'] },
  ]
  const records = rows('主持人：预算、票价、自行车', '嘉宾A：单车、票价和预算', '嘉宾B：脚踏车')
  assert.deepEqual(repeatedTopics(outline, records), {
    出行: { term: '票价', count: 2, level: 1 },
    财务: { term: '预算', count: 2, level: 1 },
    自行车: { term: '自行车', count: 3, level: 2 },
  })
})

test('Chinese surrounds whole identifiers, and independent English words can coexist', () => {
  const outline = [
    { label: 'AI', points: ['模型'] },
    { label: '接口', points: ['用API开发', 'Rapid', 'API文档'] },
    { label: 'Rapid', points: [] },
  ]
  const records = rows('OpenAI、MAIL、API2、ai_model', 'OpenAI、MAIL、api_key、AI2')
  assert.deepEqual(repeatedTopics(outline, records), {})
  records.push(...rows('主持人：使用ＡＩ和api，Rapid', '嘉宾：人工智能和API，Rapid', '公开ＡＰＩ'))
  const result = repeatedTopics(outline, records)
  assert.deepEqual(result, {
    AI: { term: 'AI', count: 2, level: 1 },
    接口: { term: 'API', count: 3, level: 2 },
    Rapid: { term: 'Rapid', count: 2, level: 1 },
  })
  assert.deepEqual(focusCards(outline, result)[0].points, ['用API开发', 'API文档'])
})

test('Fillers, role metadata, durations and generic phrases never promote a topic', () => {
  const outline = [{ label: '这个问题', points: ['我们觉得', '嗯嗯', '主持人', '一个小时', '讨论方案'] }]
  const text = '主持人：嗯嗯，我们觉得这个问题要讨论方案一个小时。'
  assert.deepEqual(repeatedTopics(outline, rows(text, text, text, text)), {})
})

test('A long session retains both early and late mentions, without limiting the total', () => {
  const records = Array.from({ length: 5000 }, () => ({ text: '照明' }))
  records[0].text = records.at(-1).text = '末班车'
  const results = repeatedTopics([...bus, { label: '照明', points: [] }], records)
  assert.equal(results.末班车.count, 2)
  assert.equal(results.照明.count, 4998)
})
