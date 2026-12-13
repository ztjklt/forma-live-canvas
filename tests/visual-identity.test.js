import test from 'node:test'
import assert from 'node:assert/strict'
import { systems, styleId, parseStyle, specimen } from '../src/visualSystem.js'
import { nativeTheme } from '../src/visualIdentity.js'
import { artInstruction } from '../src/artDirection.js'

test('A packaged visual keeps its original chapter layout when imported under a new name', () => {
  for (const [theme, style] of Object.entries(systems)) {
    const restored = parseStyle(JSON.stringify({ ...style, name: '外带风格' }))
    assert.equal(nativeTheme(styleId(restored)), theme)
    const revised = styleId({ ...restored, radius: restored.radius === 0 ? 1 : 0 })
    assert.equal(nativeTheme(revised), revised)
  }
  const demo = styleId(specimen)
  assert.equal(nativeTheme(demo), demo)
  for (const theme of ['studio', 'night', 'sketch']) assert.equal(nativeTheme(theme), theme)
})
test('Each art direction uses a distinct spatial plan per placement, without leaking private style names', () => {
  const themes = ['studio', 'sketch', 'night', ...Object.keys(systems)]
  const plans = new Set()
  for (const theme of themes) {
    for (const place of ['cover', 'point']) {
      const plan = artInstruction(theme, place).split('\n').at(-2)
      assert.ok(plan.length > 12)
      plans.add(plan)
    }
  }
  assert.equal(plans.size, themes.length * 2)
  const exportName = '仅限内部会议'
  for (const pack of Object.values(systems)) {
    const id = styleId({ ...pack, name: exportName })
    assert.ok(!artInstruction(id, 'cover').includes(exportName))
  }
})
