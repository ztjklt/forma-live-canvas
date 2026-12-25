import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseStyle,
  styleId,
  systemFor,
  specimen,
  systems,
  styleTokens,
  validateStyle,
} from '../src/visualSystem.js'
import { designPrompt } from '../src/visualPrompt.js'
import { liveMap } from '../src/live.js'
import { phraseWindow, segmenter } from '../server/speech.js'
import { fromTranscript } from '../server/providers.js'

test('Style packages round-trip without exposing a name or the design brief on the wire', () => {
  assert.equal(Object.keys(systems).length, 5)
  for (const data of [...Object.values(systems), specimen]) {
    const json = JSON.stringify(data)
    const parsed = parseStyle('```json\n' + json + '\n```')
    assert.deepEqual(parsed, data)
    const id = styleId(parsed)
    assert.equal(id.includes(parsed.name), false)
    assert.deepEqual(systemFor(id), { ...parsed, name: '自定义' })
    assert.equal(systemFor(id + '-'), undefined)
    assert.ok(styleTokens(id)['data-visual'])
    assert.ok(designPrompt('草木', data).includes(JSON.stringify(data, null, 2)))
  }
})
test('A visual package is bounded data, including when pasted as multibyte text', () => {
  for (const edit of [
    { format: 'zhiyu.visual.v2' },
    { name: '<img>' },
    { css: 'body{}' },
    { layout: 'javascript:alert()' },
    { colors: { ...specimen.colors, ink: specimen.colors.page } },
    { colors: { ...specimen.colors, primary: 'url(https://example.org)' } },
    { motion: { ...specimen.motion, camera: 1101 } },
    { motion: { ...specimen.motion, wire: 'http' } },
  ])
    assert.throws(() => validateStyle({ ...specimen, ...edit }))
  assert.throws(() => parseStyle('织'.repeat(6000)), /16 KB/)
  assert.equal(systemFor('__proto__'), undefined)
})
test('Two perspectives align across the center, a third only offsets its own column', () => {
  const outline = ['赞同', '反对', '其他'].map((label) => ({ label, points: ['条件和论据', '解释'] }))
  const columns = (n) =>
    liveMap({ title: '讨论', outline: outline.slice(0, n) })
      .filter((v) => v.kind === 'branch')
      .map((v) => v.y)
  assert.deepEqual(columns(2), [0, 0])
  assert.equal(columns(3)[1], 0)
  assert.ok(columns(3)[0] < 0 && columns(3)[2] > 0)
})
test('Long phrases are limited to prerecorded solo audio and do not change microphone latency', () => {
  assert.deepEqual(phraseWindow('whisper', true), [8, 125])
  assert.deepEqual(phraseWindow('whisper', false), [15, 230])
  assert.deepEqual(phraseWindow('whisper-speakers', false), [4, 125])
  const hits = []
  const flow = segmenter(
    () => {},
    (a, b) => hits.push([a, b]),
    ...phraseWindow('whisper', false),
  )
  for (let i = 0; i < 231; i++) flow.frame(Buffer.from([0, 10]))
  flow.finish()
  assert.deepEqual(hits, [
    [0, 23],
    [23, 23.1],
  ])
})
test('A made-up number is removed without losing a separate supported point or accepting oversized labels', async (t) => {
  let branches = [
    { label: '支持', points: ['有能力再承担', '转账998元'] },
    { label: '长到不适合投屏的分支', points: ['附带理由'] },
  ]
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ branches }) } }] }),
  )
  const run = () =>
    fromTranscript(
      { DEEPSEEK_API_KEY: 'mock' },
      { provider: 'deepseek', title: '分担', text: '有能力再承担' },
    )
  assert.deepEqual((await run()).outline, [{ label: '支持', points: ['有能力再承担'] }])
  branches = branches.slice(1)
  await assert.rejects(run(), /标题无效或重复 1/)
})

import { audition } from '../src/launch.js'
test('The report can pass an editable map but no commands, credentials, identity or audio', () => {
  const content = {
    title: '一周的开始',
    outline: [{ label: '周日', points: ['看日历'], photo: 'https://invalid' }],
  }
  const handoff = (patch) =>
    audition('#outline=' + encodeURIComponent(JSON.stringify({ ...content, ...patch })))
  const result = handoff({
    speech: 'openai',
    writer: 'deepseek',
    recordNow: true,
    saving: true,
    id: 'other',
    audioFile: 'malicious',
    records: [{ text: 'other' }],
  })
  assert.equal(result.speech, 'local')
  assert.equal(result.writer, 'local')
  assert.equal(result.recordNow, undefined)
  assert.equal(result.saving, false)
  assert.equal(result.id, undefined)
  assert.deepEqual(result.records, [])
  assert.deepEqual(result.outline, [{ label: '周日', points: ['看日历'] }])
  assert.equal(handoff({ title: 'a\nb' }), undefined)
  assert.equal(handoff({ outline: [] }), undefined)
  assert.equal(handoff({ outline: [...content.outline, ...content.outline] }), undefined)
  assert.equal(audition('#outline=%e0'), undefined)
})
