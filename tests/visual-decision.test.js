import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseVisual, prepareNext } from '../src/visualDecision.js'
import { publishScene } from '../src/composition.js'
import { textCanvas } from '../src/launch.js'
import { stageView } from '../src/editorial.js'
import { engineRehearsal } from '../src/topicRehearsal.js'
import { publicMap } from '../src/publicMap.js'
import { roundtable } from '../src/roundtable.js'

const from = (...rows) => ({
  outline: [],
  records: rows.map((r) => (typeof r === 'string' ? { text: r } : r)),
})
const time = '以前光是出第一轮草图就要两小时。这次，三十分钟就够了。'
const lead = '接下来，我给大家介绍一下我们在海上风电方面的三个突破。'
const details = ['第一，叶片轻量化。', '第二，降低运维成本。', '第三，提高发电效率。']

test('timing competes with question/answer, text and map on the same scale, with a public-safe result', () => {
  const s = from({ text: '上次出图要多久？', speaker: '主持人' }, { text: time, speaker: '听众乙' })
  const d = chooseVisual(s, { mode: 'interview' })
  assert.equal(d.winner.kind, 'bars')
  assert.equal(d.winner.card.answerChart, true)
  assert.deepEqual(
    d.winner.card.bars.map((b) => b.width),
    [100, 25],
  )
  assert.deepEqual(d.winner.card.indices, [0, 1])
  for (const kind of ['quote', 'pair', 'map', 'hold'])
    assert.ok(d.ranked.some((c) => c.kind === kind && c.score < d.winner.score))
  for (const c of d.ranked) {
    assert.equal(
      Object.values(c.scores).reduce((a, b) => a + b, 0),
      c.score,
    )
    assert.ok(c.score > 0 && c.score <= 100 && c.reason)
  }
  const scene = publishScene(d.winner.card, 'ink', false)
  assert.doesNotMatch(JSON.stringify(scene), /主持人|听众乙|indices|scores|reason/)
  assert.equal(scene.label, '上次出图要多久？')
})
test('single turns receive relation and series cards when the input supports them', () => {
  for (const [text, kind] of [
    ['因为下雨，所以改在室内举行。', 'cause'],
    ['先清场，再关灯，最后锁门。', 'steps'],
    ['时间表：18:30 开门，20:00 散场。', 'timeline'],
    ['过去现场登记，现在手机预约。', 'contrast'],
    ['客流，周一10人，周二8人，周三22人。', 'bars'],
    ['下一次在哪里见面？', 'question'],
  ])
    assert.equal(chooseVisual(from(text)).winner.kind, kind, text)
  const debate = roundtable('debate')
  assert.equal(chooseVisual({ ...debate, records: debate.records.slice(0, 3) }).winner.kind, 'debate')
  assert.equal(
    chooseVisual(from('以前两小时，现在半天。')).ranked.some((c) => c.kind === 'bars'),
    false,
  )
  assert.equal(
    chooseVisual(from('以前两小时，这次30元。')).ranked.some((c) => c.kind === 'bars'),
    false,
  )
})
test('partial, private, speculative, disputed and self-answered turns cannot trigger automatic claims', () => {
  for (const row of [
    { text: time, partial: true },
    { text: time, final: false },
    { text: time, speakerReview: true },
    '这句不要公开，' + time,
    '以前出图两小时，这次可能三十分钟。',
    '更正，刚才用时说错了。',
    '嗯。',
  ]) {
    assert.equal(chooseVisual(from(row)).winner.kind, 'hold')
  }
  assert.equal(chooseVisual(from('要停吗？不行，还需要继续。')).winner.kind, 'map')
  assert.equal(
    chooseVisual(from('当时是什么情况？我来说吧。', '今天还有活动。')).ranked.some((c) => c.kind === 'pair'),
    false,
  )
  const privateQuestion = chooseVisual(from('别上屏，出图要多久？', time))
  assert.equal(privateQuestion.winner.kind, 'bars')
  assert.deepEqual(privateQuestion.winner.card.indices, [1])
  assert.doesNotMatch(JSON.stringify(privateQuestion.winner), /别上屏/)
  assert.equal(chooseVisual({ ...from(time), needsReview: true }).blocked, true)
})
test('five separated concepts are left in place and the guide always follows the latest explicit relation', () => {
  const rows = [3, 4, 5, 6].map((i) => chooseVisual(stageView(engineRehearsal(i))))
  for (const d of rows) assert.equal(d.winner.kind, 'map')
  assert.match(rows[0].winner.reason, /一次/)
  assert.match(rows[1].winner.reason, /保留原层级/)
  assert.match(rows[2].winner.reason, /散场时间、末班车、出口照明/)
  assert.match(rows[3].winner.reason, /饮水点/)
  assert.equal(chooseVisual(stageView(engineRehearsal(9))).winner.kind, 'bars')
})
test('a forecast reserves only private slots, does not generate, and completes from exact numbered utterances', async () => {
  for (let n = 0; n <= 3; n++) {
    let calls = 0
    const input = await textCanvas(
      { text: [lead, ...details.slice(0, n)].join('\n'), writer: n ? 'excerpt' : 'deepseek' },
      async () => {
        calls++
        throw Error('unexpected')
      },
    )
    assert.equal(calls, 0)
    const stage = stageView({ ...input, artLimit: 3 })
    const d = chooseVisual(stage)
    assert.equal(d.prep.subject, '海上风电')
    assert.equal(d.prep.filled, n)
    assert.equal(d.prep.slots.filter((s) => !s.text).length, 3 - n)
    if (n < 3) {
      assert.equal(stage.artPlan?.next, n === 0 ? undefined : null)
      assert.equal(d.winner.kind, 'hold')
    } else {
      assert.equal(d.winner.kind, 'points')
      assert.deepEqual(d.winner.card.points, ['叶片轻量化', '降低运维成本', '提高发电效率'])
      assert.deepEqual(d.winner.card.indices, [0, 1, 2, 3])
    }
    assert.doesNotMatch(JSON.stringify(publicMap(stage, true)), /三个突破|待讲述|preparation|slots/)
    assert.equal(input.outline.length, n ? 1 : 0)
  }
  assert.equal(prepareNext(from(lead, details[1])), undefined)
  assert.equal(prepareNext(from(lead, '先说另一件事情。')), undefined)
  assert.equal(prepareNext(from(lead, details[0], { text: details[1], partial: true })), undefined)
  assert.equal(prepareNext(from('我们要不要接下来讲三个问题？')), undefined)
})
test('preparation searches the session library locally, manual opt-out stops lookup', () => {
  const asset = { caption: '风场', tags: ['海上风电'], src: 'data:image/webp;base64,abc' }
  const live = { ...from(lead), library: [asset] }
  assert.equal(prepareNext(live).asset, asset)
  assert.equal(prepareNext({ ...live, autoArt: false }).asset, undefined)
  const view = { ...from('我们参观了海上风电项目。'), library: [asset] }
  assert.equal(chooseVisual(view).winner.card.img, asset.src)
  assert.equal(
    chooseVisual({ ...view, autoArt: false }).ranked.some((c) => c.card?.img),
    false,
  )
})

