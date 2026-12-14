import test from 'node:test'
import assert from 'node:assert/strict'
import { ease, pigment, flow } from '../src/pigment.js'

test('Delayed prints stay hidden until their turn and settle at full opacity', () => {
  const opacity = (ms) => ease(0.43, 0.9, ms / 1150)
  assert.equal(opacity(-100), 0)
  assert.equal(opacity(450), 0)
  assert.ok(opacity(740) > opacity(740 - 96))
  assert.equal(opacity(1150), 1)
  assert.equal(opacity(2000), 1)
})

test('Paper stays clear, while coloured flecks follow the actual artwork', () => {
  const w = 96,
    h = 48
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w / 2; x++) rgba.set([38, 66, 51, 255], (y * w + x) * 4)
  }
  const points = pigment(rgba, w, h, 2)
  assert.ok(points.length > 0)
  for (const p of points) {
    assert.ok(p.x >= 0 && p.x < 0.5 && p.y >= 0 && p.y < 1)
    assert.equal(p.color, 'rgb(38,66,51)')
  }
  assert.equal(rgba[3], 255)
  assert.equal(rgba.at(-1), 0)
  assert.deepEqual(pigment(rgba, w, h, 2), points)
  assert.notDeepEqual(pigment(rgba, w, h, 1), points)
  assert.deepEqual(pigment(new Uint8ClampedArray(w * h * 4), w, h, 0), [])
})

test('The moving colour field unwraps into the source without shifting the edges', () => {
  for (const [w, h] of [
    [108, 55],
    [40, 70],
    [1, 1],
  ]) {
    const a = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < w * h; i++) a.set([i % w, Math.floor(i / w), 35, 255], i * 4)
    const result = a.slice()
    flow(a, w, h, 2, 0.35, result)
    if (w > 1) assert.notDeepEqual(result, a)
    for (let k = 0; k < result.length; k += 4) {
      assert.ok(result[k] < w && result[k + 1] < h)
      assert.equal(result[k + 2], 35)
    }
    flow(a, w, h, 2, 0.95, result)
    assert.deepEqual(result, a)
  }
})

test('A fine rim travels through the mist before settling on the original frame', () => {
  const w = 120,
    h = 76
  const field = new Uint8ClampedArray(w * h * 4)
  const rim = field.slice(),
    image = field.slice()
  const alpha = (x, y) => (x + y * w) * 4 + 3
  for (let x = 10; x < w - 10; x++) {
    rim[alpha(x, 10)] = 255
    rim[alpha(x, h - 11)] = 255
  }
  // Isolate the fine contour from the much softer underlying ink.
  flow(field, w, h, 4, 0.21, image, 8, rim)
  assert.deepEqual(image, field)
  flow(field, w, h, 4, 0.56, image, 8, rim)
  assert.ok(image.some((v, i) => v > 0 && !rim[i]))
  flow(field, w, h, 4, 0.86, image, 8, rim)
  assert.ok(image.every((v, i) => Boolean(v) === Boolean(rim[i])))
})

test('Feathered vapour goes transparent on all four sides without clipping the centre', () => {
  const w = 70,
    h = 40
  const pigment = new Uint8ClampedArray(w * h * 4).fill(255)
  const image = pigment.slice()
  const alpha = (x, y) => image[(x + w * y) * 4 + 3]
  for (const t of [0.23, 0.54, 0.77]) {
    flow(pigment, w, h, 1, t, image, 6)
    for (let x = 0; x < w; x++) assert.equal(alpha(x, 0) + alpha(x, h - 1), 0)
    for (let y = 0; y < h; y++) assert.equal(alpha(0, y) + alpha(w - 1, y), 0)
    assert.ok(alpha(1, 20) > 0 && alpha(1, 20) < alpha(35, 20))
  }
})
