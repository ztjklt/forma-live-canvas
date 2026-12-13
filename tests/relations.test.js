import test from 'node:test'
import assert from 'node:assert/strict'
import { relationCards, relationRows, debateCard, relationFrame } from '../src/relations.js'

const rows = (...lines) => lines.map((text) => ({ text }))
test('Explicit relations preserve phrasing, speaker, clock and offsets in the original transcript', () => {
  const records = [
    { text: '因为设备断电，所以演出取消。', partial: true },
    { text: '因为刚下雨，所以场地湿滑。', final: false },
    ...rows(
      '00:12 小荷：因为末班车早于散场，所以我们需要一辆接驳车。',
      '人流拥堵导致了交通延误。',
      '一方面要保留活动，另一方面要尊重居民。',
      '以前9点关门，现在10点关门。',
    ),
  ]
  const cards = relationCards(records, [{ label: '末班车', points: ['虚构摘要'] }])
  assert.deepEqual(
    cards.map((c) => c.kind),
    ['cause', 'cause', 'contrast', 'contrast'],
  )
  assert.deepEqual(cards[0].indices, [2])
  assert.equal(cards[0].label, '末班车')
  assert.equal(cards[0].speaker, '小荷')
  assert.equal(cards[0].at, '00:12')
  assert.deepEqual(
    cards[0].items.map((i) => i.text),
    ['末班车早于散场', '我们需要一辆接驳车'],
  )
  assert.deepEqual(
    cards[1].items.map((i) => i.text),
    ['人流拥堵', '交通延误'],
  )
  assert.doesNotMatch(JSON.stringify(relationFrame(cards[0], false)), /虚构摘要|小荷|indices|因为/)
})
test('Ordered actions and date labels stay in stated order, with no inferred dates', () => {
  const cards = relationCards(
    rows(
      '流程：先联系车队，再确认班次，最后发通知。',
      '第一步，问卷调研；第二步，走访居民；第三步，确定方案。',
      '周一走访居民，周三收集反馈，周五公布结果。',
      '2024年开馆，2025年扩建。',
      '18:30 开门，20:00 结束。',
    ),
  )
  assert.deepEqual(
    cards.map((c) => c.kind),
    ['steps', 'steps', 'timeline', 'timeline', 'timeline'],
  )
  assert.deepEqual(
    cards[1].items.map((i) => i.text),
    ['问卷调研', '走访居民', '确定方案'],
  )
  assert.deepEqual(
    cards[2].items.map((i) => i.tag),
    ['周一', '周三', '周五'],
  )
  assert.deepEqual(
    cards[4].items.map((i) => i.tag),
    ['18:30', '20:00'],
  )
})
test('Negated, speculative, corrected and incomplete utterances do not imply causality or steps', () => {
  assert.deepEqual(
    relationCards(
      rows(
        '施工并没有导致道路拥堵。',
        '这不是因为停电，所以大家不要误解。',
        '这会导致危机。',
        '这可能会导致危机。',
        '因为车辆不足，所以要取消活动吗？',
        '更正，因为车辆充足，所以继续活动。',
        '第一步联系车队，第三步发通知。',
        '先来听听大家的想法。',
        '他反对，而且态度很明确。',
        '今夜下雨。',
        '所以我们没有出发。',
      ),
      [{ label: '提纲', points: ['因为天黑，所以开灯'] }],
    ),
    [],
  )
})
test('Only explicitly signed opposite sides are paired, with motion and both sources traceable', () => {
  const records = rows(
    '辩题：每晚开放到十点吗？',
    '00:23 反方一辩 陈晨：附近居民需要安静。',
    '00:42 正方一辩 林舟：我们会在九点后使用耳机。',
  )
  const [card] = relationCards(records)
  assert.equal(card.kind, 'debate')
  assert.equal(card.label, '每晚开放到十点吗？')
  assert.deepEqual(card.indices, [0, 1, 2])
  assert.deepEqual(
    card.items.map((i) => i.tag),
    ['正方', '反方'],
  )
  assert.equal(card.items[0].text, '我们会在九点后使用耳机。')
  assert.match(card.items[1].speaker, /陈晨/)
  const frame = relationFrame(
    { ...card, notes: '私密', items: card.items.map((i) => ({ ...i, notes: '私密' })) },
    false,
  )
  assert.doesNotMatch(JSON.stringify(frame), /私密|陈晨|林舟|indices|speaker/)
  assert.equal(frame.items[0].at, '00:42')
  assert.equal(relationCards(rows('正方：支持开放。', '反方：我反对。')).length, 1)
})
test('Unmarked speech requires manual pairing. Duplicate, wrong-side or oversized quotes are rejected', () => {
  const records = rows('00:12 小荷：我支持。', '00:15 阿原：我不同意。')
  assert.deepEqual(relationCards(records), [])
  assert.deepEqual(relationCards(rows('正方：应该开放。', '正方：需要开放。')), [])
  assert.deepEqual(
    relationCards([...rows('正方：应该开放。'), { text: '反方：我反对。', partial: true }]),
    [],
  )
  const [pro, con] = relationRows(records)
  assert.deepEqual(debateCard(pro, con, '开放吗？').indices, [0, 1])
  assert.equal(debateCard(pro, pro, '开放吗？'), null)
  assert.equal(debateCard(pro, con, '  '), null)
  assert.equal(debateCard({ ...pro, side: '反方' }, con, '开放吗？'), null)
  assert.equal(debateCard({ ...pro, text: '长'.repeat(65) }, con, '开放吗？'), null)
})
