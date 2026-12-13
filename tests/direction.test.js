import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { styles } from '../src/visuals.js'
import { artInstruction, directionFor } from '../src/artDirection.js'
import { cover, recognize } from '../server/providers.js'
import { illustrate } from '../server/illustration.js'
import { makeMeter } from '../server/usage.js'

test('Every selectable style reaches each provider with separate cover and branch composition rules', async (t) => {
  const meter = makeMeter(null)
  const env = { meter, DEEPSEEK_API_KEY: 'test' }
  const subject = '河边的露天音乐会'
  let body
  const shapes = {
    bg: 0,
    shapes: [
      ['C', 4, 5, 1, 126, 234, 35],
      ['C', 9, 3, 2, 111, 101, 34],
      ['P', 4, -1, 0, 'M0 300 L200 340 L500 400Z'],
    ],
  }
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    body = JSON.parse(o.body)
    if (url.includes('deepseek'))
      return Response.json({
        choices: [{ message: { content: JSON.stringify(shapes) } }],
        usage: { prompt_tokens: 220, completion_tokens: 82, total_tokens: 302 },
      })
    if (url.includes('googleapis'))
      return Response.json({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw==' } }] } }],
        usageMetadata: {
          promptTokenCount: 102,
          candidatesTokenCount: 500,
          thoughtsTokenCount: 50,
          totalTokenCount: 652,
          candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 500 }],
        },
      })
    return Response.json({
      data: [{ b64_json: 'iVBORw==' }],
      usage: { total_tokens: 1000, input_tokens: 100, output_tokens: 900 },
    })
  })
  const briefs = new Set()
  for (const { id, name } of styles) {
    const input = { title: subject, theme: id, placement: 'point' }
    const rules = artInstruction(id, 'point')
    briefs.add(rules)
    assert.ok(rules.includes(name))
    assert.match(rules, /分支小图/)
    assert.match(artInstruction(id, 'cover'), /中心封面/)
    await cover(env, 'openai', input)
    assert.ok(body.prompt.startsWith(rules))
    assert.ok(body.prompt.endsWith(JSON.stringify({ subject })))
    assert.equal(body.n, 1)
    assert.equal(body.quality, 'low')
    await cover(env, 'gemini', input)
    assert.equal(body.systemInstruction.parts[0].text, rules)
    assert.equal(body.contents[0].parts[0].text, JSON.stringify({ subject }))
    const url = await illustrate(env, input)
    assert.equal(body.messages[0].role, 'system')
    assert.ok(body.messages[0].content.startsWith(rules))
    assert.ok(!body.messages[0].content.includes(subject))
    assert.equal(JSON.parse(body.messages[1].content).topic, subject)
    const svg = Buffer.from(url.split(',')[1], 'base64').toString()
    assert.ok(svg.includes(directionFor(id).palette[4]))
    assert.equal(svg.includes('feDisplacementMap'), id === 'sketch')
  }
  assert.equal(briefs.size, styles.length)
  assert.equal(directionFor('__proto__'), directionFor('studio'))
  const { openai, gemini, deepseek } = meter.report().providers
  assert.equal(openai.tokens, styles.length * 1000)
  assert.equal(openai.images, styles.length)
  assert.ok(Math.abs(openai.cost - styles.length * 0.0275) < 0.00000001)
  assert.equal(gemini.tokens, styles.length * 652)
  assert.equal(gemini.images, styles.length)
  assert.ok(Math.abs(gemini.cost - styles.length * 0.030201) < 0.00000001)
  assert.equal(deepseek.tokens, styles.length * 302)
  assert.equal(deepseek.calls, styles.length)
})
test('usage persists only numeric totals, estimates cached text and keeps unpriced results explicit', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'forma-meter-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'meter.json')
  const meter = makeMeter(path)
  const input = {
    provider: 'deepseek',
    model: 'deepseek-flash',
    at: Date.parse('2026-12-12T08:00:00Z'),
    usage: {
      prompt_tokens: 100,
      prompt_cache_hit_tokens: 30,
      completion_tokens: 10,
      raw: 'private information',
    },
  }
  meter.add(input)
  meter.add({ ...input, at: Date.parse('2026-12-07T08:00:00Z') })
  meter.add({ provider: 'openai', model: 'gpt-4o-mini', usage: { input_tokens: 612, output_tokens: 78 } })
  meter.add({ provider: 'openai', model: 'test-only' })
  meter.add({ provider: 'gemini', model: 'unknown', usage: { totalTokenCount: 345 } })
  const { deepseek, openai, gemini } = makeMeter(path).report().providers
  assert.ok(Math.abs(deepseek.cost - 0.0003318) < 1e-10)
  assert.ok(Math.abs(openai.cost - 0.0001386) < 1e-10)
  assert.equal(openai.unpriced, 1)
  assert.equal(openai.missing, 1)
  assert.equal(gemini.unpriced, 1)
  assert.equal(gemini.tokens, 345)
  assert.doesNotMatch(readFileSync(path, 'utf8'), /private information|raw|gpt-4o-mini/)
})
test('failed requests are visible and never trigger a second paid generation', async (t) => {
  const meter = makeMeter(null)
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 402 }))
  await assert.rejects(cover({ meter }, 'gemini', { title: 'test', theme: 'sketch' }), /余额/)
  assert.equal(meter.report().providers.gemini.failed, 1)
  assert.equal(globalThis.fetch.mock.calls.length, 1)
})
test('Gemini speech counts its response metadata and duration without retaining any audio', async (t) => {
  const meter = makeMeter(null)
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      usageMetadata: { promptTokenCount: 42, totalTokenCount: 50 },
      candidates: [{ content: { parts: [{ text: '测试' }] } }],
    }),
  )
  await recognize({ meter }, Buffer.alloc(48000), '测试')
  const { gemini } = meter.report().providers
  assert.equal(gemini.tokens, 50)
  assert.equal(gemini.seconds, 1)
  assert.equal(gemini.unpriced, 0)
})
