import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { textCanvas } from '../src/launch.js'
import {
  appendExcerpt,
  correctionPatch,
  correctionUndo,
  matchRanges,
  reviewMatches,
  splitAt,
  transcriptRows,
} from '../src/corrections.js'

const first = '如果末班车能晚开十分钟就好了。'
const second = '我不同意。'
const records = [
  { speaker: '发言人1', at: '00:01', to: '00:09', recorded: true, text: first + second },
  { speaker: '发言人2', at: '00:10', text: '我可以安排短驳车，方便大家回家。' },
  { speaker: '发言人1', at: '00:20', text: '谢谢你的提议。' },
]
const session = {
  writer: 'qwen',
  speech: 'whisper-speakers',
  records,
  autoArt: false,
  outline: [
    { label: '交通', points: [first + second] },
    { label: '接驳', points: [records[1].text] },
  ],
  sources: { 交通: [0, 2], 接驳: [1] },
  page: 0,
  photos: { 交通: null },
  pendingBatches: [[0, 1], [2]],
  aiReport: { stamp: 55 },
}
const split = { index: 0, speaker: '小荷', text: first, second, nextSpeaker: '林舟' }

test('Global rename and an individual exception preserve other names and the original source', () => {
  const renamed = correctionPatch(session, { index: 0, speaker: ' 小荷 ', text: records[0].text, all: true })
  assert.deepEqual(
    renamed.records.map((r) => r.speaker),
    ['小荷', '发言人2', '小荷'],
  )
  assert.equal(stageView({ ...session, ...renamed }).citations.交通.name, '小荷')
  const single = correctionPatch(
    { ...session, ...renamed },
    { index: 2, speaker: '小兰', text: records[2].text },
  )
  assert.deepEqual(
    single.records.map((r) => r.speaker),
    ['小荷', '发言人2', '小兰'],
  )
  assert.equal(session.records[0].speaker, '发言人1')
})

test('Splitting reindexes source links and outstanding work, invalidates obsolete quotes and supports undo', () => {
  const corrected = { ...session, ...correctionPatch(session, split) }
  assert.equal(
    corrected.records
      .slice(0, 2)
      .map((r) => r.text)
      .join(''),
    records[0].text,
  )
  for (const r of corrected.records.slice(0, 2)) {
    assert.equal(r.at, '00:01')
    assert.equal(r.to, '00:09')
    assert.equal(r.recorded, true)
  }
  assert.deepEqual(corrected.sources, { 交通: [0, 1, 3], 接驳: [2] })
  assert.deepEqual(corrected.pendingBatches, [[0, 1, 2], [3]])
  assert.equal(corrected.needsReview, true)
  assert.equal(corrected.aiReport, undefined)
  assert.equal(corrected.outline, session.outline)
  assert.equal(stageView(corrected).citations.交通, undefined)
  assert.equal(stageView(corrected).citations.接驳.name, '发言人2')
  const undo = { ...corrected, ...correctionUndo(session) }
  for (const key of Object.keys(session)) assert.deepEqual(undo[key], session[key])
})

test('An edited or hand-written outline is retained for explicit review', () => {
  for (const writer of ['local', 'excerpt', 'deepseek']) {
    const patch = correctionPatch({ ...session, writer, corrected: true }, split)
    assert.equal(patch.needsReview, true)
    assert.equal(patch.outline, session.outline)
  }
})

test('Recording excerpts are rebuilt with correct source rows and placed pictures', () => {
  let draft = { outline: [], sources: {} }
  records.forEach((r, i) => {
    draft = appendExcerpt(draft.outline, draft.sources, r, i)
  })
  const photos = { [draft.outline[1].label]: { src: 'local' } }
  const patch = correctionPatch({ ...session, ...draft, photos, writer: 'excerpt' }, split)
  assert.deepEqual(
    patch.outline.map((b) => b.from),
    ['小荷', '林舟', '发言人2', '发言人1'],
  )
  assert.deepEqual(Object.values(patch.sources), [[0], [1], [2], [3]])
  assert.equal(patch.photos[patch.outline[2].label].src, 'local')
})

test('Structured notes keep their headings and pasted dialogue retains original time metadata', async () => {
  const writer = 'excerpt',
    speech = 'local'
  const paste = await textCanvas({ text: '交通：末班车\n现场：照明\n交通：短驳车', writer })
  const corrected = correctionPatch(
    { ...paste, writer, speech },
    { index: 0, speaker: '林舟', text: '交通：地铁' },
  )
  assert.deepEqual(corrected.outline[0], { label: '交通', points: ['地铁', '短驳车'] })
  assert.deepEqual(corrected.sources, { 交通: [0, 2], 现场: [1] })
  const rows = transcriptRows([{ text: '[01:01:02] 林舟：你好。' }, { text: '交通：末班车' }])
  assert.deepEqual(rows, [{ text: '你好。', at: '01:01:02', speaker: '林舟' }, { text: '交通：末班车' }])
})

test('Caret splitting keeps spaces and punctuation and rejects empty halves or broken surrogate pairs', () => {
  assert.deepEqual(splitAt('你好。 我来了', 3), { text: '你好。', second: ' 我来了' })
  for (const i of [0, 1, 3, 5, 6]) assert.equal(splitAt(' 甲😀乙', i), null)
  assert.throws(() => correctionPatch(session, { ...split, nextSpeaker: '小荷' }), /不同/)
  assert.throws(() => correctionPatch(session, { ...split, text: ' ' }), /不能为空/)
})

test('Search highlights literal matches at the original UTF-16 offsets, retaining punctuation and full-width text', () => {
  const text = '🌙 ＡＩ+[]、AI+[] 与末班车，末班车。'
  for (const [query, values] of [
    [' ai+[] ', ['ＡＩ+[]', 'AI+[]']],
    ['末班车', ['末班车', '末班车']],
    ['🌙', ['🌙']],
    ['.*', []],
    [' ', []],
  ])
    assert.deepEqual(
      matchRanges(text, query).map(([a, b]) => text.slice(a, b)),
      values,
    )
  assert.deepEqual(matchRanges('㍿', '株式'), [[0, 1]])
})

test('Long transcript search intersects speaker and review filters without changing source indexes', () => {
  const rows = Array.from({ length: 160 }, (_, i) => ({
    text: i % 7 === 1 ? '末班车和接驳，末班车晚点了' : '员工通勤',
    speaker: ['许言', '林舟', '陈晨', ''][i % 4],
    speakerReview: i % 11 === 1 ? 'uncertain' : undefined,
  }))
  const query = '末班车'
  assert.equal(reviewMatches(rows, { query }).length, 23)
  assert.deepEqual(
    reviewMatches(rows, { query, speaker: '林舟' }).map((r) => r.index),
    [1, 29, 57, 85, 113, 141],
  )
  assert.equal(reviewMatches(rows, { speaker: '' }).length, 40)
  assert.deepEqual(reviewMatches(rows, { query, speaker: '林舟', pending: true }), [
    {
      index: 1,
      ranges: [
        [0, 3],
        [7, 10],
      ],
    },
  ])
  assert.equal(reviewMatches(rows, { query: '地铁' }).length, 0)
  assert.equal(reviewMatches(rows).length, 160)
})
