import test from 'node:test'
import assert from 'node:assert/strict'
import { arrange, chartForm, publishScene } from '../src/composition.js'
import { cueList } from '../src/playbook.js'
import { stageView } from '../src/editorial.js'
import { repeatedTopics } from '../src/emphasis.js'
import { catalogue, portraits } from '../src/inkArt.js'
import { liveMap } from '../src/live.js'
import { publicMap } from '../src/publicMap.js'
import { reactionFor } from '../src/visuals.js'

const rows = (...texts) => texts.map((text) => ({ text }))
const branch = (text) => ({ label: '现场', points: [text] })
const scene = (text) => arrange(rows(text))[0]

test('every portrait family has an explicit spoken cue and several renditions', () => {
  const speech = {
    wow: '哇，没想到这里还有座桥！',
    happy: '今天我特别开心！',
    cheer: '太棒了，终于做到了！',
    relief: '总算松了一口气。',
    confused: '我有点没听懂。',
    worried: '我有点担心。',
    think: '让我想想。',
    bored: '感到无聊时思维自在飘荡',
    idea: '我突然想到一个办法！',
    try: '那我来试一试。',
    observe: '发现了玉琮、玉钺等重要文物',
    explain: '我来解释一下。',
    agree: '我完全同意。',
    thanks: '谢谢大家。',
    stuck: '这里我卡住了。',
    note: '我把这个记了下来。',
  }
  assert.deepEqual(Object.keys(speech).sort(), Object.keys(portraits).sort())
  for (const [mood, text] of Object.entries(speech)) {
    assert.ok(new Set(portraits[mood].slice(1)).size >= 2)
    assert.equal(reactionFor(text), mood, text)
    assert.equal(scene(text).mood, mood, text)
    assert.equal(stageView({ outline: [branch(text)] }).reactions.现场.mood, mood, text)
  }
})

test('questions, denials, wishes, ambiguous replies and serious contexts do not trigger a portrait', () => {
  for (const text of [
    '开心吗？',
    '父母更希望孩子开心成长',
    '我并不开心。',
    '一点也没觉得开心',
    '没想到又出了事故！',
    '我不同意',
    '假如能让大家高兴',
    '我不担心',
    '我们还没想通',
    '这件事可能让我惊讶',
    '未发现文字但王城完整',
    '她在假装开心',
    '开心果适合当零食',
    '太好了，刚才说错了。',
  ]) {
    assert.equal(reactionFor(text), undefined, text)
  }
  const live = { outline: [branch('开心')], sources: { 现场: [0] }, records: rows('我没有那么开心') }
  assert.deepEqual(stageView(live).reactions, {})
  assert.deepEqual(stageView({ ...live, records: rows('开心'), needsReview: true }).reactions, {})
  assert.deepEqual(
    arrange([
      { text: '我很开心', partial: true },
      { text: '谢谢大家', final: false },
    ]),
    [],
  )
})

test('a matched quote retains its citation, mood, and original words without publishing context', () => {
  const text = '听了今天的故事，我真的特别开心！'
  const live = {
    title: '日记',
    outline: [branch(text)],
    records: [{ text, speaker: '小东', at: '03:06' }, { text: '录制前的私密备注' }],
    sources: { 现场: [0, 1] },
  }
  const view = stageView(live)
  const quote = liveMap(view).find((n) => n.kind === 'quote')
  assert.equal(quote.label, text)
  assert.equal(quote.mood, 'happy')
  assert.equal(quote.citation.name, '小东')
  assert.doesNotMatch(JSON.stringify(publicMap(view, true)), /小东|私密备注/)
  assert.equal(publishScene({ ...scene(text), mood: '秘密字段' }, 'ink').mood, undefined)
  assert.deepEqual(stageView(view, true, undefined, false).reactions, {})
  assert.equal(cueList(rows(text), live, true, undefined, 'auto', false).deck[0].mood, undefined)
  assert.equal(publishScene(scene(text), 'ink').mood, 'happy')
})

