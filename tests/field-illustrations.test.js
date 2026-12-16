import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { layoutField } from '../src/fieldLayout.js'

const note = (id, label, extra) => ({ id, label, kind: 'note', owner: 'fair', panel: true, w: 480, ...extra })

test('public sibling venue counts share a scale while available seats remain independent', () => {
  const graph = {
    engineVersion: 2,
    revision: 1,
    title: '会场讨论',
    activeId: 'a',
    branches: [
      {
        id: 'fair',
        label: '书展选址',
        groups: [
          {
            items: [
              { id: 'a', text: '甲馆总容量 300 人' },
              { id: 'b', text: '乙馆总容量 200 人' },
              { id: 'free', text: '甲馆可用座位 260 个' },
              { id: 'walk', text: '滨水步道接驳方案' },
            ],
          },
        ],
      },
    ],
    links: [],
  }
  const { nodes } = layoutField(graph)
  const before = structuredClone(nodes)
  const art = fieldIllustrations(nodes)
  assert.deepEqual(nodes, before)
  assert.equal(art.get('fair').kind, 'book')
  assert.equal(art.get('a').kind, 'hall')
  assert.equal(art.get('a').ratio, 1)
  assert.equal(art.get('b').ratio, 2 / 3)
  assert.equal(art.get('free').kind, 'seat')
  assert.equal(art.get('free').amount.value, 260)
  assert.equal(art.get('free').ratio, undefined)
  assert.equal(art.get('walk').kind, 'route')
  const next = fieldIllustrations(nodes.filter((n) => n.id !== 'a'))
  assert.equal(next.get('b').ratio, undefined)
})

test('no cross-subject, mixed-unit, duplicate, ambiguous, or disputed scales', () => {
  const first = note('a', '甲馆总容量300人')
  const second = note('b', '乙馆总容量200人')
  for (const replacement of [
    { owner: 'other' },
    { inside: 'other' },
    { detail: '数据还没确定' },
    { label: '乙馆总容量200座' },
    { label: '乙馆目标容量200人' },
    { label: '乙馆总容量200人吗？' },
    { label: '乙馆总容量约200人' },
    { label: '乙馆总容量0人，需核对' },
    { label: '乙馆容量200人' },
    { label: '甲馆总容量200人' },
    { label: '乙馆总容量-200人' },
    { label: '乙馆总容量200至300人' },
  ]) {
    const art = fieldIllustrations([first, { ...second, ...replacement }])
    assert.equal(art.get('a').ratio, undefined, JSON.stringify(replacement))
  }
  const provisional = fieldIllustrations([{ kind: 'core', id: 'fair', label: '假设情况' }, first, second])
  assert.equal(provisional.get('a')?.amount, undefined)
  const zero = fieldIllustrations([first, note('b', '乙馆总容量０人')])
  assert.equal(zero.get('b').ratio, 0)
  assert.equal(zero.get('b').amount.number, '０')
})

test('calendar status follows explicit final wording and clears on reinstatement', () => {
  const calendar = (text) => fieldIllustrations([note('event', text)]).get('event')
  assert.equal(calendar('周六举办内部试展').kind, 'calendar')
  assert.equal(calendar('周六试展已取消。').cancelled, '已取消。')
  assert.equal(calendar('周六试展取消了').cancelled, '取消了')
  for (const text of [
    '周六试展恢复举行',
    '周六试展尚未取消',
    '周六试展可能取消了',
    '周六试展没有取消了',
    '周六试展已取消吗？',
    '有人说周六试展已取消',
    '周六试展已取消的传闻不实',
  ])
    assert.ok(!calendar(text)?.cancelled, text)
})

test('preserve existing data, artwork, formula, and compact slots', () => {
  for (const extra of [
    { panel: false },
    { w: 410 },
    { image: 'image' },
    { mark: { kind: 'series' } },
    { variable: {} },
    { formula: {} },
    { role: 'question' },
    { visualLabel: '问题' },
    { opening: true },
    { compact: true },
  ])
    assert.equal(fieldIllustrations([note('card', '周六试展', extra)]).size, 0, JSON.stringify(extra))
})

test('measured excerpt panels allow motifs without implying sibling comparisons', () => {
  const { nodes } = layoutField({
    engineVersion: 2,
    revision: 1,
    title: '听写',
    activeId: 'b',
    branches: [
      {
        id: 'piece',
        label: '片段 1',
        groups: [
          {
            items: [
              { id: 'a', text: '甲馆总容量300人' },
              { id: 'b', text: '乙馆总容量200人' },
              { id: 'c', text: '周六的试展已经取消了' },
            ],
          },
        ],
      },
    ],
    links: [],
  })
  const art = fieldIllustrations(nodes)
  assert.equal(art.has('piece'), false)
  assert.equal(art.get('a').kind, 'hall')
  assert.equal(art.get('b').ratio, undefined)
  assert.ok(art.get('c').cancelled)
})
