// 三组后端改动的串联回归：
// 1) ASR 动态上下文与专业术语别名纠正
// 2) 本机 Whisper 合并背压（云端仍熔断）
// 3) 场景术语模板 + 同音歧义受限消歧 + 本机自适应分段
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { connectSpeech } from '../server/speech.js'
import { setupGuide } from '../server/setupGuide.js'
import { presetCatalog, termPresets } from '../src/termPresets.js'

const speech = Buffer.alloc(4800, 9) // int16 RMS ≈ 2313
const quiet = Buffer.alloc(4800)
const noise = Buffer.alloc(4800)
for (let i = 0; i < noise.length; i += 2) noise.writeInt16LE(350, i)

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
  emitFrame(buf) {
    this.emit('message', buf, true)
  }
  context(payload) {
    this.emit('message', Buffer.from('context:' + JSON.stringify(payload)), false)
  }
  play(buf, n) {
    for (let i = 0; i < n; i++) this.emitFrame(buf)
  }
  phrase(voice = speech, voiced = 4, silence = 8) {
    this.play(voice, voiced)
    this.play(quiet, silence)
  }
  stop() {
    this.emit('message', Buffer.from('stop'), false)
  }
  finals() {
    return this.messages.filter((m) => m.final)
  }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))

test('改动一+三：场景词表、手填别名与公开上下文在常驻 Whisper 子进程中热替换', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  let worker
  const prompts = []
  connectSpeech(client, { OPENAI_API_KEY: 'should-not-leak' }, 'whisper', 'CPI=西皮艾', undefined, {
    preview: true,
    worker: (hints, group, ready) => {
      ready()
      worker = {
        setContext(ctx) {
          this.ctx = ctx
        },
        stop() {},
        run(pcm, mode, prompt) {
          if (mode === 'final') prompts.push(prompt)
          return Promise.resolve({ text: '结合上下文的转写' })
        },
      }
      return worker
    },
  })

  client.context({
    preset: 'law',
    hints: 'CPI=西皮艾,GDP=鸡迪皮',
    recent: [
      { text: '会议确认旧规废止' },
      { text: '内部薪资细节', private: true },
      { text: '撤回的草稿', withdrawn: true },
    ],
    outline: [{ label: '法规修订', points: ['讨论废止条款'] }],
  })
  client.phrase()
  client.stop()
  await closed

  assert.ok(worker.ctx, 'context 帧必须热替换到已有 worker，不重启子进程')
  const { prompt, correct, hotwords } = worker.ctx
  assert.match(prompt, /废止/)
  assert.match(prompt, /CPI/)
  assert.match(prompt, /GDP/)
  assert.ok(!prompt.includes('废纸'), '误听写法不得进入解码提示词')
  assert.ok(!prompt.includes('内部薪资细节'), '私有内容不得进入解码提示词')
  assert.ok(!prompt.includes('撤回'), '撤回内容不得进入解码提示词')
  assert.equal(correct('西皮艾同比上涨'), 'CPI同比上涨')
  assert.equal(correct('鸡迪皮保持增长'), 'GDP保持增长')
  assert.ok(prompt.length <= 380)
  assert.ok(Object.keys(hotwords).every((t) => t.length <= 15))
  assert.ok(Object.values(hotwords).every((w) => w >= 1 && w <= 5))
  assert.equal(hotwords.CPI, 5)
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0], prompt, '最终解码必须使用刷新后的提示词')
  assert.ok(!client.messages.some((m) => m.error))
  assert.equal(client.messages.at(-1).end, true)
})

