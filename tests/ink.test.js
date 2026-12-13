import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { catalogue, examples, plates, portraits } from '../src/inkArt.js'
import { stageView } from '../src/editorial.js'
import { lakeAsset, rootAsset } from '../src/model.js'
import { liveMap } from '../src/live.js'
import { printFor } from '../src/themeArt.js'
import { reactionFor, defaultTheme } from '../src/visuals.js'
import { styleId, styleTokens, systems } from '../src/visualSystem.js'

test('every local drawing is present, distinct, and the examples in the gallery match actual speech rules', () => {
  const files = [...Object.values(plates)]
  for (const [id, [, ...images]] of Object.entries(portraits)) {
    assert.equal(reactionFor(examples[id]), id)
    assert.equal(images.length, 3)
    files.push(...images)
  }
  assert.equal(new Set(files).size, 91)
  for (const src of files) {
    const bytes = readFileSync(new URL('../public' + src, import.meta.url))
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', src)
  }
})
test('ink, its exported style and the offline presentation use the same prints and native motion', () => {
  for (const theme of [defaultTheme, styleId(systems.ink)]) {
    assert.equal(styleTokens(theme)['data-native-motion'], '')
    for (const { id, src } of catalogue) assert.equal(printFor(src, theme), plates[id])
    assert.equal(printFor(lakeAsset, theme), plates.lake)
    assert.equal(printFor(rootAsset, theme), plates.ai)
    assert.equal(printFor('custom-image', theme), 'custom-image')
  }
  assert.equal(styleTokens('blue')['data-native-motion'], undefined)
})
test('the opening illustration comes from the title and respects user choices, review and repetition', () => {
  const s = { title: '咖啡馆的一天', outline: [] }
  const hero = (input) => liveMap(stageView(input))[0].image
  assert.equal(hero(s), plates.coffee)
  assert.equal(hero({ ...s, needsReview: true }), null)
  assert.equal(hero({ ...s, autoArt: false }), null)
  assert.equal(hero({ ...s, coverSource: {} }), null)
  assert.equal(hero({ ...s, cover: 'custom' }), 'custom')
  assert.equal(hero({ ...s, title: '咖啡馆可能搬迁吗？' }), null)
  assert.equal(hero({ ...s, outline: [{ label: '饮品', points: ['我喝了杯咖啡'] }] }), null)
  assert.equal(hero({ ...s, title: 'AI 与创造力', autoArt: false }), null)
})
