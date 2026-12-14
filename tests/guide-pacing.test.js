import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseVisual } from '../src/visualDecision.js'
import { nextScene, readingTime, validScene } from '../src/guidePacing.js'
import { isBackchannel } from '../src/speechRhythm.js'
import { conversationRehearsal, conversation } from '../src/topicRehearsal.js'
import { stageView } from '../src/editorial.js'
import { publishScene } from '../src/composition.js'

const prompt = { speaker: '甲', text: '上次出图要多久？', start: 4, end: 6 }
const pause = { speaker: '乙', text: '嗯。', start: 7 }
const answer = { speaker: '乙', text: '以前两小时，现在三十分钟。', start: 8 }
const who = { speaker: '乙', text: '我特别开心！' }
const liveFor = (...records) => ({ id: 'stage', records, outline: [] })
function plan(live, now = 0, frame = null, pending = null) {
  const decision = chooseVisual(live, { current: frame?.card?.kind })
  return nextScene({ live, decision, frame, pending, now })
}
const show = (next) => ({ ...next, revision: next.due })

test('a final neutral hesitation can bridge a named Q&A without becoming evidence on screen', () => {
  const live = liveFor(prompt, pause, answer)
  const next = plan(live)
  assert.equal(next.card.kind, 'bars')
  assert.equal(next.card.label, prompt.text)
  assert.deepEqual(next.card.indices, [0, 2])
  assert.deepEqual(
    next.card.bars.map((b) => b.width),
    [100, 25],
  )
  assert.doesNotMatch(JSON.stringify(publishScene(next.card, 'ink', false)), /甲|乙|嗯|indices|due|refs/)
  const edited = liveFor(prompt, { ...pause, text: '先别公开。' }, answer)
  assert.equal(validScene(next, edited, chooseVisual(edited)), false)
  const context = Array.from({ length: 100 }, () => ({ text: '下面开始。' }))
  const full = liveFor(...context, prompt, pause, pause, answer)
  assert.deepEqual(plan(full).card.indices, [100, 103])
  for (const gap of [
    { ...pause, partial: true },
    { ...pause, speakerReview: true },
    { ...pause, final: false },
    { ...pause, speaker: '丙' },
    { ...pause, text: '其实已经定稿了。' },
    { ...pause, text: '没错。' },
    { ...pause, text: '保密。' },
  ])
    assert.deepEqual(plan(liveFor(prompt, gap, answer)).card.indices, [2], JSON.stringify(gap))
  assert.deepEqual(plan(liveFor(prompt, pause, { ...answer, start: 68 })).card.indices, [2])
  assert.deepEqual(plan(liveFor(prompt, pause, { ...answer, speaker: '甲' })).card.indices, [2])
})

test('a hesitation preserves the timer, qualified or disputed speech does not', () => {
  const next = plan(liveFor(answer))
  for (const text of ['嗯嗯，对的。', '对对对！', '好的好的', '知道了。', '是的，请继续。']) {
    const live = liveFor(answer, { text })
    assert.equal(chooseVisual(live).winner.kind, 'hold')
    assert.strictEqual(plan(live, 350, null, next), next)
    assert.equal(plan(live, 700, show(next)), null)
  }
  for (const text of ['对吗？', '嗯，但是明天不行。', '不对！', '好的，预算是十万元。', '对方同意了。'])
    assert.equal(isBackchannel(text), false, text)
  for (const row of [
    { text: '保密。' },
    { text: '数字还没确认。' },
    { ...pause, partial: true },
    { ...pause, final: false },
    { ...pause, speakerReview: true },
  ])
    assert.equal(plan(liveFor(answer, row), 350, null, next), null)
  assert.equal(plan(liveFor(answer, { text: '刚才说错了。' }, pause), 350, null, next), null)
  assert.equal(plan(liveFor({ ...answer, text: '刚才是口误。' }, pause), 350, null, next), null)
  assert.equal(plan({ ...liveFor(answer, pause), id: 'other' }, 350, null, next), null)
})

