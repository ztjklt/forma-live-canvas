import test from 'node:test'
import assert from 'node:assert/strict'
import { interviewRows, possibleQuestion, makeCard } from '../src/interview.js'
import { textCanvas, sourceRows } from '../src/launch.js'

test('Interview search preserves existing speaker data and only parses explicit roles or times', () => {
  const source = [
    { text: '主持人：那你呢？' },
    { text: '嘉宾A：我同意。' },
    { text: '[01:00:10] 阿远：为什么？' },
    { speaker: '许言', at: '01:00:13', text: '很好。' },
    { text: '现场交通：公共汽车' },
  ]
  const rows = interviewRows(source)
  assert.deepEqual(
    rows.map((r) => r.speaker),
    ['主持人', '嘉宾A', '阿远', '许言', ''],
  )
  assert.deepEqual(
    rows.map((r) => r.at),
    ['', '', '01:00:10', '01:00:13', ''],
  )
  assert.equal(source[0].text, '主持人：那你呢？')
  assert.equal(possibleQuestion(rows, 3), 2)
})
test('An interview prompt stays optional and does not skip over the same speaker asking another question', () => {
  const rows = interviewRows(
    [
      '主持人：你的想法？',
      '嘉宾：为什么呢？',
      '嘉宾：因为这个问题。',
      '嘉宾：原来如此。',
      '嘉宾：后来……',
      '嘉宾：依旧如此。',
      '发言人B：时间过得真快。',
    ].map((text) => ({ text })),
  )
  for (const i of [0, 1, 2, 6]) assert.equal(possibleQuestion(rows, i), -1)
  assert.equal(makeCard(rows, 1, 2, rows[1].text, true), null)
  assert.equal(makeCard(rows, 2, -1, rows[2].text, true).prompt, null)
})
test('Published card contains only the approved text, time and optional names', () => {
  const rows = interviewRows([
    { text: '私下讨论' },
    { at: '00:12', speaker: '甲', text: '出发吗？' },
    { at: '00:33', speaker: '乙', text: '这句话不公开。今天出发。', secret: 'private' },
  ])
  assert.deepEqual(makeCard(rows, 2, 1, '今天出发。', false), {
    prompt: { speaker: '', at: '00:12', text: '出发吗？' },
    answer: { speaker: '', at: '00:33', text: '今天出发。' },
  })
  assert.equal(makeCard(rows, 2, 1, '明天出发。', true), null)
  assert.equal(makeCard(rows, 2, 1, '这句话出发。', true), null)
  const long = '你'.repeat(65)
  assert.equal(makeCard(interviewRows([{ text: long }]), 0, -1, long, true), null)
})
test('Structured paste tracks duplicate labels across their own paragraphs without crossing topics', async () => {
  const { sources } = await textCanvas({ writer: 'excerpt', text: '交通：末班车\n活动：读书会\n交通：步行' })
  assert.deepEqual(sources, { 交通: [0, 2], 活动: [1] })
})
test('Ambiguous, partial and paraphrased topic links fail closed without an extra generation', async () => {
  const records = [{ text: '要早一些离场，接驳车在桥边。' }, { text: '接驳车在桥边。带好车票。' }]
  assert.deepEqual(
    sourceRows(
      [
        { label: '重复', points: ['接驳车在桥边'] },
        { label: '综合', points: ['早一些离场', '带好车票'] },
        { label: '改写', points: ['带好车票', '需要提早出发'] },
      ],
      records,
    ),
    { 综合: [0, 1] },
  )
  let calls = 0
  const { sources } = await textCanvas(
    { writer: 'deepseek', text: records.map((r) => r.text).join('\n') },
    async () => {
      calls++
      return { outline: [{ label: '乘客', points: ['带好车票'] }] }
    },
  )
  assert.equal(calls, 1)
  assert.deepEqual(sources, { 乘客: [1] })
})