test('content wins over generic actions, personal reactions win over scenery, manual choices remain intact', () => {
  const text = '我来介绍实验室。'
  const src = catalogue.find((a) => a.id === 'lab').src
  const live = { outline: [branch(text)] }
  assert.equal(scene(text).img, src)
  assert.equal(stageView(live).photos.现场.src, src)
  assert.deepEqual(stageView(live).reactions, {})
  const tentative = stageView({ ...live, sources: { 现场: [0] }, records: [{ text, partial: true }] })
  assert.deepEqual(tentative.photos, {})
  assert.deepEqual(tentative.reactions, {})
  const input = { outline: [branch('在实验室我很开心。')] }
  assert.equal(stageView(input).reactions.现场.mood, 'happy')
  assert.equal(scene(input.outline[0].points[0]).mood, 'happy')
  assert.equal(stageView(input, true, undefined, false).photos.现场.src, src)
  assert.equal(stageView({ ...live, autoArt: false }).reactions.现场.mood, 'explain')
  for (const photo of [null, { src: 'mine' }]) {
    const selected = stageView({ ...input, photos: { 现场: photo } })
    assert.equal(selected.photos.现场, photo)
    assert.deepEqual(selected.reactions, {})
  }
  const library = [{ src: 'user', tags: ['实验室'], caption: '我的实验室' }]
  assert.equal(stageView({ ...live, library }).photos.现场.src, 'user')
  assert.deepEqual(stageView({ ...live, library, autoArt: false }).photos, {})
  assert.equal(
    stageView({ ...live, library, autoArt: false, photos: { 现场: { src: 'user', automatic: true } } }).photos
      .现场,
    undefined,
  )
  assert.deepEqual(
    stageView({ ...live, sources: { 现场: [0] }, records: rows('不要展示实验室。') }).photos,
    {},
  )
})

test('both surfaces use the same chart decision and preserve uncertain or incomplete numbers as text', () => {
  for (const [label, points, form] of [
    ['完成率', ['85%'], 'ring'],
    ['完成率', ['0%'], 'ring'],
    ['实验室人数', ['周一 5人', '周二 8人', '周三 10人'], 'line'],
    ['通勤占比', ['步行 30%', '公交 40%', '骑行 30%'], 'ring'],
    ['实验室人数', ['北京 18人', '上海 10人'], 'bars'],
    ['通勤占比', ['步行 30%', '公交 40%', '骑行 27%'], 'bars'],
    ['实验室人数', ['周一 5人', '周二 8元', '周三 10人'], null],
    ['实验室人数', ['暂定 5人', '上海 8人'], null],
    ['实验室人数', ['北京 5人', '上海 8人', '后来更正过'], null],
    ['通勤占比', ['步行 123%', '骑行 30%'], null],
  ]) {
    const outline = [{ label, points }]
    const view = stageView({ title: label, outline })
    const chart = liveMap(view).find((n) => n.kind === 'chart')
    const [card] = arrange([], outline)
    assert.deepEqual(view.photos, {})
    assert.deepEqual(view.reactions, {})
    assert.equal(chart?.series?.type || (chart?.metrics ? 'bars' : null), form, label)
    assert.equal(card.kind === 'bars' ? chartForm(card) : null, form, label)
    if (!form) assert.deepEqual(card.points, points)
  }
  for (const text of ['完成率：85%。', '完成率85%。', '完成率，85%。']) {
    const frame = publishScene(scene(text), 'ink')
    assert.equal(chartForm(frame), 'ring')
    assert.equal(frame.bars[0].width, 85)
  }
})

test('topic frequency counts final turns, filters filler and does not publish speaker names', () => {
  const outline = [{ label: '想法', points: ['观察力和创造力是科学传播的基础'] }, branch('就是说')]
  const records = [
    { speaker: '甲', text: '就是说，观察力，观察力。' },
    { speaker: '乙', text: '就是说，观察力很重要。' },
    { speaker: '甲', text: '就是说，观察力。' },
    { speaker: '甲', text: '观察力', partial: true },
    { speaker: '乙', text: '观察力', final: false },
  ]
  assert.deepEqual(repeatedTopics(outline, records), { 想法: { term: '观察力', count: 3, level: 2 } })
})

test('only unambiguous manual pictures carry over to the corresponding speaker card', () => {
  const text = '我来介绍实验室。'
  const live = { outline: [branch(text)], sources: { 现场: [0] }, autoArt: false }
  function card(photos, sources = live.sources) {
    return cueList(rows(text), { ...live, photos, sources }, false).deck[0]
  }
  const explicit = { 现场: { src: 'mine' } }
  assert.equal(card(explicit).img, 'mine')
  assert.equal(card({ 现场: null }).mood, undefined)
  assert.equal(card(explicit, { 现场: [0, 1] }).img, undefined)
  assert.equal(card({ 现场: { src: 'old', automatic: true } }).img, undefined)
})
