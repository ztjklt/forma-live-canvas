import test from 'node:test'
import assert from 'node:assert/strict'
import { roundtable } from '../src/roundtable.js'
import { stageView } from '../src/editorial.js'
import {
  cueList,
  findCorrections,
  cueKey,
  sceneModes,
  safeHistory,
  sourcesFor,
  snapshot,
} from '../src/playbook.js'
import { cardName, chartForm, publishScene } from '../src/composition.js'
import { storyFor } from '../src/story.js'
import { focusActivity, recentFocus } from '../src/emphasis.js'

function compose(live, mode = 'auto', stars = [], rules = []) {
  return storyFor(
    cueList(live.records, live, true, rules, mode).deck,
    live,
    mode,
    stars,
    findCorrections(live.records),
  )
}
test('All five rehearsal programs use final turns at most once and route cover rows to real pages', () => {
  const wanted = {
    talk: 'illustration',
    interview: 'pair',
    debate: 'debate',
    brainstorm: 'brainstorm',
    auto: 'debate',
  }
  for (const mode of Object.keys(sceneModes)) {
    const live = stageView(roundtable(mode))
    const route = compose(live, mode)
    assert.equal(route[0].kind, 'atlas')
    assert.ok(route.slice(1).some((c) => c.kind === wanted[mode]))
    const order = route.slice(1).flatMap((c) => sourcesFor(c, live))
    assert.equal(new Set(order).size, order.length)
    assert.ok(!order.includes(8) && !order.includes(9))
    for (const item of route[0].items) assert.equal(item.tag, cardName(route[item.slide]))
    if (mode === 'interview') assert.equal(route.filter((c) => c.kind === 'pair').length, 4)
  }
})
test('A public chapter opener omits the private cover URL, jump targets, names and record metadata', () => {
  const live = roundtable('interview')
  live.cover = 'https://private.invalid/asset'
  live.autoArt = false
  const cover = compose(live, 'interview')[0]
  const scene = publishScene(cover, 'sketch', false)
  assert.doesNotMatch(
    JSON.stringify(scene),
    /https|asset|主持人|许言|周宁|slide|indices|records|speaker|at":/,
  )
  const [shot] = safeHistory([snapshot(scene, cover, live, live.records)])
  assert.deepEqual(shot.scene, scene)
})
test('Unfinished, corrected, off-record and speaker-review rows never enter the shortlist', () => {
  const records = [
    { text: '预算一百万元。' },
    { text: '口误，十万元。' },
    { text: '我还没说完', final: false },
    { text: '不要上屏的事' },
    { text: '姓名还在确认', speakerReview: true },
    { text: '确定的事' },
  ]
  const live = { records, outline: [{ label: '草案', points: ['待确认'] }], sources: { 草案: [2] } }
  const cards = compose(live)
  assert.deepEqual(
    cards.map((c) => c.text),
    ['确定的事'],
  )
})
test('A long session selects both ends, respects a late star and restores chronological order', () => {
  const records = Array.from({ length: 180 }, (_, i) => ({ text: '当天的记录 ' + i }))
  const live = { records, outline: [] }
  const body = compose(live).filter((c) => c.kind !== 'atlas')
  assert.equal(body.length, 8)
  assert.equal(body[0].id, 'r0')
  assert.equal(body.at(-1).id, 'r179')
  const star = cueList(records, live, true, []).deck[160]
  const final = compose(live, 'auto', [cueKey(star)])
    .filter((c) => c.kind !== 'atlas')
    .map((c) => c.indices[0])
  assert.ok(final.includes(160))
  assert.deepEqual(
    final,
    [...final].sort((a, b) => a - b),
  )
})
test('Charts retain exact sample units through history and partial percentages do not form a whole', () => {
  const live = roundtable('talk')
  const cards = compose(live, 'talk').filter((c) => c.kind === 'bars')
  assert.deepEqual(cards.map(chartForm), ['line', 'ring'])
  for (const c of cards) {
    const frame = publishScene(c, 'night', false)
    const [shot] = safeHistory([snapshot(frame, c, live, live.records)])
    assert.equal(chartForm(shot.scene), chartForm(c))
    assert.deepEqual(shot.scene.bars, c.bars)
  }
  cards[1].bars[1].count--
  assert.equal(chartForm(cards[1]), 'bars')
  cards[0].bars.reverse()
  assert.equal(chartForm(cards[0]), 'bars')
})
test('Mention bins use each final turn once and never share the alias list', () => {
  const rules = [{ label: '票价', aliases: ['车费'] }]
  const rows = ['车费和票价', '走路', '车费', '票价', '反对上调车费'].map((text) => ({ text }))
  rows.splice(1, 0, { text: '车费', partial: true })
  const outline = [{ label: '票价', points: ['讨论价格'] }]
  const live = stageView({ records: rows, outline }, true, rules)
  const card = cueList(rows, live, true, rules).all[0]
  assert.deepEqual(card.bins, [1, 0, 1, 1, 1])
  const frame = publishScene(card, 'night', false)
  assert.deepEqual(frame.bins, card.bins)
  assert.doesNotMatch(JSON.stringify(frame), /车费|反对|走路|aliases/)
  assert.equal(publishScene({ ...card, bins: [9, 9] }, 'night').bins, undefined)
  assert.equal(focusActivity([{ ...card, bins: undefined, count: 8 }], rows, rules)[0].bins, undefined)
  const recent = recentFocus(outline, [...Array(41).fill({ text: '票价' }), ...rows], rules)
  assert.equal(recent.cards[0].bins.length, 16)
  assert.equal(
    recent.cards[0].bins.reduce((a, b) => a + b, 0),
    19,
  )
})

test('Legacy excerpt bylines and ambiguous batches never label a verbatim turn or brainstorm group', () => {
  const live = {
    title: '本次访谈',
    records: [
      { speaker: '张三', text: '西门增加照明。' },
      { speaker: '李四', text: '东门增加长椅。' },
    ],
    outline: [
      { label: '张三·1', points: ['照明'] },
      { label: '李四·2', points: ['长椅'] },
    ],
    sources: { '张三·1': [0], '李四·2': [1] },
  }
  const route = compose(live, 'interview')
  assert.equal(route[0].kind, 'atlas')
  for (const c of route) assert.doesNotMatch(JSON.stringify(publishScene(c, 'clean', false)), /张三|李四/)
  live.outline = [
    { label: '主题甲', points: ['灯'] },
    { label: '主题乙', points: ['椅子'] },
  ]
  live.sources = { 主题甲: [0, 1], 主题乙: [0, 1] }
  const cues = cueList(live.records, live, true, []).deck.filter((c) => c.indices)
  const cards = storyFor(cues, live, 'brainstorm', [], findCorrections(live.records))
  assert.doesNotMatch(JSON.stringify(cards), /主题甲|主题乙|brainstorm/)
})
