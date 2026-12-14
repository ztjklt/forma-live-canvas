import test from 'node:test'
import assert from 'node:assert/strict'
import { connector } from '../src/model.js'
import { filaments, inkSequence, inkSetting, mapSetting, stages } from '../src/stageMotion.js'

const origin = { id: 'root', x: 0, y: 0, w: 180, h: 160 }
const topics = [
  origin,
  { id: 'idea', group: 'idea', kind: 'branch' },
  { id: 'time', group: 'time', kind: 'branch' },
  { id: 'idea-0', group: 'idea', kind: 'text' },
  { id: 'time-0', group: 'time', kind: 'chart' },
  { id: 'idea-1', group: 'idea', kind: 'photo' },
]
test('Ink reaches each topic before its details, independently of sibling order', () => {
  const beats = inkSequence(topics, 'root')
  assert.equal(beats.has('root'), false)
  for (const group of ['idea', 'time']) {
    const heading = beats.get(group)
    const first = beats.get(group + '-0')
    assert.ok(first.pass >= heading.arrival)
    assert.ok(first.arrival > first.pass)
  }
  assert.ok(beats.get('idea-1').pass > beats.get('idea-0').pass)
})
test('Focused ink only follows the current topic and has a bounded delay for long lists', () => {
  const extra = Array.from({ length: 40 }, (_, i) => ({ id: 'extra-' + i, group: 'idea', kind: 'text' }))
  const beats = inkSequence([...topics, ...extra], 'idea')
  assert.equal(beats.has('time'), false)
  assert.equal(beats.has('time-0'), false)
  assert.equal(beats.get('idea').arrival, 0)
  assert.ok(beats.get('idea-0').pass < inkSequence(topics, 'root').get('idea-0').pass)
  assert.ok(beats.get('extra-39').arrival < 900)
})
test('Ink strands stay attached to moving ports in landscape, square and portrait layouts', () => {
  for (const vertical of [false, true]) {
    for (const side of [-1, 1]) {
      const end = { x: 428.25 * side, y: -297 * side, w: 160, h: 134 }
      for (const source of [
        { ...origin, vertical },
        { ...origin, balanced: true, id: 'a' },
      ]) {
        const { d, x1, y1, x2, y2 } = connector(source, end)
        const main = source.id === 'root'
        const start = filaments(d, main)
        const finish = filaments(d, main, 0.58)
        assert.notDeepEqual(start, finish)
        assert.equal(start.length, main ? 10 : 6)
        for (const [i, path] of start.entries()) {
          assert.equal(finish[i].split('L').length, path.split('L').length)
          for (const stroke of [path, finish[i]]) {
            assert.ok(stroke.startsWith(`M${x1} ${y1}L`))
            assert.ok(stroke.endsWith(`L${x2} ${y2}`))
            assert.doesNotMatch(stroke, /NaN|Infinity/)
          }
        }
      }
    }
  }
})
test('Ink does not shortcut corners of a rail, short ports or malformed data', () => {
  const { d } = connector({ ...origin, balanced: true, id: 'a' }, { rail: 340, x: 270, y: 350, w: 90, h: 85 })
  for (const wire of [d, 'M0 0C3 1 2 3 4 1', 'M0 0H23V10', 'M0 0C10 12', 'M0 0C2 3 ? 5 6 7', '']) {
    assert.deepEqual(filaments(wire, true), [])
  }
})
test('Audience and presenter choose scenery from the camera and the content', () => {
  const frame = { stage: true, focus: 'limits' }
  assert.equal(mapSetting(frame), 'branch')
  assert.equal(mapSetting({ ...frame, manual: { k: 2 } }), 'overview')
  assert.equal(mapSetting({ ...frame, focus: 'root' }), 'overview')
  assert.equal(mapSetting({ ...frame, stage: false }), 'work')
  assert.equal(mapSetting({ ...frame, intro: true }), 'focus')
  assert.equal(mapSetting({ ...frame, detail: { kind: 'text' } }), 'focus')
  assert.equal(mapSetting({ ...frame, detail: { kind: 'chart' } }), 'detail')
  assert.equal(mapSetting({ ...frame, detail: { series: {} } }), 'detail')
  assert.ok(stages.focus.rise > stages.overview.rise)
  assert.ok(stages.overview.rise > stages.work.rise)
})
test('Plots and polls keep a low horizon clear of decorative points', () => {
  for (const kind of ['poll', 'bars', 'atlas', 'focus', 'unknown']) {
    const level = stages[inkSetting(kind)]
    assert.equal(level.sun, 0)
    assert.ok(level.rise < stages[inkSetting('pair')].rise)
  }
  assert.ok(stages[inkSetting('quote')].rise > stages[inkSetting('pair')].rise)
})
