import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cueList,
  programFor,
  findCorrections,
  reviewFor,
  defaultPreview,
  snapshot,
  safeHistory,
  isOutdated,
  cueMatches,
  cueKey,
} from '../src/playbook.js'
import { roundtable } from '../src/roundtable.js'
import { publicMap } from '../src/publicMap.js'
import { publishScene } from '../src/composition.js'
import { deskData } from '../src/sessions.js'
import { tunedTopics, focusCards } from '../src/emphasis.js'
import { stageView } from '../src/editorial.js'
import { appendExcerpt } from '../src/corrections.js'

test('Scene priorities preserve the full deck and work when speech arrives after the desk opens', () => {
  const live = stageView(roundtable())
  const { deck } = cueList(live.records, live, true)
  assert.equal(new Set(deck.map((c) => c.id)).size, deck.length)
  for (const [mode, kind] of Object.entries({
    interview: 'pair',
    debate: 'debate',
    talk: 'steps',
    brainstorm: 'focus',
  })) {
    const order = programFor(deck, mode)
    assert.equal(defaultPreview([], mode), 0)
    assert.equal(order[defaultPreview(order, mode)].kind, kind)
    assert.deepEqual(new Set(order), new Set(deck))
  }
  const records = [
    { speaker: '甲', text: '展览选在哪里？' },
    { speaker: '乙', text: '今年的展览会在滨水步道的陈列馆举办。' },
  ]
  const both = cueList(records, { outline: [] }, true, [], 'interview').deck
  assert.ok(both.some((c) => c.kind === 'illustration'))
  assert.equal(programFor(both, 'interview')[0].kind, 'pair')
})
test('Alert on corrections and unverified speakers but ignore partial corrections', () => {
  const live = roundtable()
  const { deck } = cueList(live.records, live, false)
  const checks = findCorrections(live.records)
  assert.equal(
    findCorrections([...live.records.slice(0, 9), { ...live.records[9], partial: true }]).issues.size,
    0,
  )
  for (const id of ['r8', 'r9'])
    assert.equal(
      reviewFor(
        deck.find((c) => c.id === id),
        live,
        checks,
      ).after,
      9,
    )
  const debate = deck.find((c) => c.kind === 'debate')
  assert.equal(reviewFor(debate, live, checks), null)
  live.speech = 'whisper-speakers'
  live.records[2].speakerReview = 'change'
  assert.equal(reviewFor(debate, live, checks).after, 2)
  assert.equal(reviewFor({ kind: 'poll' }, live, checks), null)
  assert.match(reviewFor({ kind: 'focus' }, { ...live, needsReview: true }, checks).reason, /复核/)
})
test('Per-slide source check detects edits, while unrelated changes and console notes stay private', () => {
  const live = roundtable()
  const cue = cueList(live.records, live, false).deck.find((c) => c.kind === 'debate')
  const shot = snapshot({ ...cue, theme: 'night', notes: '保密' }, cue, live, live.records, 7)
  const [stored] = safeHistory([null, { at: 4, scene: { kind: 'bad' } }, { ...shot, token: '保密' }])
  assert.doesNotMatch(JSON.stringify(stored), /保密|照明预算|sources/)
  assert.equal(stored.scene.theme, 'night')
  assert.equal(isOutdated(stored, live.records), false)
  live.records[4].text = '其他段'
  assert.equal(isOutdated(stored, live.records), false)
  live.records[1].speaker = '新姓名'
  assert.equal(isOutdated(stored, live.records), true)
  assert.doesNotMatch(JSON.stringify(stored.scene), /新姓名/)
})
test('Private gallery searches both sides of a debate and its stars cannot attach to a changed turn', () => {
  const live = roundtable()
  const card = cueList(live.records, live, false).deck.find((c) => c.kind === 'debate')
  assert.equal(cueMatches(card, '反方 噪声 ００:３９'), true)
  assert.equal(cueMatches(card, '照明'), false)
  assert.notEqual(cueKey(card), cueKey({ ...card, items: card.items.slice(1) }))
  assert.deepEqual(deskData({ stars: [12, 12, '秘密', null] }).stars, [12])
})
test('Aliases count distinct final turns, muted topics shrink and pinning never invents a frequency', () => {
  const outline = [
    { label: '短驳', points: ['站点调整'] },
    { label: '预算', points: ['后天确认'] },
  ]
  const records = ['接驳、短驳', '接驳车', '接驳', '短驳'].map((text) => ({ text }))
  records.push({ partial: true, text: '短驳' })
  const rules = [
    { label: '短驳', mode: 'auto', aliases: ['接驳', '接驳车'] },
    { label: '预算', mode: 'pin' },
  ]
  const topics = tunedTopics(outline, records, rules)
  assert.equal(topics.短驳.count, 4)
  assert.equal(topics.预算.count, 0)
  const focus = focusCards(outline, topics)[0]
  assert.equal(focus.label, '预算')
  assert.equal(publishScene(focus, 'studio').pinned, true)
  assert.equal(tunedTopics(outline, records, [{ label: '短驳', mode: 'mute' }]).短驳, undefined)
  assert.equal(tunedTopics(outline, records, rules, true).预算, undefined)
  assert.deepEqual(deskData({ topicRules: rules }).topicRules[0], rules[0])
})
test('The public map, excerpt headings and replay hide structured names, including legacy headings', () => {
  const records = [
    { speaker: '虚构甲', text: '请问展览的地点选在什么地方？' },
    { speaker: '虚构乙', text: '展览将在滨水步道的陈列馆举办。' },
  ]
  let notes = { outline: [], sources: {} }
  records.forEach((r, i) => (notes = appendExcerpt(notes.outline, notes.sources, r, i)))
  const live = stageView({ ...notes, records, title: '展览', autoArt: false }, true, [
    { label: notes.outline[1].label, mode: 'pin' },
  ])
  const map = publicMap(live, true)
  assert.doesNotMatch(JSON.stringify(map), /虚构|speaker|records|sources/)
  assert.equal(map.outline[1].label, '片段 2')
  assert.equal(map.emphasis['片段 2'].term, '片段 2')
  assert.match(JSON.stringify(publicMap(live, false)), /虚构乙/)
  assert.equal(deskData({ hideNames: true }).hideNames, true)
  for (const c of cueList(records, live, true).deck) {
    const scene = publishScene(c, 'studio')
    assert.doesNotMatch(JSON.stringify(publishScene(scene, 'studio', false)), /虚构/)
  }
  const legacy = publishScene(
    { kind: 'points', source: '画布提纲', label: '虚构乙·2', points: ['发言'] },
    'studio',
    false,
  )
  assert.equal(legacy.label, '片段 2')
})
