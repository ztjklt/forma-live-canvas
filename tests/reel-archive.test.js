import test from 'node:test'
import assert from 'node:assert/strict'
import { savedCut, safeReel, restoreCut, timelineFor } from '../src/reel.js'
import { deskData } from '../src/sessions.js'

const frame = (id) => ({
  at: 100 + id,
  ids: [id],
  version: 41 + id,
  scene: { kind: 'quote', source: '摘录', theme: 'studio', text: '原文' + id, speaker: '讲者' + id },
})
const history = [0, 1, 2].map(frame)
const cut = {
  order: [2, 0, 1],
  omit: new Set([0]),
  overrides: new Map([
    [2, 8],
    [0, 3],
  ]),
  seconds: 5,
  selection: { id: 2, offset: 6075 },
  hideNames: true,
}
const saved = savedCut(history, cut)

test('Desk restores clip edits and paused position, appends new frames and never saves cast or approvals', () => {
  const desk = deskData(
    JSON.parse(JSON.stringify({ history, reel: { ...saved, verified: true, casting: true } })),
  )
  assert.deepEqual(desk.reel, saved)
  assert.deepEqual(restoreCut(desk.history, desk.reel), cut)
  const more = deskData({ ...desk, history: [...history, frame(3)] })
  const edit = restoreCut(more.history, more.reel)
  assert.deepEqual(edit, { ...cut, order: [2, 0, 1, 3] })
  assert.equal(timelineFor(edit.order, edit.omit, edit.seconds, edit.overrides).total, 18000)
  assert.doesNotMatch(JSON.stringify(more.reel), /原文|讲者|verified|casting/)
})

test('Unknown edit keys, duplicate or damaged rows, malformed timing and out-of-bounds positions are discarded', () => {
  const [last, first] = saved.entries
  const cleaned = safeReel(
    {
      ...saved,
      offset: 12000,
      seconds: -1,
      entries: [
        null,
        { id: -1 },
        { ...last, notes: '隐私' },
        { ...last, omit: true },
        { ...first, seconds: 900, omit: 'true' },
      ],
    },
    history,
  )
  assert.equal(cleaned.offset, 8000)
  assert.equal(cleaned.seconds, 3)
  assert.deepEqual(cleaned.entries, [last, { id: 0, tag: first.tag }, saved.entries[2]])
  assert.equal(safeReel({ ...saved, current: 0 }, history).offset, 0)
  assert.equal(safeReel(saved, []), null)
  assert.equal(safeReel(null, history), null)
  assert.equal(restoreCut(history, { ...saved, hideNames: false }, true).hideNames, true)
})

test('Replacing a source frame at the same index cannot transfer timing, omission or playhead to another clip', () => {
  const edited = history.map((s) => ({ ...s, scene: { ...s.scene, text: '替换后的内容' } }))
  const restored = restoreCut(edited, saved)
  assert.deepEqual(restored.order, [0, 1, 2])
  assert.equal(restored.omit.size, 0)
  assert.equal(restored.overrides.size, 0)
  assert.deepEqual(restored.selection, { id: 0, offset: 0 })
  assert.equal(restored.hideNames, true)
})

test('After a damaged archive row is removed, surviving edits and the paused cursor follow the original shots', () => {
  const survivors = [history[0], history[2]]
  const desk = deskData({ history: [history[0], null, history[2]], reel: saved })
  const result = restoreCut(survivors, desk.reel)
  assert.deepEqual(result.order, [1, 0])
  assert.deepEqual(result.selection, { id: 1, offset: 6075 })
  assert.equal(result.omit.has(0), true)
  assert.equal(result.overrides.get(1), 8)
})
