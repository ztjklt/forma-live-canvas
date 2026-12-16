import test from 'node:test'
import assert from 'node:assert/strict'
import { routesFor, textCanvas } from '../src/launch.js'
import { fromTranscript } from '../server/providers.js'
import { keyStore } from '../server/credentials.js'
import { pierExample } from '../src/editorial.js'
import { liveMap } from '../src/live.js'

test('Home selects on-device speech and DeepSeek, audio uploads never inherit a cloud microphone', () => {
  const status = { whisper: true, speakers: true, deepseek: true, openai: true, gemini: true }
  assert.deepEqual(routesFor(status, 'voice'), { speech: 'whisper-speakers', writer: 'deepseek' })
  assert.equal(routesFor(status, 'voice', { speech: 'openai' }).speech, 'openai')
  assert.equal(routesFor(status, 'file', { speech: 'openai' }).speech, 'whisper-speakers')
  assert.equal(routesFor({ openai: true }, 'file').speech, '')
  assert.deepEqual(routesFor({}, 'text'), { speech: 'local', writer: 'excerpt' })
})
test('Home creates a local structured canvas and preserves editable source rows without any provider', async () => {
  const text = '沿河交通：保留骑行道；停放桥外\n演出安排：下雨取消'
  const result = await textCanvas({ writer: 'excerpt', title: '市集', text }, () =>
    assert.fail('Network not allowed'),
  )
  assert.equal(result.outline.length, 2)
  assert.equal(result.records.length, 2)
  assert.equal(result.outline[1].label, '演出安排')
  await assert.rejects(textCanvas({ text: '  ', writer: 'deepseek' }), /请输入/)
})
test('Pasting an entire transcript sends one request only to the selected provider', async () => {
  const text = '保留沿河骑行道。\n摊位留给附近居民。'
  const calls = []
  const run = async (api, input) => {
    calls.push([api, input.provider, input.text])
    return { title: '自动标题', outline: [{ label: '出行安排', points: ['保留沿河骑行道'] }] }
  }
  const result = await textCanvas({ text, writer: 'deepseek', title: '市集' }, run)
  assert.equal(result.title, '市集')
  assert.equal(result.records.length, 2)
  assert.deepEqual(calls, [['transcript', 'deepseek', text]])
  await assert.rejects(
    textCanvas({ text, writer: 'gemini', title: '' }, async () => {
      throw Error('余额不足')
    }),
    /余额不足/,
  )
})
test('Full transcript generation rejects unsupported numbers and incomplete captions', async (t) => {
  const value = {
    title: '新增99人',
    branches: [
      { label: '摊位安排', points: ['居民优先', '超过整整二十个汉字的未完成长句不能直接截断并放上画布'] },
      { label: '开支', points: ['支出200元'] },
      { label: '摊位安排', points: ['重复话题'] },
    ],
  }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] }),
  )
  const result = await fromTranscript(
    { DEEPSEEK_API_KEY: 'mock' },
    { provider: 'deepseek', title: '', text: '摊位安排，居民优先' },
  )
  assert.deepEqual(result, { title: '文字画布', outline: [{ label: '摊位安排', points: ['居民优先'] }] })
})
test('Opening the app discovers saved services without reading credentials. Only the requested one unlocks', async () => {
  const reads = []
  const entries = Object.fromEntries(
    ['deepseek', 'openai', 'gemini'].map((id) => [
      id,
      {
        async getPassword() {
          reads.push(id)
          return 'placeholder-' + id
        },
      },
    ]),
  )
  const vault = keyStore({}, entries)
  await vault.load(Object.keys(entries))
  assert.equal(vault.status().gemini.deferred, true)
  assert.equal(vault.status().openai.enabled, true)
  assert.equal(vault.status().openai.tail, '')
  assert.equal(vault.status().aliyun.enabled, false)
  assert.deepEqual(reads, [])
  await Promise.all([vault.unlock('deepseek'), vault.unlock('deepseek')])
  assert.deepEqual(reads, ['deepseek'])
  assert.equal(vault.status().deepseek.deferred, false)
  assert.equal(vault.status().gemini.deferred, true)
  assert.doesNotMatch(JSON.stringify(vault.status()), /placeholder/)
})
test('A denied Keychain read stays paused for this service until an explicit connection test', async (t) => {
  let attempts = 0
  const vault = keyStore(
    {},
    {
      gemini: { getPassword: async () => 'placeholder-gemini' },
      openai: {
        getPassword: async () => {
          attempts++
          if (attempts === 1) throw Error('denied')
          return 'placeholder-value'
        },
      },
    },
  )
  await vault.load(['openai', 'gemini'])
  await assert.rejects(vault.unlock('openai'), /钥匙串/)
  assert.equal(vault.status().openai.locked, true)
  await Promise.all(Array.from({ length: 5 }, () => assert.rejects(vault.unlock('openai'), /测试连接/)))
  await vault.unlock('gemini')
  assert.equal(vault.status().gemini.deferred, false)
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [] }))
  await vault.change({ action: 'test', provider: 'openai', secret: 'placeholder-replacement' })
  assert.equal(attempts, 1)
  await vault.change({ action: 'test', provider: 'openai' })
  await vault.unlock('openai')
  assert.equal(attempts, 2)
  assert.equal(vault.status().openai.deferred, false)
  assert.equal(vault.status().openai.locked, false)
})
test('Both model examples are offline, preserve the same speech and render separate maps', () => {
  const a = pierExample('deepseek'),
    b = pierExample('openai')
  assert.deepEqual(a.records, b.records)
  assert.notDeepEqual(a.outline, b.outline)
  for (const item of [a, b]) {
    assert.equal(item.writer, 'local')
    assert.equal(item.saving, false)
    assert.equal(liveMap(item).filter((n) => n.kind === 'branch').length, 3)
    assert.ok(JSON.stringify(item.outline).includes('取消'))
  }
})
