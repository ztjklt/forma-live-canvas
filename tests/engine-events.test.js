import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createJournal } from '../src/engine/events.js'
import { createShadow, shadowEnabled } from '../src/engine/adapters.js'
import { correctionPatch } from '../src/corrections.js'

const meeting = 'unit-a'
const event = (id, text, revision = 1, kind = 'final') => ({
  sessionId: meeting,
  eventId: id + '@' + revision,
  sourceId: id,
  text,
  revision,
  kind,
})

test('T04 · duplicate, conflicting, late and foreign input never overwrites a final', () => {
  const j = createJournal(meeting)
  const first = event('a', '在场馆安排展板。')
  assert.equal(j.accept(first), 'accepted')
  assert.equal(j.accept(first), 'duplicate')
  assert.equal(j.accept({ ...first, text: '完全不同的内容' }), 'conflict')
  assert.equal(j.accept({ ...first, sessionId: 'elsewhere' }), 'invalid')
  const work = j.ticket(['a'])
  j.accept(event('b', first.text))
  assert.equal(j.rows.length, 2)
  assert.ok(j.valid(work))
  j.accept(event('a', '改到室外。', 2, 'replace'))
  assert.ok(!j.valid(work))
  assert.equal(j.accept({ ...first, eventId: 'retry' }), 'stale')
  j.accept(event('a', '', 3, 'withdraw'))
  assert.equal(j.read('a'), undefined)
  assert.equal(j.accept(first), 'duplicate')
  assert.equal(j.rows.length, 1)
})

test('T04 · a split, correction, and undo preserve unaffected identities and invalidate stale tickets', () => {
  const a = createShadow(meeting, () => 0)
  const records = [
    { speaker: '甲', text: '场馆里布置展板。录音继续。' },
    { speaker: '乙', text: '还有停车场。' },
  ]
  const session = { records, outline: [], sources: {}, writer: 'deepseek' }
  a.sync(records)
  const prior = a.batch([1])
  const split = correctionPatch(session, {
    index: 0,
    speaker: '甲',
    text: '场馆里布置展板。',
    nextSpeaker: '丙',
    second: '录音继续。',
  })
  a.sync(split.records, [], { split: 0 })
  assert.deepEqual(a.idsFor([0, 1, 2]), ['r1', 'r3', 'r2'])
  assert.equal(a.mark('decision', prior), false)
  assert.equal(a.current('r1').revision, 2)
  assert.equal(a.current('r2').revision, 1)
  a.sync(records)
  assert.deepEqual(a.idsFor([0, 1]), ['r1', 'r2'])
  assert.equal(a.current('r1').text, records[0].text)
  assert.equal(a.current('r1').revision, 3)
  assert.equal(a.current('r3'), undefined)
  a.sync(records)
  assert.equal(a.current('r1').revision, 3)
})

test('Draft, excluded text and names never enter the export or become return evidence', () => {
  const a = createShadow(meeting, () => 10)
  a.record({ id: 1, text: '临时识别', event: 'draft' })
  assert.equal(a.current('r1'), undefined)
  a.record({ id: 1, text: '保密，接下来讨论研发细节', speaker: '测试人' })
  a.record({ id: 2, text: '研发细节', speakerReview: 'short' })
  a.record({ id: 3, text: '回到研发细节。' })
  assert.equal(a.current('r1').text, '')
  assert.equal(a.current('r2').text, '')
  assert.equal(a.current('r3').decision.action, 'review')
  assert.doesNotMatch(JSON.stringify(a.report()), /研发细节|测试人|临时识别|unit-a/)
  assert.equal(shadowEnabled(''), false)
  assert.equal(shadowEnabled('?engine=on'), false)
  assert.equal(shadowEnabled('?engine=shadow'), true)
})

test('Only pending, current revisions can receive a single paint receipt', () => {
  const a = createShadow(meeting, () => 0)
  a.sync([{ text: '一句完整的记录' }])
  assert.equal(a.publish(), undefined)
  a.mark('commit', a.batch([0]), 23)
  const first = a.publish()
  a.sync([{ text: '改正一处文字' }])
  a.painted(first)
  a.mark('commit', a.batch([0]), 100)
  const second = a.publish()
  a.painted(second)
  a.painted(second)
  assert.equal(a.report().trace.filter((t) => t.kind === 'paintAck').length, 1)
})

test('短句提示有独立的大屏首帧回执，只记数字且只计一次', () => {
  const a = createShadow(meeting, () => 42)
  a.phrase({ action: 'prepare', key: 6, text: '不允许进入计时日志' })
  a.publish('first', 6)
  a.painted('first')
  a.painted('first')
  const report = a.report()
  assert.deepEqual(
    report.trace.map((t) => t.kind),
    ['clause-prepare', 'clause-published', 'clause-projected'],
  )
  assert.doesNotMatch(JSON.stringify(report), /不允许进入|first/)
})
