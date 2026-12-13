import test from 'node:test'
import assert from 'node:assert/strict'
import { seriesFor } from '../src/series.js'

test('ordered periods create a line with the exact original values', () => {
  assert.deepEqual(seriesFor(['周五 120人', '周六 260人', '周日 320人'], '周末客流'), {
    type: 'line',
    values: [
      { label: '周五', count: 120, unit: '人' },
      { label: '周六', count: 260, unit: '人' },
      { label: '周日', count: 320, unit: '人' },
    ],
  })
  for (const names of [
    ['一月', '二月', '三月'],
    ['2023年', '2024年', '2025年'],
    ['Q1', 'Q2', 'Q3'],
    ['第一季度', '第二季度', '第三季度'],
    ['第1天', '第2天', '第3天'],
  ]) {
    assert.equal(
      seriesFor(
        names.map((name) => name + ' 50人'),
        '参会人数',
      ).type,
      'line',
    )
  }
  assert.equal(seriesFor(['周三20人', '周一30人', '周二25人'], '参会人数').type, 'bars')
  assert.equal(seriesFor(['1月20%', '2月30%', '3月50%'], '出行占比').type, 'line')
})

test('only a named distribution totaling 100% forms a multi-part ring', () => {
  const points = ['步行 50%', '骑行 30%', '公交 20%']
  const ring = seriesFor(points, '出行占比')
  assert.equal(ring.type, 'ring')
  assert.deepEqual(seriesFor(['步行：50％、骑行30%，公交20%。'], '出行占比'), ring)
  assert.equal(seriesFor(points, '出行满意度').type, 'bars')
  assert.equal(seriesFor(['甲33.33%', '乙33.33%', '丙33.33%'], '预算构成').type, 'bars')
  assert.equal(seriesFor(['甲33.33%', '乙33.33%', '丙33.34%'], '预算构成').type, 'ring')
})

test('a single percent keeps a single observation and has no invented remainder', () => {
  const expected = { type: 'ring', values: [{ label: '完成率', count: 62.5, unit: '%' }] }
  assert.deepEqual(seriesFor(['62.5％'], '完成率'), expected)
  assert.deepEqual(seriesFor(['完成率 62.5%'], '项目进度'), expected)
  assert.equal(seriesFor(['0%'], '完成率').values[0].count, 0)
  assert.equal(seriesFor(['105%'], '完成率'), null)
  assert.equal(seriesFor(['增长率 5%'], '业绩'), null)
})

test('bars consume every category, preserving order, zero and decimals', () => {
  const data = seriesFor(['甲10.5万元；乙0万元；丙4万元', '丁2万元', '戊7万元'], '各地销售额')
  assert.equal(data.type, 'bars')
  assert.deepEqual(
    data.values.map((v) => v.count),
    [10.5, 0, 4, 2, 7],
  )
})

test('reject partial, duplicate, ambiguous, incompatible and unsupported measurements', () => {
  for (const points of [
    [],
    ['甲 10人'],
    ['甲 4人', '乙 2人'],
    ['甲50%，乙50%'],
    ['甲3人、乙4人、丙5人、丁6人、戊7人、己8人'],
    ['甲 0人', '乙 0人', '丙 0人'],
    ['甲1元', '甲3元', '乙2元'],
    ['甲1元', '乙2元', '丙3万元'],
    ['甲 20人', '乙 30人', '丙 40人', '数据不全'],
    ['甲约1人', '乙2人', '丙3人'],
    ['甲 -1人', '乙2人', '丙3人'],
    ['甲1至2人', '乙2人', '丙3人'],
    ['甲10到20人', '乙2人', '丙3人'],
    ['甲 1人', '乙 2人', null],
    ['50%', '30%', '20%'],
    ['12周 30人', '13周 20人', '14周 30人'],
  ])
    assert.equal(seriesFor(points, '对比'), null, JSON.stringify(points))
})
