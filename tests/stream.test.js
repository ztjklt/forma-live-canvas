import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { connectSpeech } from '../server/speech.js'
import { dashHost } from '../server/funAsr.js'
import { clockLabel, drafts, transcriptText } from '../src/listen.js'
import { costs } from '../src/costs.js'
class Socket extends EventEmitter {
  readyState = 1
  data = []
  send(o) {
    this.data.push(Buffer.isBuffer(o) ? o : JSON.parse(o))
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
  feed(n = 1, value = 6) {
    for (let i = 0; i < n; i++) this.emit('message', Buffer.alloc(4800, value), true)
  }
  stop() {
    this.emit('message', Buffer.from('stop'), false)
  }
}
test('drafts replace or append per utterance and completed turns disappear exactly once', () => {
  const merge = drafts()
  assert.equal(merge({ partial: '能', id: 'a' }), '能')
  assert.equal(merge({ partial: '能力', id: 'a', replace: true }), '能力')
  assert.equal(merge({ partial: '判断', id: 'b' }), '能力 判断')
  assert.equal(merge({ final: '能力', id: 'a' }), '判断')
  assert.equal(merge({ partial: '力', id: 'b' }), '判断力')
  assert.equal(merge({ final: '判断力', id: 'b' }), '')
  assert.equal(clockLabel(3601.2), '01:00:01')
  assert.equal(transcriptText([{ at: '00:00', to: '00:20', text: '判断力' }]), '00:00 – 00:20　判断力')
})
test('Whisper rolling hypotheses use a serial worker; stop drains finals and long review', async () => {
  const s = new Socket(),
    ops = []
  connectSpeech(s, {}, 'whisper-speakers', '', undefined, {
    preview: true,
    review: true,
    worker: (h, g, ready) => {
      ready()
      return {
        stop() {},
        async run(buf, mode = 'final') {
          ops.push(mode)
          return { text: mode, speaker: mode === 'final' ? 1 : null }
        },
      }
    },
  })
  s.feed(16)
  await new Promise((r) => setImmediate(r))
  assert.equal(s.data.at(-1).partial, 'draft')
  s.feed(4, 0)
  s.feed(14)
  const ended = once(s, 'close')
  s.stop()
  await ended
  assert.deepEqual(ops, ['draft', 'final', 'final', 'review'])
  assert.equal(s.data.filter((i) => i.final).length, 2)
  assert.equal(s.data.filter((i) => i.review).length, 1)
  assert.equal(s.data.at(-2).to, 3.4)
  assert.ok(s.data.at(-1).end)
})
test('late draft is discarded and long re-listening respects natural breaks', async () => {
  const s = new Socket()
  let release
  connectSpeech(s, {}, 'whisper', '', undefined, {
    preview: true,
    review: true,
    worker: () => ({
      stop() {},
      async run(buf, mode = 'final') {
        if (mode === 'draft') await new Promise((r) => (release = r))
        return { text: mode }
      },
    }),
  })
  s.feed(15)
  await new Promise((r) => setImmediate(r))
  s.feed(65, 0)
  s.feed(18)
  s.feed(5, 0)
  s.feed(67)
  const ended = once(s, 'close')
  s.stop()
  release()
  await ended
  assert.equal(s.data.filter((i) => i.partial).length, 0)
  assert.equal(s.data.filter((i) => i.review).length, 2)
})
test('Fun-ASR streams PCM, ignores heartbeats, replaces drafts and drains one final', () => {
  assert.throws(() => dashHost('invalid.example.com'))
  const s = new Socket()
  let upstream
  class Fake extends Socket {
    constructor(address, opts) {
      super()
      upstream = this
      assert.equal(address, 'wss://test-workspace.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference')
      assert.equal(opts.headers.Authorization, 'Bearer test')
    }
  }
  connectSpeech(
    s,
    { DASHSCOPE_API_KEY: 'test', DASHSCOPE_WORKSPACE: 'test-workspace' },
    'aliyun',
    '中文',
    Fake,
  )
  upstream.emit('open')
  const start = upstream.data[0]
  assert.equal(start.payload.parameters.sample_rate, 24000)
  assert.equal(start.payload.parameters.max_sentence_silence, 680)
  const emit = (event, sentence) =>
    upstream.emit(
      'message',
      JSON.stringify({ header: { event, task_id: start.header.task_id }, payload: { output: { sentence } } }),
    )
  emit('task-started')
  s.feed(3)
  assert.ok(Buffer.isBuffer(upstream.data[1]))
  emit('result-generated', { heartbeat: true, text: '' })
  emit('result-generated', { sentence_id: 1, text: '人', begin_time: 100 })
  s.stop()
  assert.equal(upstream.data.at(-1).header.action, 'finish-task')
  for (let i = 0; i < 2; i++)
    emit('result-generated', { sentence_id: 1, text: '人工智能', sentence_end: true, begin_time: 100 })
  assert.equal(s.readyState, 1)
  emit('task-finished')
  assert.equal(s.data.filter((i) => i.final).length, 1)
  assert.equal(s.data[1].replace, true)
  assert.equal(s.data.at(-2).at, 0.1)
  assert.ok(s.data.at(-1).end)
})
test('per-hour budget uses full CNY rate and separate writing loads', () => {
  const b = costs(60)
  assert.equal(b.calls, 240)
  assert.deepEqual(
    b.speech.map((v) => v.toFixed(2)),
    ['0.00', '1.00', '1.19', '2.68', '7.14'],
  )
  assert.equal(b.writer[1].toFixed(4), '0.2336')
  assert.equal(b.writer[2], b.writer[1] * 2)
})

test('Speaker review and original segment end are restricted to local diarized finals', async () => {
  for (const provider of ['whisper-speakers', 'whisper']) {
    const s = new Socket()
    const cases = [
      { speaker: null, speakerReview: 'short' },
      { speaker: 2, speakerReview: 'uncertain' },
      { speaker: null, speakerReview: 'change' },
      { speaker: 1 },
    ]
    let n = 0
    connectSpeech(s, {}, provider, '', undefined, {
      review: true,
      preview: true,
      worker: (hints, enabled, ready) => {
        assert.equal(enabled, provider === 'whisper-speakers')
        ready()
        return {
          stop() {},
          async run(buf, mode = 'final') {
            return mode === 'final'
              ? { text: '你好', ...cases[n++] }
              : { text: mode, speakerReview: 'change' }
          },
        }
      },
    })
    for (const duration of provider === 'whisper' ? [8, 22, 60, 24] : [5, 19, 55, 20]) {
      s.feed(duration)
      s.feed(provider === 'whisper' ? 8 : 4, 0)
    }
    const ended = once(s, 'close')
    s.stop()
    await ended
    const finals = s.data.filter((r) => r.final)
    assert.equal(finals.length, 4)
    if (provider === 'whisper-speakers') {
      assert.deepEqual(
        finals.map((r) => r.speakerReview),
        ['short', 'uncertain', 'change', undefined],
      )
      assert.deepEqual(
        finals.map((r) => r.to),
        [0.9, 3.2, 9.1, 11.5],
      )
      assert.equal(finals[1].speaker, 2)
    } else assert.ok(finals.every((r) => !('speakerReview' in r) && !('to' in r)))
    assert.ok(s.data.filter((r) => !r.final).every((r) => !('speakerReview' in r)))
  }
})

test('Fun-ASR replays exact sentence audio, keeps originals and drains fallbacks in order', async () => {
  const s = new Socket()
  let remote
  class Fake extends Socket {
    constructor() {
      super()
      remote = this
    }
  }
  connectSpeech(s, { DASHSCOPE_WORKSPACE: 'test-workspace' }, 'aliyun', '', Fake, {
    preview: true,
    review: true,
    worker: () => ({
      stop() {},
      async run(pcm) {
        assert.equal(pcm.length, 48000)
        if (pcm[0] === 7) throw Error('offline')
        return { text: '欢迎来到织语。' }
      },
    }),
  })
  remote.emit('open')
  const emit = (event, sentence) =>
    remote.emit(
      'message',
      JSON.stringify({
        header: { event, task_id: remote.data[0].header.task_id },
        payload: { output: { sentence } },
      }),
    )
  emit('task-started')
  s.feed(10)
  s.feed(10, 7)
  for (const [i, text] of ['欢迎来到知语', '请继续', '下一句'].entries()) {
    emit('result-generated', {
      sentence_id: i,
      begin_time: i * 1000,
      end_time: (i + 1) * 1000,
      sentence_end: true,
      text,
    })
  }
  assert.equal(s.data.filter((x) => x.checking).length, 2)
  const end = once(s, 'close')
  s.stop()
  emit('task-finished')
  await end
  const rows = s.data.filter((x) => x.final)
  assert.deepEqual(
    rows.map((x) => x.final),
    ['欢迎来到织语。', '请继续', '下一句'],
  )
  assert.equal(rows[0].heard, '欢迎来到知语')
  assert.ok(s.data.at(-1).end)
})

test('Gemini mic shows local drafts then commits the entire audio once', async () => {
  const s = new Socket()
  const sizes = []
  connectSpeech(s, {}, 'gemini', '', undefined, {
    preview: true,
    review: true,
    worker: () => ({
      stop() {},
      async run() {
        return { text: '实时稿' }
      },
    }),
    recognize: async (_, pcm) => {
      sizes.push(pcm.length)
      return '整段定稿'
    },
  })
  s.feed(15)
  await new Promise((r) => setImmediate(r))
  s.feed(6, 0)
  s.feed(7)
  const end = once(s, 'close')
  s.stop()
  await end
  assert.deepEqual(sizes, [28 * 4800])
  const merge = drafts()
  assert.deepEqual(s.data.filter((x) => x.partial || x.final).map(merge), ['实时稿', ''])
  assert.equal(s.data.find((x) => x.final).final, '整段定稿')
})

test('second pass preserves terms, quantities, negation and scattered disagreements', async () => {
  const { chooseTranscript, audioWindow } = await import('../server/secondPass.js')
  for (const [a, b] of [
    ['当人工智能也能画画、写作。', '人工智能也能画画写作。'],
    ['今天我们从一幅画聊起。', '今天我们从一幅画聊。'],
    ['谈谈人工智能的发展', '谈谈人工最能的发展'],
    ['下个月涨幅是12%', '下个月涨幅是13%'],
    ['明天不安排见面', '明天安排见面'],
    ['当人工智能也能画画、写做', '当人工最能也能画画、写作'],
  ])
    assert.equal(chooseTranscript(a, b, '人工智能'), a)
  const audio = audioWindow()
  for (let i = 0; i < 321; i++) audio.push(Buffer.alloc(4800, i))
  assert.equal(audio.slice(0, 100), undefined)
  assert.equal(audio.slice(null, 100), undefined)
  assert.equal(audio.slice(100, 30000), undefined)
  assert.deepEqual(audio.slice(199, 201), Buffer.concat([Buffer.alloc(48, 1), Buffer.alloc(48, 2)]))
})