test('a clear subject outranks an introductory gesture even after a portrait, and keeps the original words', () => {
  for (const [text, caption] of [
    ['我来介绍实验室的显微镜。', '实验与观察'],
    ['我观察到树苗发芽了。', '双手与新芽'],
    ['我们试着做了一杯咖啡。', '一杯咖啡'],
  ]) {
    const live = stageView({
      ...from('我特别开心。', text),
      outline: [{ label: '现场', points: [text] }],
      sources: { 现场: [1] },
    })
    assert.equal(live.photos.现场.caption, caption)
    for (const current of ['map', 'quote']) {
      const decision = chooseVisual(live, { current })
      assert.equal(decision.winner.kind, 'illustration', text + current)
      assert.equal(decision.winner.card.img, live.photos.现场.src)
      assert.equal(decision.winner.card.text, text)
      const original = decision.ranked.find((item) => item.kind === 'quote').card
      assert.equal(original.text, text)
      assert.equal(original.mood, undefined)
    }
  }
})

test('the live guide preserves emotion, declines weak illustrations and respects manual choices', () => {
  for (const [live, mood] of [
    [from('我在实验室特别开心。'), 'happy'],
    [from('我来介绍这台机器人的构造。'), 'explain'],
    [from('我来介绍今天的讨论流程。'), 'explain'],
    [{ ...from('我来介绍实验室。'), autoArt: false }, 'explain'],
  ]) {
    const decision = chooseVisual(live)
    assert.equal(decision.winner.card.mood, mood)
    assert.equal(
      decision.ranked.some((item) => item.kind === 'illustration'),
      false,
    )
  }
  const text = '我来介绍实验室。'
  const manual = { ...from(text), outline: [{ label: '现场', points: [text] }], sources: { 现场: [0] } }
  const removed = chooseVisual({ ...manual, photos: { 现场: null } })
  assert.equal(
    removed.ranked.some((item) => item.card?.img || item.card?.mood),
    false,
  )
  const assigned = chooseVisual({ ...manual, photos: { 现场: { src: 'local-image' } } })
  assert.equal(assigned.winner.card.img, 'local-image')
})

