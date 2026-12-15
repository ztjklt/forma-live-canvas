import { insideFrame, resolveFieldView } from '../src/fieldCamera.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { interpret } from '../src/engine/discourse.js'
import { comparePaths, loadEvents, archive, items, owner } from '../scripts/field-preview/replay-events.mjs'
import { reviewFrames } from '../scripts/field-preview/compare.mjs'
import { layoutField } from '../src/fieldLayout.js'

const title = { id: 'hall', label: '展馆照明' }
const read = (text, topics = [title]) =>
  interpret({ sourceId: 'r1', revision: 1, text, topics }, [], null).decision
test('T01 · an internal return preserves the exact control span and the preceding statement', () => {
  const text = '🎤 交通安排说完了。我们再回到展馆照明，接着看观众体验。'
  const d = read(text)
  assert.equal(d.target.id, title.id)
  assert.equal(d.action, 'resume')
  assert.equal(text.slice(d.ref.start, d.ref.end), '回到展馆照明')
  assert.equal(text.slice(0, d.ref.start), '🎤 交通安排说完了。我们再')
})

test('T02 · ambiguous names, quoted transitions, questions and negatives cannot switch the topic', () => {
  for (const line of [
    '先不回到展馆照明',
    '他说过回到展馆照明',
    '有人建议：“回到展馆照明。”',
    '假如回到展馆照明，情况会怎样？',
    '回到展馆照明吗？',
    '我们回到展馆照明？',
    '我说的是“第一，回到展馆照明”。',
  ]) {
    assert.equal(read(line).action, 'ignore', line)
  }
  assert.equal(read('回到那个项目。').action, 'review')
  assert.equal(read('回到展馆照明。', [title, { ...title, id: 'duplicate' }]).action, 'review')
  assert.equal(read('回到展馆照明。', []).action, 'review')
})

const episode = ['回到展馆照明，我们谈阅读体验。', '举个例子。', '观众看不清字。', '所以阅读体验和光线有关。']
test('T03 · the same rule works outside the recording, retracting an explanation restores the hold', () => {
  const s = createShadow('case')
  const rows = episode.map((text) => ({ text }))
  for (let i = 0; i < rows.length; i++) s.sync(rows.slice(0, i + 1), [title])
  assert.equal(s.compare('r3', '交通').term, '阅读体验')
  assert.equal(s.compare('r3', '阅读体验').action, 'agree')
  const t = s.batch([3])
  s.sync([...rows.slice(0, 3), { text: '所以交通要提前安排。' }])
  assert.equal(s.compare('r3', '交通').action, 'hold')
  assert.equal(s.mark('decision', t), false)
  s.sync(rows)
  assert.equal(s.compare('r3', '交通').action, 'explain')
  s.sync([{ text: '先不回到展馆照明。' }, ...rows.slice(1)])
  assert.equal(s.compare('r3', '交通').action, 'pass')
})

test('T03 · a quote, uncertain interpretation, new speaker, or late conclusion cannot silently adopt a story', () => {
  for (const tail of [
    [{ text: '所以阅读体验可能受影响。' }],
    [{ text: '所以阅读体验确实有变化。', speaker: '乙' }],
    [{ text: '他们说：“所以阅读体验受损。”' }],
    [{ text: '有人进门。' }, { text: '他们走了。' }, { text: episode[3] }],
    [{ text: '这段请保密。' }, { text: episode[3] }],
  ]) {
    const s = createShadow('case')
    const rows = [...episode.slice(0, 3).map((text) => ({ text })), ...tail]
    rows.forEach((row, i) => s.record({ ...row, speaker: row.speaker || '甲', id: i + 1 }, [title]))
    assert.equal(s.compare('r3', '其他').action, 'hold')
  }
})

test('T01–04 · frozen public excerpt has no future hints, dropped points, repeated identities or premature attachment', () => {
  const frozen = loadEvents(),
    data = archive()
  const { metadata, ticks } = comparePaths(frozen, data)
  assert.deepEqual(comparePaths(frozen, data).metadata, metadata)
  assert.equal(metadata.finals, 14)
  assert.equal(metadata.replies, 14)
  const frames = reviewFrames(ticks)
  const at = (ms) => frames.findLast((f) => Math.round(f.at * 1000) <= ms)
  assert.equal(at(608363).mode, 'pass')
  assert.equal(at(608364).mode, 'resume')
  assert.equal(at(608364).proposed, '挑战周')
  assert.equal(at(617591).mode, 'introduce')
  assert.equal(owner(at(630801).graph, 'p64'), undefined)
  assert.equal(owner(at(630802).graph, 'p64').label, '注意力成为商品')
  assert.equal(owner(at(630802).next, 'p64').label, '案例待核')
  assert.equal(at(648165).mode, 'hold')
  assert.equal(at(648166).mode, 'explain')
  assert.equal(at(648166).proposed, '创造力')
  assert.equal(at(679150).mode, 'agree')
  for (const frame of frames.filter((f) => f.next)) {
    const ids = (g) => g.branches.flatMap((b) => items(b).map((p) => p.id)).sort()
    assert.deepEqual(ids(frame.next), ids(frame.graph))
    const world = layoutField(frame.next)
    assert.equal(world.nodes.length, world.byId.size)
    assert.ok(world.byId.has(frame.focus))
    for (const item of frame.group) assert.notEqual(owner(frame.next, item).label, '注意力成为商品')
  }
  const report = JSON.stringify(metadata)
  assert.doesNotMatch(report, /Lisa|纽约客|Facebook|一名参与者|用户体验设计师|data:image/)
})

test('T02 · only an immediate, unique clarification resolves a vague return', () => {
  const s = createShadow('meeting')
  s.record({ id: 1, text: '回到那个项目。' }, [title])
  s.record({ id: 2, text: '我指的是展馆照明。' }, [title])
  assert.equal(s.current('r1').decision.action, 'review')
  assert.equal(s.current('r2').decision.target.id, title.id)
  assert.equal(s.current('r2').decision.origin.sourceId, 'r1')
  s.record({ id: 3, text: '回到那个项目。' }, [title])
  s.record({ id: 4, text: '其他安排稍后说。' }, [title])
  s.record({ id: 5, text: '我指的是展馆照明。' }, [title])
  assert.equal(s.current('r5').decision.action, 'pass')
})

test('M0 · subtitle, segment boundary, final, decision and audience acknowledgement are separate clocks', () => {
  const input = loadEvents(),
    data = archive()
  const { metadata } = comparePaths(input, data)
  const numeric = metadata.times.find((t) => t.source === 78)
  const cue = data.transcript.find((t) => t.text.includes('120 分钟') && t.text.includes('114 分钟'))
  assert.equal(numeric.decisionMs - Math.round(cue.end * 1000), 10165)
  assert.equal(numeric.finalToDecisionMs, 3910)
  assert.equal(numeric.paintAckMs, null)
  const at = (t) => data.timeline.findLast((f) => f.at <= t).graph
  const before = layoutField(at(622)),
    after = layoutField(at(631))
  const node = before.byId.get('p61')
  const frame = { region: { x: node.x, y: node.y, w: 950, h: 600 } }
  const visible = (world) =>
    insideFrame(world.byId.get('p61'), resolveFieldView(world, frame, 1920, 1080), 1920, 1080, 1)
  assert.ok(visible(before))
  assert.ok(!visible(after))
})
