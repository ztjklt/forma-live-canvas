import test from 'node:test'
import assert from 'node:assert/strict'
import { keyStore } from '../server/credentials.js'
import { verifyReport, minutes } from '../server/minutes.js'
import { liveDeepOutline } from '../server/providers.js'
import { renderArtwork } from '../server/illustration.js'
import { reportSource, routeDefaults } from '../src/ai.js'
import { liveMarkdown } from '../src/live.js'

const rows = [
  { text: '以前出草图要两小时，这次三十分钟。', speaker: '发言人2', at: '00:05' },
  { text: '请先讨论再决定。', speaker: '发言人1', at: '00:09' },
]
const raw = {
  summary: '发言人2介绍草图的用时。',
  topics: [{ title: '用时变化', text: '出图从两小时缩短到三十分钟', refs: [1] }],
  actions: [],
  questions: [],
  decisions: [],
}
const env = { DEEPSEEK_API_KEY: 'demo-only-value' }
test('credential precedence, temporary override and removal never expose keys', async (t) => {
  const entries = Object.fromEntries(
    ['deepseek', 'openai', 'gemini', 'aliyun'].map((p) => {
      let saved = null
      return [
        p,
        {
          async setPassword(v) {
            saved = v
          },
          async getPassword() {
            return saved
          },
          async deleteCredential() {
            saved = null
          },
        },
      ]
    }),
  )
  const vault = keyStore(env, entries)
  await vault.load()
  const change = (action, secret, persist) => vault.change({ provider: 'deepseek', action, secret, persist })
  assert.equal(vault.status().deepseek.source, 'env')
  await change('save', 'saved-credential-test', true)
  await change('save', 'temporary-test-value', false)
  assert.equal(vault.status().deepseek.source, 'memory')
  assert.equal(vault.status().deepseek.tail, 'alue')
  assert.ok(!JSON.stringify(vault.status()).includes('temporary-test-value'))
  await change('remove')
  assert.equal(vault.status().deepseek.source, 'keychain')
  assert.equal(vault.env.DEEPSEEK_API_KEY, 'saved-credential-test')
  await change('remove')
  assert.equal(vault.env.DEEPSEEK_API_KEY, env.DEEPSEEK_API_KEY)
  await assert.rejects(
    vault.change({ provider: 'constructor', action: 'save', secret: 'invalid', persist: true }),
  )
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/models')
    assert.equal(opts.headers.Authorization, 'Bearer temporary-openai-test')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.body, undefined)
    return Response.json({ data: [{ id: 'gpt-live-transcribe' }, { id: 'unrelated-id' }] })
  })
  const checks = await vault.change({ action: 'test', provider: 'openai', secret: 'temporary-openai-test' })
  assert.deepEqual(
    checks.map((c) => c.listed),
    [true, false, false],
  )
  assert.ok(!JSON.stringify(checks).includes('unrelated'))
  assert.equal(vault.status().openai.enabled, false)
})
test('minutes require authentic citation indices and measurement evidence', () => {
  assert.deepEqual(verifyReport(raw, rows), raw)
  const item = raw.topics[0]
  for (const bad of [{ refs: [3] }, { refs: [2] }, { refs: [] }, { text: '十分钟' }, { text: '三十小时' }])
    assert.throws(() => verifyReport({ ...raw, topics: [{ ...item, ...bad }] }, rows))
  const [action] = verifyReport(
    { ...raw, actions: [{ text: '讨论', owner: '不存在', due: '下周', refs: [2] }] },
    rows,
  ).actions
  assert.equal(action.due, '')
  assert.equal(action.owner, '')
  assert.throws(() => verifyReport({ ...raw, summary: '发言人3介绍草图。' }, rows))
})
test('report export follows current transcript, never reuses citations after correction', () => {
  const session = { title: '创作', subtitle: '', records: rows, outline: [] }
  const { stamp } = reportSource(session)
  session.aiReport = { ...raw, stamp, model: 'deepseek-flash' }
  assert.match(liveMarkdown(session), /用时变化/)
  session.records = [{ ...rows[0], speaker: '林老师' }, rows[1]]
  assert.doesNotMatch(liveMarkdown(session), /用时变化/)
  assert.equal(routeDefaults({ deepseek: true, whisper: true, speakers: true }).speech, 'whisper-speakers')
  assert.equal(routeDefaults({ deepseek: true, openai: true }).minutes, 'deepseek-flash')
})
test('DeepSeek receives only labeled text and a permitted model for minutes', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    assert.equal(opts.headers.Authorization, 'Bearer ' + env.DEEPSEEK_API_KEY)
    const body = JSON.parse(opts.body)
    assert.equal(body.model, 'deepseek-flash')
    assert.deepEqual(JSON.parse(body.messages[1].content).records[0], {
      id: 1,
      speaker: rows[0].speaker,
      text: rows[0].text,
    })
    return Response.json({ choices: [{ message: { content: JSON.stringify(raw) } }] })
  })
  const input = {
    provider: 'deepseek',
    model: 'deepseek-flash',
    title: '访谈',
    records: rows.map((r) => ({ ...r, audio: 'private' })),
  }
  assert.equal((await minutes(env, input)).topics[0].text, raw.topics[0].text)
  await assert.rejects(minutes(env, { ...input, model: 'other' }))
})
test('preserve the live map on malformed or delayed output and never silently bypass credential failures', async (t) => {
  const input = {
    text: '我会先打开思路。',
    title: '访谈',
    previous: [{ label: '开场', points: ['从一幅画说起'] }],
  }
  let status = 200
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json(
      {
        choices: [
          {
            message: {
              content: JSON.stringify({ label: '草图', points: ['不存在的数字20元', '非常长'.repeat(15)] }),
            },
          },
        ],
      },
      { status },
    ),
  )
  const fallback = await liveDeepOutline(env, input)
  assert.ok(fallback.warning)
  assert.deepEqual(fallback.outline[0], input.previous[0])
  assert.equal(fallback.outline[1].label, '原文片段')
  status = 522
  const time = await liveDeepOutline(env, { ...input, text: rows[0].text })
  assert.ok(time.warning)
  assert.deepEqual(time.outline[1].points, ['以前 两小时', '这次 三十分钟'])
  status = 401
  await assert.rejects(liveDeepOutline(env, input), /401/)
})
test('illustration renderer only accepts typed, bounded primitives', () => {
  const shapes = [
    ['C', 7, -1, 0, 345, 100, 41],
    ['P', 4, -1, 0, 'M0 0 L300 200 H0 Z'],
    ['R', 3, 2, 2, 20, 200, 80, 30, 4],
  ]
  const url = renderArtwork({
    bg: 2,
    shapes: [...shapes, ['P', 1, 0, 0, 'M0 0"/><script>alert(1)</script>'], ['C', 3, 1, 1, 1, 'bad', 8]],
  })
  const svg = Buffer.from(url.split(',')[1], 'base64').toString()
  assert.doesNotMatch(svg, /script|bad/)
  assert.match(svg, /circle/)
  assert.throws(() => renderArtwork({ shapes: [['P', 0, 0, 0, '<script/>']] }))
})