test('改动二+三：自适应分段抑制稳态噪声与短虚警，合并背压不丢音频字节', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  const finalBytes = []
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    worker: (hints, group, ready) => {
      ready()
      return {
        setContext() {},
        stop() {},
        run(pcm, mode) {
          if (mode === 'final') {
            finalBytes.push(pcm.length)
            return new Promise((resolve) => setTimeout(() => resolve({ text: 'ok' }), 80))
          }
          return Promise.resolve({ text: '' })
        },
      }
    },
  })

  // 稳态 350 RMS 底噪 + 2 帧短促虚警都不应产生任何识别任务
  client.play(noise, 40)
  client.phrase(speech, 2, 8)
  await tick()
  assert.equal(finalBytes.length, 0, '自适应门限和最短有声帧应拦住噪声与虚警')

  const phrases = 12
  const singleSegment = 7 * 4800 // 3 帧预卷 + 4 帧有声，尾部静音裁掉
  client.play(quiet, 3)
  for (let i = 0; i < phrases; i++) client.phrase(speech, 4, 8)
  client.stop()
  await closed

  assert.equal(
    finalBytes.reduce((a, b) => a + b, 0),
    phrases * singleSegment,
    '合并相邻音频段必须逐字节守恒',
  )
  assert.ok(finalBytes.some((size) => size > singleSegment), '积压时应触发相邻段合并')
  assert.ok(finalBytes.every((size) => size <= 125 * 4800), '合并后不得超过 12.5 秒窗口')
  assert.ok(!client.messages.some((m) => m.error), '本机背压不得熔断会话')
  assert.ok(client.messages.some((m) => m.backpressure === true))
  assert.ok(client.messages.some((m) => m.backpressure === false))
  assert.equal(client.finals().length, finalBytes.length)
  assert.equal(client.messages.at(-1).end, true)
})

test('改动一+二+三交叉：排队音频锁定 commit 时上下文快照，同音消歧只改词并留审计', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  let release
  const runPrompts = []
  let disambigSnapshot
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    worker: (hints, group, ready) => {
      ready()
      return {
        setContext() {},
        stop() {},
        run(pcm, mode, prompt) {
          if (mode !== 'final') return Promise.resolve({ text: '' })
          runPrompts.push(prompt)
          return new Promise((resolve) => {
            release = () => resolve({ text: '该条款自本月起废纸' })
          })
        },
      }
    },
    disambiguate: async (_env, text, snapshot) => {
      disambigSnapshot = snapshot
      return {
        text: '该条款自本月起废止',
        audit: { kind: 'homophone', heard: '废纸', choice: '废止', reason: '法规语境' },
      }
    },
  })

  client.context({ preset: 'law', hints: '', recent: [{ text: '会议讨论旧规废止' }], outline: [] })
  client.phrase()
  await tick()
  assert.equal(runPrompts.length, 1, '第一段音频已进入本机识别队列')
  const promptAtCommit = runPrompts[0]
  assert.match(promptAtCommit, /废止/)

  // 排队期间刷新为另一场景，不得回溯影响已 commit 的音频段
  client.context({ preset: 'finance', hints: '', recent: [], outline: [] })
  client.stop()
  release()
  await closed

  assert.equal(disambigSnapshot.prompt, promptAtCommit, '消歧应使用同一份上下文快照')
  assert.ok(!disambigSnapshot.prompt.includes('逆回购'), '刷新后的金融词表不得回溯到旧段')
  const finals = client.finals()
  assert.equal(finals.length, 1)
  assert.equal(finals[0].final, '该条款自本月起废止')
  assert.equal(finals[0].heard, '废纸')
  assert.equal(finals[0].audit.choice, '废止')
  assert.ok(!client.messages.some((m) => m.error))
  assert.equal(client.messages.at(-1).end, true)
})

test('改动二+三护栏：云端仍按积压熔断，setup 词表目录仅暴露标准写法', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  connectSpeech(client, {}, 'gemini', '', undefined, {
    recognize: () => new Promise(() => {}),
  })
  for (let i = 0; i < 10; i++) client.phrase(speech, 2, 6)
  await closed
  const err = client.messages.find((m) => m.error)
  assert.equal(err?.code, 'asr_backpressure', '云端路径必须保留熔断保护')

  const catalog = setupGuide({}).termPresets
  assert.deepEqual(
    catalog.map((item) => item.id),
    presetCatalog().map((item) => item.id),
  )
  assert.equal(catalog.length, Object.keys(termPresets).length)
  const misheard = ['废纸', '订金', '标地', '邀约', '帐目']
  for (const item of catalog) {
    assert.ok(item.label && Array.isArray(item.terms) && item.terms.length > 0)
    for (const term of item.terms) {
      assert.ok(!misheard.includes(term), `词表 ${item.id} 不得收录误听写法 ${term}`)
    }
  }
})
