import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confirmedBrief } from '../src/engine/brief.js'
test('Speech image request requires another eligible final and drops single-occurrence ASR modifiers', () => {
  const first = { sourceId: 'r1', text: '我们采用盲盒的方式' }
  const row = { sourceId: 'r2', text: '商家把没有售完的银鱼食品装入盲盒。' }
  const brief = (history) => confirmedBrief('盲盒', '商家把银鱼食品装入盲盒', row, history)
  assert.equal(brief([first]), '盲盒')
  assert.equal(brief([{ ...first, partial: true }, row]), null)
  assert.equal(brief([{ ...first, withdrawn: true }]), null)
  assert.equal(brief([{ ...first, draft: true }]), null)
  assert.equal(brief([{ ...first, speakerReview: true }]), null)
  assert.equal(brief([{ ...first, allowUpload: false }]), null)
  assert.equal(brief([{ ...first, text: '不要画盲盒' }]), null)
  assert.equal(brief([{ ...row }]), null)
  assert.equal(confirmedBrief('面包店', '社区的面包店传递创意', { text: '社区的面包店' }, []), null)
})
