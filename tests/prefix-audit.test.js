import test from 'node:test'
import assert from 'node:assert/strict'
import { audit } from '../scripts/formula/prefix-audit.mjs'

const row = (at, text, kind = 'partial', id = 'a') => ({ id, at, text, kind })

test('前缀复盘不借用定稿和重复帧凑够三次，标点改动不重复计数', () => {
  const p = '这次的分母是R'
  const first = [row(1, p), row(2, p), row(3, p + '，下')]
  const end = row(8, p + '。下一个问题。', 'final')
  assert.equal(audit([...first, end], 3).results.length, 0)
  const trial = audit([...first, row(4, p + '，下一'), row(7, p + '。下一个'), end], 3)
  assert.equal(trial.stats.medianLeadMs, 4)
  assert.deepEqual(trial.results, [{ id: 'a', prefix: p, firstAt: 4, finalAt: 8, retained: true }])
})

test('断线或跨段不能累积证据，未定稿的部分另计', () => {
  const p = '这是一个临时结论，'
  const trial = audit(
    [
      row(1, p),
      { at: 2, kind: 'reconnect' },
      row(3, p + '甲'),
      row(4, p + '乙', 'partial', 'b'),
      row(5, p, 'final'),
    ],
    2,
  )
  assert.equal(trial.stats.abandoned, 2)
  assert.equal(trial.stats.proposed, 0)
  assert.equal(trial.stats.medianLeadMs, null)
})

test('大小写、小数点、正负号、分母的改动都算修订', () => {
  const before = '第一种计算是-1.5/N'
  for (const after of ['-1.5/n', '-15/N', '1.5/N', '-1.5/R']) {
    const trial = audit(
      [row(1, before), row(2, before + '，然后'), row(3, '第一种计算是' + after + '。', 'final')],
      2,
    )
    assert.equal(trial.stats.revised, 1)
  }
})
