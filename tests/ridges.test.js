import test from 'node:test'
import assert from 'node:assert/strict'
import { echo, insideFrame, ridgePosition } from '../src/ridges.js'

test('pointer positions on the two ridges mirror each other and leave room for the knot', () => {
  for (const width of [320, 390, 900, 1440, 2560]) {
    assert.equal(Math.abs(ridgePosition(width / 2 - 41, width)), 0)
    assert.equal(ridgePosition(width / 2 + 41, width), 0)
    assert.equal(ridgePosition(0, width), -1)
    assert.equal(ridgePosition(width, width), 1)
    assert.equal(ridgePosition(width * 0.25, width), -ridgePosition(width * 0.75, width))
  }
})

test('a wave travels out from both sides and comes to rest', () => {
  for (const age of [0.25, 0.5, 0.75]) {
    const crest = 0.82 * age
    assert.ok(echo(crest, age) > 0.98)
    assert.equal(echo(-crest, age), echo(crest, age))
    assert.ok(Math.abs(echo(0, age)) < 0.15)
  }
  assert.equal(echo(0, -0.4), 0)
  assert.equal(echo(0.8, 2), 0)
  assert.equal(echo(1.5, 2.2), 0)
})

test('stacking waves cannot cut off a ridge or invert the vertical order of contours', () => {
  let last = 0
  for (let i = -200; i <= 300; i++) {
    const y = insideFrame(i / 100)
    assert.ok(y >= last && y > 0.03 && y < 0.97)
    last = y
  }
  assert.equal(insideFrame(0.49), 0.49)
})