test('a spoken correction or unresolved figure vetoes the whole comparison, even in the next turn', () => {
  const first = '以前两小时，这次三十分钟。'
  for (const correction of [
    '啊不，四十分钟。',
    '刚刚算错了。',
    '这个数字还没核实。',
    '数据还没确认。',
    '这些数据作废。',
    '这个时间不对。',
    '这不是最终数字。',
    '我们还在核对。',
  ]) {
    for (const live of [from(first + correction), from(first, correction)]) {
      const decision = chooseVisual(live, { current: 'bars' })
      assert.equal(decision.blocked, true, correction)
      assert.deepEqual(
        decision.ranked.map((c) => c.kind),
        ['hold'],
      )
    }
  }
  const corrected = chooseVisual(from(first, '这些数据作废。', '以前两小时，这次四十分钟。'))
  assert.equal(corrected.winner.kind, 'bars')
  assert.equal(corrected.winner.card.bars[1].count, '四十')
  assert.deepEqual(corrected.winner.card.indices, [2])
  const negative = chooseVisual(from('因为下雨，所以不再开放。'))
  assert.equal(negative.winner.kind, 'cause')
  assert.equal(negative.winner.card.items[1].text, '不再开放')
})

test('spoken questions without question marks cannot be promoted to factual charts or relations', () => {
  for (const text of [
    '以前两小时，现在三十分钟吗。',
    '为什么过去两小时，现在只要三十分钟。',
    '以前两小时，现在三十分钟，对吧。',
    '因为下雨，所以改在室内举行吗。',
    '方案一是开放平台，方案二是封闭平台，你选哪个。',
  ]) {
    const decision = chooseVisual(from({ text, speaker: '小舟', at: '03:21' }), { mode: 'interview' })
    assert.equal(decision.winner.kind, 'question', text)
    assert.equal(decision.winner.card.text, text)
    assert.equal(decision.winner.card.speaker, '小舟')
    assert.equal(decision.winner.card.at, '03:21')
    assert.deepEqual(
      decision.ranked.map((c) => c.kind),
      ['question', 'map', 'hold'],
    )
  }
  const answer = chooseVisual(from('必须延期吗？没有，按原计划执行。'))
  assert.equal(answer.winner.kind, 'map')
})

test('an explicit change of topic breaks a question link but keeps independently supported figures', () => {
  const question = { speaker: '甲', text: '会议要多久？' }
  const turn = { speaker: '乙', text: '换个话题，出图以前两小时，这次三十分钟。' }
  const decision = chooseVisual(from(question, turn), { mode: 'interview' })
  assert.equal(decision.winner.kind, 'bars')
  assert.equal(decision.winner.card.label, '用时对比')
  assert.deepEqual(decision.winner.card.indices, [1])
  assert.doesNotMatch(JSON.stringify(decision.ranked), /会议要多久/)
  for (const text of ['先不回答这个问题。', '这个问题先跳过，先说说别的。', '换个话题，晚上我去吃饭。']) {
    const next = chooseVisual(from(question, { speaker: '乙', text }), { mode: 'interview' })
    assert.ok(!next.ranked.some((c) => c.kind === 'pair'), text)
  }
})

test('a yes-or-no debate motion is not a veto, but a request to withhold material still is', () => {
  const title = '辩题：学生要不要用手机？'
  const pro = '正方：可以帮助学习。'
  const con = '反方：上课时容易分心。'
  const decision = chooseVisual(from(title, pro, con))
  assert.equal(decision.winner.kind, 'debate')
  assert.equal(decision.winner.card.label, '学生要不要用手机？')
  assert.deepEqual(decision.winner.card.indices, [0, 1, 2])
  for (const text of ['不要上屏。', '这句话要不要上屏？', '先不要讨论这个话题。']) {
    assert.equal(chooseVisual(from(text)).blocked, true)
  }
})
