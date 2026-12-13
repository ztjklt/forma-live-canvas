import test from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { ribbons, lettering, seal } from '../src/signaturePaths.js'
import { shoreBounds } from '../src/shore.js'

test('the unboxed knot keeps open crossings, a loose end and a separate red seal', () => {
  const ink = ribbons.map(([d]) => `<path d="${d}" fill="#162f28"/>`).join('')
  const { pixels } = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="572" height="572">${ink}<path d="${seal}" fill="#c9502b"/></svg>`,
    { font: { loadSystemFonts: false } },
  ).render()
  const at = (x, y) => [...pixels.subarray(4 * (y * 572 + x), 4 * (y * 572 + x + 1))]
  for (const [x, y] of [
    [30, 30],
    [412, 370],
    [282, 185],
  ])
    assert.equal(at(x, y)[3], 0)
  for (const [x, y] of [
    [260, 268],
    [196, 210],
    [370, 375],
    [152, 405],
  ])
    assert.deepEqual(at(x, y), [22, 47, 40, 255])
  assert.deepEqual(at(455, 370), [201, 80, 43, 255])
})

test('each Chinese stroke and Latin letter has a visible ink contour and a writing guide', () => {
  assert.equal(lettering.length, Array.from('织语VoxWeave').length)
  for (const strokes of lettering) {
    assert.ok(strokes.length)
    for (const [outline, guide] of strokes) {
      const { pixels } = new Resvg(
        `<svg xmlns="http://www.w3.org/2000/svg" width="656" height="104">
          <path d="${outline}" fill="red"/><path d="${guide}" stroke="blue" fill="none"/>
        </svg>`,
        { font: { loadSystemFonts: false } },
      ).render()
      assert.ok(pixels.some((v, i) => i % 4 === 0 && v > 0))
      assert.ok(pixels.some((v, i) => i % 4 === 2 && v > 0))
    }
  }
})

test('corner figures stay in the margins or below the last row, even on short screens', () => {
  for (const width of [320, 390, 820, 900, 1024, 1160, 1240, 1366, 1440, 1920, 2560]) {
    const gutter = Math.max(13, (width - 778) / 2)
    for (let foot = -40; foot <= 250; foot += 5) {
      const { span, rise, details, travel, room } = shoreBounds(width, 230, gutter, foot)
      assert.ok(span < width / 2 && travel <= span)
      assert.ok(rise >= 0 && details >= 0 && details <= 1)
      if (details >= 0.3) {
        const safeSide = travel * 0.362 + 94 * details < gutter
        const safeBelow = rise * 0.81 + 90 * details <= room + 1e-8
        assert.ok(safeSide || safeBelow, `width ${width}, space ${foot}`)
      }
    }
  }
  assert.equal(shoreBounds(320, 160, 13, 12).details, 0)
  assert.equal(shoreBounds(1440, 227, 331, 127).details, 1)
})
