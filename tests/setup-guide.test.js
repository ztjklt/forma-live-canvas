import { test } from 'node:test'
import assert from 'node:assert/strict'
import { group2 } from '../src/modelGroup.js'
import { presets, dataFlow, localStatus, setupGuide } from '../server/setupGuide.js'
import { pricingTable } from '../server/usage.js'

const ready = {
  whisper: true,
  speakers: true,
  qwen: true,
  deepseek: true,
  openai: true,
  gemini: true,
  modelGroups: [group2],
}

test('三档预设固定为推荐默认、只在本机与自定义', () => {
  assert.deepEqual(
    presets(ready).map((p) => p.id),
    ['recommended', 'localOnly', 'custom'],
  )
  const custom = presets(ready).find((p) => p.id === 'custom')
  assert.equal(custom.routes, null)
})

test('推荐档用满能力，只在本机档不出设备且无会议纪要', () => {
  const list = presets(ready)
  const recommended = list.find((p) => p.id === 'recommended').routes
  const localOnly = list.find((p) => p.id === 'localOnly').routes
  assert.equal(recommended.speech, 'whisper-speakers')
  assert.equal(recommended.writer, group2)
  assert.equal(recommended.minutes, 'deepseek-flash')
  assert.equal(recommended.leavesDevice, undefined)
  assert.equal(localOnly.art, 'local')
  assert.equal(localOnly.minutes, null)
  assert.equal(list.find((p) => p.id === 'localOnly').leavesDevice, false)
})

test('预设随可用能力降级：无本机模型时退回文字输入与原文摘录', () => {
  const bare = presets({})
  const recommended = bare.find((p) => p.id === 'recommended').routes
  const localOnly = bare.find((p) => p.id === 'localOnly').routes
  assert.equal(recommended.speech, 'local')
  assert.equal(recommended.writer, 'excerpt')
  assert.equal(recommended.minutes, null)
  assert.equal(localOnly.writer, 'excerpt')
})

test('数据去向逐项标注是否出设备，且不承诺超出口径的存储行为', () => {
  const flow = dataFlow()
  assert.ok(flow.summary.includes('不上传'))
  assert.ok(flow.items.length >= 6)
  assert.ok(flow.items.every((i) => typeof i.leavesDevice === 'boolean'))
  assert.equal(flow.items.find((i) => i.id === 'whisper').leavesDevice, false)
  assert.equal(flow.items.find((i) => i.id === 'deepseek').leavesDevice, true)
})

test('费用口径含本机零费用、高峰说明与估算免责', () => {
  const price = pricingTable()
  assert.equal(price.models.find((m) => m.id === 'whisper').price, '¥0.00')
  assert.ok(price.peakNote.includes('2 倍'))
  assert.ok(price.caveat.includes('不代表账户余额'))
  assert.ok(price.models.some((m) => m.peak === true))
})

test('Whisper 禁用时给出原因与启用指引，且说明不是程序故障', () => {
  const local = localStatus({ whisper: false, speakers: false, qwen: false })
  assert.equal(local.whisper.label, '未配置（禁用）')
  assert.equal(local.whisper.available, false)
  assert.ok(local.whisper.howToEnable.includes('ZHIYU_SPEECH_HOME'))
  assert.ok(local.whisper.impact.includes('不是程序故障'))
})

test('Whisper 就绪时标记已就绪并保留普通听写不受分人影响', () => {
  const local = localStatus({ whisper: true, speakers: false, qwen: false })
  assert.equal(local.whisper.label, '已就绪')
  assert.equal(local.speakers.available, false)
  assert.ok(local.speakers.impact.includes('不影响普通本机听写'))
})

test('setupGuide 汇总四块与场景词表，且不含任何密钥或提示词', () => {
  const guide = setupGuide(ready)
  assert.deepEqual(Object.keys(guide).sort(), ['dataFlow', 'local', 'presets', 'pricing', 'termPresets'])
  assert.ok(guide.termPresets.some((p) => p.id === 'finance' && p.terms.includes('废止')))
  const text = JSON.stringify(guide)
  assert.ok(!/api[_-]?key|secret|apikey|password/i.test(text))
})
