import test from 'node:test'
import assert from 'node:assert/strict'
import {
  brainstormSources,
  checkNote,
  brainstormCard,
  brainstormFrame,
  pollIdeas,
} from '../src/brainstorm.js'

const records = [
  { text: '先不公开', partial: true },
  { text: '00:26 许言：沿岸保留安静区，晚间不要外放。' },
  { text: '晚间增加一班车。', speaker: '陈晨' },
  { text: '未定稿', final: false },
]
const ideas = [{ id: 'audience-id', text: '旧仓库改为书房', shown: false, notes: '不要展示' }]
const src = brainstormSources(records, ideas)
const select = (i, extra = {}) => checkNote(src, { ...src[i], original: src[i].text, ...extra })
test('Selection requires two to six distinct, explicit picks from finalized sources', () => {
  assert.deepEqual(
    src.map((s) => s.index),
    [1, 2, undefined],
  )
  assert.equal(brainstormCard('', []), null)
  assert.equal(brainstormCard('', [select(0)]), null)
  assert.equal(brainstormCard('', [select(0), select(0)]), null)
  assert.equal(
    brainstormCard(
      '',
      Array.from({ length: 7 }, (_, i) => ({ ...select(1), key: 'r' + i })),
    ),
    null,
  )
  const card = brainstormCard('夜间开放', [
    select(0, { group: '休息' }),
    select(2),
    select(1, { group: '休息' }),
  ])
  assert.deepEqual(card.indices, [1, 2])
  assert.deepEqual(
    card.items.map((i) => i.group),
    ['休息', '休息', '未分类'],
  )
})
test('A corrected statement, edited attribution, removed submission or rewritten excerpt must be picked again', () => {
  const original = { ...src[0], original: src[0].text }
  assert.ok(checkNote([{ ...src[0], speaker: '张先生' }], original).error)
  assert.ok(checkNote([{ ...src[0], text: '更正' }], original).error)
  assert.ok(checkNote([], { ...src[2], original: src[2].text }).error)
  assert.ok(select(0, { text: '晚间外放' }).error)
  assert.ok(select(0, { text: ' ' }).error)
  assert.equal(select(0, { text: '晚间不要外放' }).text, '晚间不要外放')
})
test('Public frames contain only visible excerpts, with opt-out attribution, and can be replayed safely', () => {
  const card = brainstormCard('开放问题', [select(0, { text: '晚间不要外放' }), select(2)])
  card.notes = '私有备注'
  card.items[1].private = '私有字段'
  const frame = brainstormFrame(card, false)
  assert.doesNotMatch(
    JSON.stringify(frame),
    /私有|先不公开|许言|陈晨|沿岸|audience-id|indices|speaker|未定稿|notes/,
  )
  assert.equal(frame.items[1].audience, true)
  assert.equal(frame.items[0].at, '00:26')
  assert.deepEqual(brainstormFrame(frame), frame)
  assert.equal(brainstormFrame(card).items[0].speaker, '许言')
})
test('Poll candidates only use selected excerpts and never duplicate submissions', () => {
  assert.deepEqual(pollIdeas([select(0, { text: '晚间不要外放' }), select(2), select(1), select(1)], ideas), [
    '晚间不要外放',
    '晚间增加一班车。',
  ])
  assert.deepEqual(pollIdeas([select(1)], [{ text: '晚间增加一班车。' }]), [])
})
