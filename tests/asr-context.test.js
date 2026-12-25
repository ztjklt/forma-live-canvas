import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { glossary } from '../src/terms.js'
import { mergeHints, parseTermFile } from '../src/termPresets.js'
import { buildAsrContext, extractTerms, parseContextFrame } from '../server/asrContext.js'
import { connectSpeech } from '../server/speech.js'

class Socket extends EventEmitter {
  readyState = 1
  data = []
  send(o) {
    this.data.push(Buffer.isBuffer(o) ? o : JSON.parse(o))
  }
  event(e) {
    this.emit('message', JSON.stringify(e))
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
  feed(n = 1, value = 0) {
    for (let i = 0; i < n; i++) {
      const buf = Buffer.alloc(4800)
      for (let j = 0; j < buf.length; j += 2) buf.writeInt16LE(value, j)
      this.emit('message', buf, true)
    }
  }
  context(payload) {
    this.emit('message', Buffer.from('context:' + JSON.stringify(payload)), false)
  }
  stop() {
    this.emit('message', Buffer.from('stop'), false)
  }
}

test('glossary accepts technical terms and escapes regexp metacharacters', () => {
  const book = glossary('CPI=西皮艾,DeepSeek=深度求索,GPT-4o=基皮提四欧,字符.=正则')
  assert.equal(book.prompt, 'CPI、DeepSeek、GPT-4o')
  assert.equal(book.correct('西皮艾同比上涨'), 'CPI同比上涨')
  assert.equal(book.correct('深度求索发布模型'), 'DeepSeek发布模型')
  assert.equal(book.correct('基皮提四欧'), 'GPT-4o')
  // A trailing dot is not a valid term; an unescaped dot would match any char.
  assert.equal(book.correct('字符甲'), '字符甲')
  // Explicit aliases never rewrite numbers or unrelated quantities.
  assert.equal(book.correct('9.3 亿吨'), '9.3 亿吨')
  assert.equal(glossary('良渚=梁主、梁祖=梁主').correct('梁主'), '梁主')
})

test('extractTerms pulls proper names from public text without whole clauses', () => {
  const terms = extractTerms([
    '良渚实验室发布了 DeepSeek-V3 模型',
    '「璇枢系统」与「祺元项目」在 GDP 增速放缓时上线',
  ])
  assert.ok(terms.includes('良渚实验室'))
  assert.ok(terms.includes('DeepSeek-V3'))
  assert.ok(terms.includes('璇枢系统'))
  assert.ok(terms.includes('祺元项目'))
  assert.ok(terms.includes('GDP'))
  assert.ok(!terms.some((t) => t.includes('在')))
})

test('parseContextFrame enforces size, JSON and public-row rules', () => {
  const frame = parseContextFrame(
    'context:' +
      JSON.stringify({
        hints: 'CPI=西皮艾',
        recent: [
          { text: '公开定稿', private: false },
          { text: '私话', private: true },
          { text: '撤回', withdrawn: true },
          { text: '草稿', partial: true },
        ],
        outline: [{ label: '出行选择', points: ['骑车避开早高峰'] }],
      }),
  )
  assert.equal(frame.hints, 'CPI=西皮艾')
  assert.deepEqual(frame.recent, [{ text: '公开定稿' }])
  assert.equal(frame.outline[0].label, '出行选择')
  assert.equal(parseContextFrame('pace'), null)
  assert.equal(parseContextFrame('context:{bad'), null)
  assert.equal(parseContextFrame('context:' + 'x'.repeat(3000)), null)
})

test('buildAsrContext prioritizes manual terms, caps hints and keeps hotwords valid', () => {
  const ctx = buildAsrContext({
    hints: 'CPI=西皮艾,良渚实验室',
    recent: [
      { text: '良渚实验室发布了 DeepSeek-V3 模型，GDP 保持增长' },
      { text: '私话内容', private: true },
    ],
    outline: [{ label: '出行选择', points: ['骑车避开早高峰'] }],
  })
  assert.equal(ctx.terms[0], 'CPI')
  assert.equal(ctx.terms[1], '良渚实验室')
  assert.equal(ctx.correct('西皮艾'), 'CPI')
  assert.match(ctx.prompt, /^以下是普通话访谈/)
  assert.match(ctx.prompt, /CPI/)
  assert.ok(ctx.prompt.includes('良渚实验室'))
  assert.ok(!ctx.prompt.includes('私话内容'))
  assert.ok(ctx.prompt.length <= 380)
  assert.ok(ctx.keywords.length <= 20)
  assert.equal(ctx.hotwords.CPI, 5)
  assert.equal(ctx.hotwords['良渚实验室'], 5)
  assert.ok(Object.values(ctx.hotwords).every((w) => w >= 1 && w <= 5))
  assert.ok(Object.keys(ctx.hotwords).every((t) => t.length <= 15))
  const long = buildAsrContext({ hints: Array.from({ length: 60 }, (_, i) => '术语' + i).join('、') })
  assert.ok(long.prompt.length <= 380)
  assert.ok(long.terms.length <= 24)
})

test('local worker refreshes decoding prompt without restarting', async () => {
  const s = new Socket()
  let worker, prompts = []
  connectSpeech(s, {}, 'whisper', 'CPI', undefined, {
    preview: true,
    worker: (hints, group, ready) => {
      ready()
      worker = {
        setContext(ctx) {
          this.ctx = ctx
        },
        stop() {},
        run(pcm, mode, prompt) {
          prompts.push(prompt)
          return Promise.resolve({ text: '根据上下文识别' })
        },
      }
      return worker
    },
  })
  const closed = new Promise((resolve) => s.on('close', resolve))
  s.feed(4, 3000)
  s.feed(8)
  s.context({ hints: 'DeepSeek=深度求索', recent: [{ text: '良渚实验室发布模型' }], outline: [] })
  s.feed(4, 3000)
  s.feed(8)
  s.stop()
  await closed
  assert.ok(worker.ctx)
  assert.equal(worker.ctx.correct('深度求索'), 'DeepSeek')
  assert.equal(prompts.length, 2)
  assert.match(prompts[0], /CPI/)
  assert.match(prompts[1], /DeepSeek/)
  assert.match(prompts[1], /良渚实验室/)
})

test('OpenAI realtime updates transcription prompt and keywords in flight', () => {
  const s = new Socket()
  let remote
  class Mock extends Socket {
    constructor() {
      super()
      remote = this
    }
  }
  connectSpeech(s, {}, 'openai', 'CPI', Mock)
  remote.emit('open')
  remote.event({ type: 'session.updated' })
  assert.equal(remote.data.length, 1)
  s.context({ hints: 'DeepSeek', recent: [], outline: [] })
  assert.equal(remote.data.length, 2)
  assert.equal(remote.data[1].type, 'session.update')
  assert.equal(remote.data[1].session.type, 'transcription')
  assert.match(remote.data[1].session.audio.input.transcription.prompt, /DeepSeek/)
  assert.deepEqual(remote.data[1].session.audio.input.transcription.keywords, ['DeepSeek'])
})

test('Fun-ASR sends task-level hotwords and updates context via continue-task', () => {
  const s = new Socket()
  let remote
  class Fake extends Socket {
    constructor() {
      super()
      remote = this
    }
  }
  connectSpeech(s, { DASHSCOPE_WORKSPACE: 'test-workspace' }, 'aliyun', 'CPI=西皮艾', Fake)
  remote.emit('open')
  assert.equal(remote.data[0].header.action, 'run-task')
  assert.equal(remote.data[0].payload.parameters.hotwords.CPI, 5)
  assert.match(remote.data[0].payload.input.context[0].content[0].text, /CPI/)
  remote.event({
    header: { event: 'task-started', task_id: remote.data[0].header.task_id },
    payload: {},
  })
  s.context({ hints: 'DeepSeek', recent: [{ text: '良渚实验室' }], outline: [] })
  assert.equal(remote.data[1].header.action, 'continue-task')
  assert.deepEqual(remote.data[1].payload, {
    input: {
      context: [
        {
          role: 'user',
          content: [{ type: 'input_text', text: remote.data[1].payload.input.context[0].content[0].text }],
        },
      ],
    },
  })
  assert.match(remote.data[1].payload.input.context[0].content[0].text, /DeepSeek/)
  assert.match(remote.data[1].payload.input.context[0].content[0].text, /良渚实验室/)
})

test('Gemini recognition receives refreshed prompt and malformed frames never fail the socket', async () => {
  const s = new Socket()
  const prompts = []
  connectSpeech(s, {}, 'gemini', 'CPI', undefined, {
    recognize: async (_env, _pcm, prompt) => {
      prompts.push(prompt)
      return '转写结果'
    },
  })
  s.emit('message', Buffer.from('context:{bad'), false)
  s.emit('message', Buffer.from('context:' + 'x'.repeat(3000)), false)
  const closed = new Promise((resolve) => s.on('close', resolve))
  s.context({ hints: 'DeepSeek', recent: [], outline: [] })
  s.feed(4, 3000)
  s.feed(8)
  s.stop()
  await closed
  assert.equal(prompts.length, 1)
  assert.match(prompts[0], /DeepSeek/)
  assert.ok(!s.data.some((m) => m.error))
})

test('scene term presets inject standard spellings only and respect the 160-char term budget', () => {
  const law = buildAsrContext({ hints: '废止=废纸', preset: 'law' })
  assert.match(law.prompt, /废止/)
  assert.match(law.prompt, /定金/)
  assert.ok(!law.prompt.includes('废纸'), 'misheard forms must never enter the decoding prompt')
  assert.equal(law.correct('合同废纸了'), '合同废止了')
  assert.ok(law.terms.length <= 24)
  assert.ok(parseContextFrame('context:' + JSON.stringify({ preset: 'finance' })).preset === 'finance')
  assert.equal(parseContextFrame('context:' + JSON.stringify({ preset: 'unknown' })).preset, '')
})

test('term sheet helpers merge aliases and parse CSV without duplicates', () => {
  assert.equal(mergeHints('CPI=西皮艾,DeepSeek', 'CPI,标的=标地'), 'CPI=西皮艾,DeepSeek,标的=标地')
  assert.equal(parseTermFile('术语,标准名,误听\n废止=废纸,定金=订金'), '废止=废纸,定金=订金')
  assert.equal(mergeHints('甲', '乙').length, 3)
})