test('repeating a scene does not replay the entrance, but numbers and attribution matter', () => {
  const frame = show(plan(liveFor(who)))
  assert.equal(plan(liveFor(who, { ...who, text: '我特别开心。', at: '01:10' }), 10000, frame), null)
  assert.equal(plan(liveFor(who, { ...who, speaker: '丙' }), 10000, frame).card.speaker, '丙')
  const chart = show(plan(liveFor(answer)))
  assert.equal(plan(liveFor(answer, { ...answer, at: '01:30' }), 6000, chart), null)
  const revised = plan(liveFor(answer, { ...answer, text: '以前两小时，现在四十分钟。' }), 6000, chart)
  assert.equal(revised.card.bars[1].count, '四十')
})

test('reading time grows with content, newer cues replace pending ones and a return has priority', () => {
  const frame = show(plan(liveFor(answer)))
  assert.equal(frame.revision, 650)
  assert.equal(readingTime(frame.card), 4400)
  assert.ok(
    readingTime({ kind: 'quote', text: '非常开心' }) < readingTime({ kind: 'quote', text: '很'.repeat(43) }),
  )
  const first = plan(liveFor(answer, who), 1200, frame)
  assert.equal(first.due, 5050)
  const last = plan(liveFor(answer, who, { text: '先检查设备，再调试灯光，最后开门。' }), 2500, frame, first)
  assert.equal(last.card.kind, 'steps')
  assert.equal(last.due, 5050)
  const repeat = plan(liveFor(answer, who, { text: '先检查设备，再调试灯光，最后开门。' }), 4900, frame, last)
  assert.equal(repeat.due, 5050)
  const live = stageView({ ...conversationRehearsal(9), id: 'stage' })
  const old = show(plan(stageView({ ...conversationRehearsal(8), id: 'stage' })))
  assert.ok(validScene(old, live, chooseVisual(live)))
  const back = plan(live, 1200, old, first)
  assert.equal(back.card, undefined)
  assert.equal(back.due, 1580)
  assert.equal(live.outline[live.structure.revisit.topic].label, '饮水点')
  assert.equal(plan(live, 1800, show(back)), null)
})

test('the same question stays visible when the complete answer arrives quickly', () => {
  const q = show(plan(liveFor(prompt)))
  const chart = plan(liveFor(prompt, pause, answer), 1000, q)
  assert.equal(chart.due - q.revision, 1500)
  assert.equal(chart.card.label, q.card.text)
  const pair = plan(liveFor(prompt, pause, { speaker: '乙', text: '每次总共要花四天。' }), 1000, q)
  assert.equal(pair.card.kind, 'pair')
  assert.equal(pair.card.question, q.card.text)
})

test('the rehearsal runs through the actual selector and timer without a repeat entrance', () => {
  let now = 0,
    frame = null,
    pending = null
  const shown = []
  for (const [step, [gap]] of conversation.entries()) {
    const live = stageView(conversationRehearsal(step))
    const decision = chooseVisual(live, { current: frame?.card?.kind })
    if (frame) assert.ok(validScene(frame, live, decision))
    pending = nextScene({ live, decision, frame, pending, now })
    if (pending && (!gap || pending.due <= now + gap)) {
      frame = show(pending)
      shown.push([step, frame.card?.kind || 'map'])
      if (step === 7) assert.match(frame.card.img, /coffee/)
      pending = null
    }
    now += gap
  }
  assert.deepEqual(shown, [
    [1, 'question'],
    [3, 'bars'],
    [5, 'quote'],
    [7, 'illustration'],
    [8, 'steps'],
    [9, 'map'],
  ])
})

test('a trailing discourse particle does not turn a statement into an interview question', () => {
  for (const text of ['但是呢。', '我们还在排练呢。', '我正喝咖啡呢。'])
    assert.notEqual(chooseVisual(liveFor({ text })).winner.kind, 'question', text)
  for (const text of ['那你呢。', '有多少人呢。'])
    assert.equal(chooseVisual(liveFor({ text })).winner.kind, 'question', text)
})
