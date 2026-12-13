import test from 'node:test'
import assert from 'node:assert/strict'
import { artworks } from '../src/art.js'
import { systems, options, specimen, styleId } from '../src/visualSystem.js'
import { themeArt, themePattern } from '../src/themeArt.js'

const styles = ['studio', 'sketch', 'night', ...Object.keys(systems)]
const inspect = (src) => {
  assert.ok(src.startsWith('data:image/svg+xml;base64,'))
  const svg = atob(src.split(',')[1])
  assert.match(svg, /viewBox="0 0 500 300"/)
  assert.doesNotMatch(svg, /undefined|NaN|<script|<foreignObject|href=|onload=|url\((?!#)/)
  return svg
}

test('Each local subject gets a stable plate in every theme, and the river has eight distinct compositions', () => {
  for (const { src, id } of artworks) {
    const paths = new Set()
    const svg = new Set()
    for (const style of styles) {
      const url = themeArt(src, style)
      assert.equal(url, themeArt(src, style))
      const body = inspect(url)
      paths.add([...body.matchAll(/ d="([^"]+)"/g)].map((x) => x[1]).join('|'))
      svg.add(body)
    }
    assert.equal(svg.size, styles.length, id)
    if (id === 'river') assert.equal(paths.size, styles.length)
  }
})
test('Imported styles use the selected art language independently of type; custom names stay private', () => {
  const privateName = 'privateXYZ'
  const source = artworks[0].src
  const urls = options.art.map((art) => {
    const pack = { ...specimen, type: 'hand', art, name: privateName }
    const src = themeArt(source, styleId(pack))
    assert.ok(!inspect(src).includes(privateName))
    assert.equal(src, themeArt(source, styleId({ ...pack, type: 'sans' })))
    return src
  })
  assert.equal(new Set(urls).size, options.art.length)
  for (const [name, system] of Object.entries(systems)) {
    assert.equal(themeArt(source, name), themeArt(source, styleId(system)))
  }
})
test('The fallback illustration is themed, does not embed its seed text and never replaces a user asset', () => {
  const title = 'PRIVATE-MEETING-XYZ'
  const covers = new Set()
  for (const theme of styles) {
    const src = themePattern(title, theme)
    assert.equal(src, themePattern(title, theme))
    assert.ok(!inspect(src).includes(title))
    covers.add(src)
    for (const value of [
      undefined,
      null,
      '',
      'data:image/png;base64,AQID',
      'data:image/gif;base64,R0lGODlh',
      '/art/muse.png',
      'https://invalid/river.jpg',
    ]) {
      assert.equal(themeArt(value, theme), value)
    }
  }
  assert.equal(covers.size, styles.length)
  assert.equal(themeArt(artworks[0].src, '__proto__'), artworks[0].src)
})
