import test from 'node:test'
import assert from 'node:assert/strict'
import { score, template } from '../scripts/audience-field/acceptance.mjs'
test('未标注的场次不计分，缺失保留分母，泄露独立拦截', () => {
  const materials = template()
  assert.throws(() => score(materials))
  materials.forEach((s, i) => {
    Object.assign(s, {
      sourceSha256: String(i).repeat(64),
      annotators: ['a', 'b'],
      fresh: true,
      synchronized: true,
      privacyLeaks: 0,
    })
    const row = s.clauses[0]
    row.eligible = true
    row.speechEndMs = 500
    for (const v of ['新版', '旧版'])
      for (const item of Object.values(row[v]))
        Object.assign(item, { firstMs: v === '新版' ? 1100 : 8000, corrections: 0 })
  })
  const ok = score(materials)
  assert.equal(ok.allowFurtherReview, true)
  assert.equal(ok.reports.at(-1).新版.大屏.observedP50Ms, 600)
  const first = materials[0]
  first.privacyLeaks = 1
  assert.equal(score(materials).allowFurtherReview, false)
  first.privacyLeaks = 0
  first.clauses[0].新版.手机甲.firstMs = null
  const missed = score(materials)
  assert.equal(missed.allowFurtherReview, false)
  assert.equal(missed.reports.at(-1).新版.手机甲.coverage, 0.75)
  first.clauses[0].新版.手机甲.firstMs = 100
  assert.throws(() => score(materials))
})
