import test from 'node:test'
import assert from 'node:assert/strict'
import { deskData } from '../src/sessions.js'
import { recentFocus, focusCards, repeatedTopics } from '../src/emphasis.js'
import { reportSource } from '../src/ai.js'
import { liveMarkdown } from '../src/live.js'
import { textCanvas, pastedExcerpts } from '../src/launch.js'
import { publishScene, arrange } from '../src/composition.js'

test('The private desk persists only notes and text submissions, never connection or preview state', () => {
  const desk = deskData({
    notes: '私有备注',
    ideas: [{ id: '1', text: '私有想法', shown: true, token: 'token' }, null],
    qr: 'session',
    draft: '敏感信息',
  })
  assert.deepEqual(desk, { notes: '私有备注', ideas: [{ id: '1', text: '私有想法', shown: true }] })
  assert.deepEqual(deskData(), { notes: '', ideas: [] })
  const doc = { desk, title: '工作日', records: [{ text: '公交' }], outline: [] }
  assert.doesNotMatch(JSON.stringify(reportSource(doc)) + liveMarkdown(doc), /私有/)
  assert.deepEqual(publishScene({ ...desk.ideas[0], ...desk, kind: 'idea', source: '观众投稿' }, 'studio'), {
    text: '私有想法',
    kind: 'idea',
    source: '观众投稿',
    theme: 'studio',
  })
})

test('Pasted interviews isolate clock, name and spoken content, including during corrections', async () => {
  const text =
    '00:10 许言：夜里好走吗？\n50:15 林舟：照明先保留。\n51:02 许言：照明谁来管？\n52:10 林舟：照明我们负责。'
  const { records, outline } = await textCanvas({ text, writer: 'excerpt' })
  assert.deepEqual(records[1], { at: '50:15', speaker: '林舟', text: '照明先保留。' })
  assert.doesNotMatch(JSON.stringify(outline), /许言|林舟|50:15|"50"/)
  const cards = arrange(records, outline).map((c) => publishScene(c, 'studio', false))
  assert.doesNotMatch(JSON.stringify(cards), /许言|林舟/)
  assert.ok(outline[0].points.includes('照明谁来管？'))
  records[1].text = '照明改为暖光。'
  const fixed = pastedExcerpts(records)
  assert.match(JSON.stringify(fixed.outline), /照明改为暖光/)
  assert.doesNotMatch(JSON.stringify(fixed.outline), /先保留|林舟/)
})

test('A 52 minute meeting can change focus without changing all-time counts or reviving old claims', () => {
  const outline = [
    { label: '末班车', points: ['末班车推迟'] },
    { label: '照明', points: ['照明全部关闭', '照明先保留', '照明再议'] },
  ]
  const rows = ['00:01', '00:15', '01:10', '01:15'].map((at) => ({ at, text: '末班车推迟' }))
  rows.push(
    { at: '03:01', text: '照明全部关闭。' },
    { at: '42:00', text: '照明先保留。', speaker: '许言' },
    { at: '51:40', text: '我不同意照明全部关闭。', speaker: '陈晨' },
    { at: '52:00', text: '照明再议。', speaker: '陈晨' },
    { at: '01:10:00', text: '末班车', partial: true },
  )
  const all = focusCards(outline, repeatedTopics(outline, rows))
  assert.equal(all[0].label, '末班车')
  const { scope, cards } = recentFocus(outline, rows)
  assert.equal(scope, '近 10 分钟')
  assert.equal(cards.length, 1)
  assert.equal(cards[0].label, '照明')
  assert.equal(cards[0].count, 3)
  assert.deepEqual(cards[0].points, ['照明先保留', '照明再议'])
  assert.equal(publishScene(cards[0], 'studio').scope, scope)
  rows.push({ at: '01:02:01', text: '换个话题' })
  assert.deepEqual(recentFocus(outline, rows).cards, [])
})

test('Short, untimed or unordered sessions never claim an invented time window', () => {
  const outline = [{ label: '照明', points: ['照明不变'] }]
  const rows = Array.from({ length: 21 }, () => ({ text: '照明不变' }))
  assert.equal(recentFocus(outline, rows.slice(0, 20)), null)
  assert.equal(recentFocus(outline, rows).scope, '近 20 段')
  assert.equal(recentFocus(outline, rows).cards[0].count, 20)
  assert.equal(
    recentFocus(
      outline,
      rows.map((r, i) => ({ ...r, at: i ? '01:00' : '58:00' })),
    ).scope,
    '近 20 段',
  )
})
