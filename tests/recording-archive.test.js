import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { creditLine, glossary, recordingGroups, appendRecording } from '../src/terms.js'
import { fromTranscript } from '../server/providers.js'
import { readFixture } from '../server/archive.js'
const pack = JSON.parse(fs.readFileSync(new URL('../src/listeningRuns.json', import.meta.url)))
test('Corrections use only explicitly assigned variants, scoped to one session', () => {
  const book = glossary('良渚=梁祖/梁主，玉琮=玉丛，王虹')
  assert.equal(book.prompt, '良渚、玉琮、王虹')
  assert.equal(book.correct('两组梁主的玉丛，梁祖，王洪'), '两组良渚的玉琮，良渚，王洪')
  assert.equal(glossary('良渚=梁主、梁祖=梁主').correct('梁主'), '梁主')
  assert.equal(glossary().correct('梁祖'), '梁祖')
  assert.equal(glossary('正则=字符.').correct('字符甲'), '字符甲')
  assert.equal(creditLine('作词曲 李小明'), true)
  assert.equal(creditLine('作词曲很重要'), false)
  assert.equal(creditLine('你听过作词曲 李小明这段歌词吗'), false)
})
test('A restored interrupted file keeps all row indices and the 12,000 character limit', () => {
  const records = Array.from({ length: 37 }, (_, i) => ({ text: '织'.repeat(401 + i) }))
  const ids = records.map((x, i) => i)
  const groups = recordingGroups(records, ids)
  assert.equal(groups.length, 2)
  assert.deepEqual(groups.flat(), ids)
  assert.ok(groups.every((g) => g.map((i) => records[i].text).join('\n').length <= 12000))
  const item = { label: '实验设计方案', points: ['一个观点'] }
  const merged = appendRecording([item], [item, item])
  assert.deepEqual(
    merged.map((r) => r.label),
    ['实验设计方案', '实验设计·2', '实验设计·3'],
  )
})
test('All four rounds retain their outcomes. Every recent branch can locate a real segment', () => {
  assert.equal(pack.length, 7)
  assert.equal(
    pack.flatMap((p) => p.runs.flatMap((r) => Object.values(r))).filter((x) => x?.outline).length,
    83,
  )
  for (const sample of pack) {
    assert.equal(sample.runs.length, 4)
    assert.ok(sample.duration >= 840 && sample.duration <= 1200)
    assert.match(sample.sha, /^[a-f0-9]{64}$/)
    for (const result of Object.values(sample.runs[3])) {
      assert.equal(result.summaryReview, '')
      assert.ok(result.outline.flatMap((x) => x.points).length >= 5)
      if (sample.mode === 'debate') assert.equal(result.outline.length, 2)
      for (const b of result.outline) {
        assert.ok(result.anchors[b.label]?.length)
        assert.ok(
          result.anchors[b.label].every((n) => Number.isInteger(n) && n >= 0 && n < sample.capture[1].lines),
        )
      }
    }
  }
  assert.doesNotMatch(JSON.stringify(pack), /data:audio|sk-proj-|听写密钥|"records":/)
})
test('Only known local test fixture names are accepted by the player', async () => {
  for (const id of ['../../some-file', 'b4.mp3', {}, ['s1']]) {
    const code = await readFixture({ id, part: 'audio' }, null, (n) => n)
    assert.equal(code, 400)
  }
  assert.equal(await readFixture({ id: 'b4', part: 'env' }, null, (n) => n), 400)
})
test('A weak debate gets one correction, not an automatic cascade or a one-sided map', async (t) => {
  let hits = 0
  const branch = { label: '固定出发', points: ['早晨统一安排集合', '约定地点乘车出发'], refs: [1, 2] }
  const other = { label: '各自前往', points: ['自行乘车时间更灵活', '可沿途接应朋友'], refs: [3, 4] }
  const text = [
    '早晨统一安排集合',
    '约定地点乘车出发',
    '自行乘车时间更灵活',
    '可沿途接应朋友',
    '讨论'.repeat(600),
  ].join('\n')
  let rescue = true
  t.mock.method(globalThis, 'fetch', async () => {
    hits++
    const branches = hits === 2 && rescue ? [branch, other] : [branch]
    return Response.json({ choices: [{ message: { content: JSON.stringify({ branches }) } }] })
  })
  const get = () =>
    fromTranscript(
      { DEEPSEEK_API_KEY: 'mock' },
      { provider: 'deepseek', title: '出发', text, sceneMode: 'debate' },
    )
  const good = await get()
  assert.equal(hits, 2)
  assert.equal(good.retried, true)
  assert.deepEqual(good.anchors['各自前往'], [2, 3])
  rescue = false
  await assert.rejects(get(), /双方论据不完整/)
  assert.equal(hits, 4)
})
