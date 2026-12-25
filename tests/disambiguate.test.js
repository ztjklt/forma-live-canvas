import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { disambiguate, findAmbiguity, validateChoice } from '../server/disambiguate.js'
import { connectSpeech } from '../server/speech.js'

class Socket extends EventEmitter {
  readyState = 1
  messages = []
  send(msg) {
    this.messages.push(JSON.parse(msg))
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
  frame(voice = 8, silence = 8) {
    for (let i = 0; i < voice; i++) this.emit('message', Buffer.alloc(4800, 9), true)
    for (let i = 0; i < silence; i++) this.emit('message', Buffer.alloc(4800), true)
  }
}

test('homophone matcher and validator only permit a same-length in-span swap', () => {
  const sentence = '该条例已废纸，但不影响 9.3% 的权利'
  const span = findAmbiguity(sentence)
  assert.equal(span.heard, '废纸')
  assert.deepEqual(span.candidates, ['废止', '废纸'])
  assert.equal(validateChoice(sentence, span, '废止').text, '该条例已废止，但不影响 9.3% 的权利')
  assert.equal(validateChoice(sentence, span, '权利'), null)
  assert.equal(validateChoice(sentence, span, '废止了'), null)
  assert.equal(
    validateChoice('不取 9.3%', { start: 0, end: 2, heard: '不取', candidates: ['不取', '取消'] }, '取消'),
    null,
    'negation changes are rejected even for a same-length in-span swap',
  )
  assert.equal(findAmbiguity('今天讨论正常议题'), null)
})

test('disambiguate applies an evidence-preserving choice and records an audit', async () => {
  const env = { DEEPSEEK_API_KEY: 'mock' }
  let sent
  const fixed = await disambiguate(
    env,
    '该条款自本月起废纸',
    { prompt: '涉及：条例、废止', recent: [{ text: '会议讨论旧规废止' }] },
    async (_env, provider, body) => {
      sent = { provider, body }
      return { choice: '废止', reason: '上下文是法规条款' }
    },
  )
  assert.equal(fixed.text, '该条款自本月起废止')
  assert.equal(fixed.audit.heard, '废纸')
  assert.equal(fixed.audit.choice, '废止')
  assert.equal(fixed.audit.provider, 'deepseek')
  assert.equal(sent.body.model, 'deepseek-flash')
  assert.match(sent.body.data.context, /旧规废止/)
})

test('uncertain, invalid or failed model calls keep the original transcript', async () => {
  const env = { DEEPSEEK_API_KEY: 'mock' }
  const mock = (answer) => async () => answer
  assert.equal(await disambiguate(env, '这批废纸要处理', {}, mock({ choice: '', reason: '' })), null)
  assert.equal(await disambiguate(env, '这批废纸要处理', {}, mock({ choice: '权力', reason: '' })), null)
  assert.equal(await disambiguate(env, '这批废纸要处理', {}, async () => { throw Error('offline') }), null)
})

test('local speech path only consults disambiguation for homophones and keeps an audit', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  let calls = 0
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    worker: (_, __, ready) => {
      ready()
      return {
        setContext() {},
        stop() {},
        async run() {
          return { text: calls++ === 0 ? '今天讨论出行计划' : '该条款自本月起废纸' }
        },
      }
    },
    disambiguate: async (_env, text) => {
      assert.match(text, /废纸/)
      return {
        text: '该条款自本月起废止',
        audit: { kind: 'homophone', heard: '废纸', choice: '废止', reason: '法规语境' },
      }
    },
  })
  client.frame()
  client.frame()
  client.emit('message', Buffer.from('stop'), false)
  await closed
  const finals = client.messages.filter((m) => m.final)
  assert.equal(finals.length, 2)
  assert.equal(finals[0].final, '今天讨论出行计划')
  assert.equal(finals[1].final, '该条款自本月起废止')
  assert.equal(finals[1].heard, '废纸')
  assert.equal(finals[1].audit.choice, '废止')
  assert.equal(client.messages.at(-1).end, true)
})
