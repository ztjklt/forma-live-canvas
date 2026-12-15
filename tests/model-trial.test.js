import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeMeter } from '../server/usage.js'
import { jsonResponse } from '../server/providers.js'

test('Responses text estimates count each cache read, short write and extended write once', () => {
  const m = makeMeter(null)
  const usage = {
    input_tokens: 12000,
    output_tokens: 200,
    input_tokens_details: {
      cached_tokens: 4000,
      cache_write_tokens: 7000,
      cache_write_tokens_details: { ttl_30m_tokens: 6000, ttl_12h_tokens: 1000 },
    },
  }
  for (const model of ['gpt-6-luna', 'gpt-6.3-astra']) m.add({ provider: 'openai', model, usage })
  const expected = (1000 * 8.1 + 4000 * 0.41 + 6000 * 10.125 + 1000 * 20.25 + 200 * 40.5) / 1e6
  assert(Math.abs(m.report().providers.openai.cost - expected) < 1e-10)
  m.add({ provider: 'openai', model: 'gpt-6.3-astra', usage: { ...usage, input_tokens: 999 } })
  assert.equal(m.report().providers.openai.unpriced, 1)
})
test('Gemini Flash December introductory price changes in January, reasoning included only once', () => {
  const usage = {
    promptTokenCount: 1000,
    cachedContentTokenCount: 400,
    totalTokenCount: 1300,
    candidatesTokenCount: 170,
    thoughtsTokenCount: 130,
  }
  const calc = (model, at) => {
    const m = makeMeter(null)
    m.add({ provider: 'gemini', usage, model, at: Date.parse(at) })
    return m.report().providers.gemini
  }
  const dec = calc('gemini-3.8-flash', '2026-12-15')
  assert.equal(dec.tokens, 1300)
  assert.equal(dec.cost, (600 * 0.75 + 400 * 0.075 + 300 * 3.75) / 1e6)
  assert.equal(calc('gemini-3.8-flash', '2027-01-03').cost, dec.cost * 2)
  assert.equal(calc('gemini-4-carbon', '2026-12-15').cost, (600 * 4 + 400 * 0.2 + 300 * 20) / 1e6)
  assert.equal(calc('gemini-4-carbon', '2027-01-13').unpriced, 1)
})
test('Trial uses JSON mode with explicit reasoning while preserving structured requests', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    calls.push(JSON.parse(o.body))
    return Response.json({
      output: [{ content: [{ type: 'output_text', text: '{}' }] }],
      candidates: [{ content: { parts: [{ text: '{}' }] } }],
    })
  })
  const base = { prompt: '只返回 JSON', data: { text: '例句' }, max: 900 }
  await jsonResponse({ OPENAI_TEXT_MODEL: 'gpt-6-luna' }, 'openai', { ...base, effort: 'none' })
  await jsonResponse({ GEMINI_TEXT_MODEL: 'gemini-3.8-flash' }, 'gemini', { ...base, effort: 'low' })
  await jsonResponse({}, 'openai', { ...base, format: { type: 'object' } })
  assert.equal(calls[0].input[0].content, base.prompt)
  assert.equal(calls[0].text.format.type, 'json_object')
  assert.equal(calls[0].reasoning.effort, 'none')
  assert.equal(calls[0].max_output_tokens, 900)
  assert.equal(calls[1].generationConfig.thinkingConfig.thinkingLevel, 'LOW')
  assert.equal(calls[2].text.format.type, 'json_schema')
  assert.equal(calls[2].instructions, base.prompt)
  assert.equal(calls[2].reasoning, undefined)
})

test('Text quotes for Sol, Neon and Hydrogen use the applicable read and write rates', () => {
  const usage = {
    input_tokens: 2000,
    output_tokens: 100,
    input_tokens_details: { cache_write_tokens: 1000, cached_tokens: 500 },
  }
  for (const [model, read] of [
    ['gpt-6-sol', 0.2],
    ['gpt-6.2-sol', 0.1],
  ]) {
    const m = makeMeter(null)
    m.add({ provider: 'openai', model, usage })
    assert.equal(m.report().providers.openai.cost, (500 * 2 + 500 * read + 1000 * 2.5 + 100 * 10) / 1e6)
  }
  for (const [model, price] of [
    ['gemini-4-neon', 3],
    ['gemini-4-hydrogen', 1.5],
  ]) {
    const m = makeMeter(null)
    m.add({
      provider: 'gemini',
      model,
      usage: { promptTokenCount: 1000, cachedContentTokenCount: 200, totalTokenCount: 1200 },
      at: Date.parse('2026-12-15'),
    })
    assert.equal(m.report().providers.gemini.cost, (800 * price + 200 * price * 0.05 + 200 * 5 * price) / 1e6)
  }
})

import { visualStrategy, needsArbitration } from '../server/visualStrategy.js'
test('The trial routes by task without changing credentials, defaults or the evidence gate', async () => {
  const env = Object.freeze({ OPENAI_TEXT_MODEL: 'original' })
  const calls = []
  const responder = async (options, provider, { model, effort }) => {
    calls.push([provider, model, effort])
    return { label: '公园开放', points: [], events: [], proposals: [], groups: [], candidates: [] }
  }
  const plan = visualStrategy(env, 'gpt-6.2-sol', responder)
  const text = '公园明天正常开放。'
  const input = { engineVersion: 2, title: '现场', topicIndex: [], turns: [{ ref: 0, text }], text }
  await plan.draft(input)
  await plan.repair(input)
  await plan.arbitrate(input)
  const gate = { provider: 'deepseek', approved: true }
  await plan.group({
    ...gate,
    independentRelations: true,
    topics: [
      { id: 't1', label: '公园开放', sample: '公园明天正常开放', owner: 't1' },
      { id: 't2', label: '开馆日期', sample: '周六正常开馆', owner: 't2' },
    ],
  })
  const link = {
    ...gate,
    turns: [{ id: 'u1', text, fresh: true }],
    points: [
      { id: 'p1', label: '公园', turn: 'u1', text: '公园明天正常开放', owner: 't1' },
      { id: 'p2', label: '开放日期', turn: 'u1', text: '明天正常开放', owner: 't2' },
    ],
  }
  await plan.relations(link)
  await assert.rejects(plan.relations({ ...link, approved: false }))
  assert.deepEqual(calls, [
    ['openai', 'gpt-6.2-sol', 'low'],
    ['deepseek', 'deepseek-flash', undefined],
    ['openai', 'gpt-6.3-astra', 'low'],
    ['openai', 'gpt-6.2-sol', 'low'],
    ['gemini', 'gemini-3.8-flash', 'low'],
  ])
  assert.equal(env.OPENAI_TEXT_MODEL, 'original')
  assert.throws(() => visualStrategy(env, 'unapproved'))
  const rejected = ['立场或限定待核', '标题立场待核']
  assert.equal(needsArbitration({ audit: { accepted: [], rejected } }), true)
  assert.equal(needsArbitration({ audit: { accepted: [{}], rejected } }), false)
})
