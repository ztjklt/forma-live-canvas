import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { segmenter, connectSpeech, transcriptionSettings } from '../server/speech.js'
import { wav, services, cover, summarize } from '../server/providers.js'
import { makeMeter } from '../server/usage.js'
const speech = Buffer.alloc(4800, 9),
  quiet = Buffer.alloc(4800)
class Socket extends EventEmitter {
  readyState = 1
  messages = []
  send(msg) {
    this.messages.push(JSON.parse(msg))
  }
  event(item) {
    this.emit('message', JSON.stringify(item))
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
}
test('Silence is not sent alone. Preserve pre-roll, stop on silence and cap long turns', () => {
  let n = 0,
    turns = []
  const input = segmenter(
    () => n++,
    () => {
      turns.push(n)
      n = 0
    },
  )
  const play = (buf, n) => {
    for (let i = 0; i < n; i++) input.frame(buf)
  }
  play(quiet, 15)
  assert.equal(n, 0)
  play(speech, 2)
  play(quiet, 6)
  play(speech, 127)
  input.finish()
  assert.deepEqual(turns, [11, 125, 2])
  assert.equal(wav(speech).readUInt32LE(24), 24000)
  assert.equal(wav(speech).readUInt32LE(40), 4800)
})
test('No keys by default. Mixed-language context and Chinese keyword spelling', () => {
  assert.deepEqual(services({}), { openai: false, gemini: false })
  const settings = transcriptionSettings('林知夏、Forma，<GPT>；ASR')
  assert.equal(settings.model, 'gpt-live-transcribe')
  assert.deepEqual(transcriptionSettings('产品\r名称').keywords, ['产品', '名称'])
  assert.deepEqual(settings.languages, ['zh-cn', 'en'])
  assert.deepEqual(settings.keywords, ['林知夏', 'Forma', 'GPT', 'ASR'])
})
test('Mock realtime socket delivers partials but commits final turns in audio order', () => {
  const client = new Socket()
  let remote
  class Mock extends Socket {
    constructor() {
      super()
      remote = this
    }
  }
  const meter = makeMeter(null)
  connectSpeech(client, { meter }, 'openai', '中文', Mock)
  remote.emit('open')
  assert.equal(remote.messages[0].session.type, 'transcription')
  remote.event({ type: 'session.updated' })
  for (const id of ['a', 'b']) {
    client.emit('message', speech, true)
    for (let i = 0; i < 6; i++) client.emit('message', quiet, true)
    remote.event({ type: 'input_audio_buffer.committed', item_id: id })
  }
  client.emit('message', Buffer.from('stop'), false)
  remote.event({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'b', delta: '未完' })
  remote.event({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'b',
    transcript: '第二句',
    usage: { type: 'duration', seconds: 1 },
  })
  assert.equal(client.messages[1].partial, '未完')
  assert.ok(!client.messages.some((m) => m.final))
  remote.event({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'a',
    transcript: '第一句',
    usage: { type: 'tokens', input_tokens: 8, output_tokens: 2, total_tokens: 10 },
  })
  assert.deepEqual(client.messages.slice(2), [
    { final: '第一句', id: 'a', at: 0 },
    { final: '第二句', id: 'b', at: 0.7 },
    { end: true },
  ])
  const stats = meter.report().providers.openai
  assert.equal(stats.calls, 2)
  assert.equal(stats.tokens, 10)
  assert.equal(stats.seconds, 1.7)
})
test('Gemini final segment drains on stop with WAV and transcription context', async (t) => {
  let body
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    body = JSON.parse(options.body)
    return Response.json({ candidates: [{ content: { parts: [{ text: '湖面上只有一叶小舟。' }] } }] })
  })
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  connectSpeech(client, {}, 'gemini', '一叶小舟')
  client.emit('message', speech, true)
  client.emit('message', Buffer.from('stop'), false)
  await closed
  const parts = body.contents[0].parts
  assert.equal(Buffer.from(parts[1].inlineData.data, 'base64').subarray(0, 4).toString(), 'RIFF')
  assert.match(parts[0].text, /一叶小舟/)
  assert.equal(client.messages[1].final, '湖面上只有一叶小舟。')
})
for (const provider of ['gemini', 'openai']) {
  test('Mock ' + provider + ' outline and cover preserve order and reject unsupported numbers', async (t) => {
    const first = { label: '行程', points: ['坐船游湖'] }
    const second = { label: '路费', points: ['单程 20 元'] }
    const reply = { branches: [second, first] }
    t.mock.method(globalThis, 'fetch', async (_url, opts) => {
      const body = JSON.parse(opts.body)
      const text = JSON.stringify(reply)
      const image = body.n || body.generationConfig?.responseModalities
      return Response.json(
        provider === 'gemini'
          ? {
              candidates: [
                {
                  content: {
                    parts: [image ? { inlineData: { mimeType: 'image/png', data: 'iVBORw==' } } : { text }],
                  },
                },
              ],
            }
          : image
            ? { data: [{ b64_json: 'iVBORw==' }] }
            : { output: [{ content: [{ type: 'output_text', text }] }] },
      )
    })
    const args = { title: '湖边', text: '单程 20 元', previous: [first] }
    assert.deepEqual(await summarize({}, provider, args), [first, second])
    assert.match(await cover({}, provider, args), /^data:image\/png/)
    await assert.rejects(() => summarize({}, provider, { ...args, text: '单程 40 元' }), /原文没有/)
    reply.branches = [second]
    await assert.rejects(() => summarize({}, provider, args), /变化较大/)
  })
}
