import assert from 'node:assert/strict'
import test from 'node:test'
import { clock, seek, timelineFor, fadeOpacity } from '../src/reel.js'

test('The playhead skips muted entries and lands on the next selected slide at the exact boundary', () => {
  const reel = timelineFor([3, 1, 0, 2], new Set([1, 2]), 3)
  assert.equal(reel.total, 6000)
  assert.deepEqual(seek(reel, -1), { id: 3, offset: 0 })
  assert.deepEqual(seek(reel, 2999), { id: 3, offset: 2999 })
  assert.deepEqual(seek(reel, 3000), { id: 0, offset: 0 })
  assert.deepEqual(seek(reel, 6001), { id: 0, offset: 3000 })
  assert.equal(seek(timelineFor([0], new Set([0]), 5), 0), null)
  assert.equal(clock(72999), '1:12')
})

test('Individual timing follows the archive entry through reorder, omission and default duration changes', () => {
  const custom = new Map([
    [1, 5],
    [2, 8],
  ])
  const first = timelineFor([1, 0, 2], new Set([2]), 3, custom)
  assert.deepEqual(
    first.frames.map((f) => [f.id, f.start, f.end]),
    [
      [1, 0, 5000],
      [0, 5000, 8000],
    ],
  )
  const second = timelineFor([2, 0, 1], new Set(), 8, custom)
  assert.equal(second.total, 21000)
  assert.deepEqual(seek(second, 16000), { id: 1, offset: 0 })
  assert.deepEqual(seek(second, 20999), { id: 1, offset: 4999 })
})

test('Video and preview use the same 300 ms fade', () => {
  assert.deepEqual([-100, 0, 150, 300, 810].map(fadeOpacity), [0, 0, 0.5, 1, 1])
})
