import test from 'node:test'
import assert from 'node:assert/strict'
import { archiveMessage, archiveName, canvasData } from '../src/sessions.js'
import { reportSource } from '../src/ai.js'

const canvas = {
  id: 'local-archive-test',
  title: '小组访谈',
  outline: [{ label: '主题', points: ['河边散步'] }],
  records: [{ at: '00:18', text: '河边散步', heard: '和边散步' }],
  sources: { 主题: [0] },
  hints: '沿江公园',
  reviews: [{ captionCheck: true, text: '和边散步' }],
  summaryReview: '请核对地点',
  archiveRef: 'sample',
  desk: { notes: '讲者手记', hideNames: true, ideas: [], sceneMode: 'interview' },
  positions: { topic: { x: 130, y: 411 } },
  theme: 'paper',
  pendingBatches: [[0]],
  speech: 'whisper-speakers',
  writer: 'excerpt',
}

test('A saved version keeps reviewed captions, transcript corrections and private notes, never live commands or credentials', () => {
  const data = canvasData({
    ...canvas,
    recordNow: true,
    openDesk: true,
    sample: '声音',
    audioFile: '录音',
    apiKey: '模拟凭证',
    socket: {},
    desk: { ...canvas.desk, token: '密钥', pending: '未上屏', qr: '配对' },
  })
  assert.deepEqual(data, { ...canvas, saving: true, page: 0 })
  assert.doesNotMatch(JSON.stringify(data), /未上屏|模拟凭证|密钥|配对|录音|声音/)
})

test('A copy keeps the presentation title and the existing report source fingerprint', () => {
  const original = reportSource(canvas)
  const restored = canvasData({
    ...canvas,
    id: 'copy-id',
    restoredFrom: '修订稿',
    aiReport: { stamp: original.stamp },
  })
  assert.equal(restored.restoredFrom, '修订稿')
  assert.equal(reportSource(restored).stamp, restored.aiReport.stamp)
  assert.equal(canvasData({ ...canvas, page: 994 }).page, 0)
})

test('Broken payloads and stale pending references fail without turning into empty canvases', () => {
  for (const patch of [
    { id: null },
    { outline: [{ points: [] }] },
    { records: [null] },
    { pendingBatches: [[9]] },
    { library: [{}] },
  ]) {
    assert.throws(() => canvasData({ ...canvas, ...patch }), /不完整/)
  }
})

test('Version names are bounded and errors do not leak database internals', () => {
  assert.equal(archiveName('  阶段一  '), '阶段一')
  for (const invalid of [null, '  ', '换\n行', '误\u202e导', '超'.repeat(43)])
    assert.throws(() => archiveName(invalid))
  assert.throws(() => archiveName('字'.repeat(12), 11))
  assert.match(archiveMessage({ name: 'QuotaExceededError' }), /空间不足/)
  assert.doesNotMatch(archiveMessage(Error('private user data')), /private/)
})
