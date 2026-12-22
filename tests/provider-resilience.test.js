import test from 'node:test'
import assert from 'node:assert/strict'
import { fromTranscript, liveDeepOutline } from '../server/providers.js'

test('模型超时：保留上一版提纲和原文摘录，且不重试付费请求', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('must not use network'))
  const input = {
    text: '我先把草图打开，再慢慢补充细节。',
    title: '访谈',
    previous: [{ label: '开场', points: ['从一幅画说起'] }],
  }
  const calls = []
  const result = await liveDeepOutline({}, input, async () => {
    calls.push(1)
    const error = new Error('模拟超时')
    error.name = 'TimeoutError'
    throw error
  })

  assert.equal(calls.length, 1, '超时只能请求一次，不应自动重试')
  assert.match(result.warning, /暂未返回有效结果|原文/)
  assert.deepEqual(result.outline[0], input.previous[0])
  assert.equal(result.outline[1].label, '原文片段')
  assert.ok(result.outline[1].points.length)
})

test('重复返回：相同标题只保留一个分支', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('must not use network'))
  const calls = []
  const result = await fromTranscript(
    {},
    {
      provider: 'deepseek',
      title: '手机使用',
      text: '每天使用手机两小时，大家决定先记录时间。',
    },
    async () => {
      calls.push(1)
      return {
        branches: [
          { label: '手机时长', points: ['每天使用手机两小时'] },
          { label: '手机时长', points: ['大家决定先记录时间'] },
          { label: '手机时长', points: ['每天使用手机两小时'] },
        ],
      }
    },
  )

  assert.equal(calls.length, 1)
  assert.deepEqual(
    result.outline.map((b) => b.label),
    ['手机时长'],
  )
  assert.deepEqual(result.outline[0].points, ['每天使用手机两小时'])
})

test('数字改口：无依据数字被拒，原文支持的更正数字保留', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('must not use network'))
  const input = {
    provider: 'deepseek',
    title: '',
    text: '手机使用时间从120分钟降到114分钟，后来又改成116分钟。',
  }

  await assert.rejects(
    fromTranscript({}, input, async () => ({
      branches: [{ label: '时长', points: ['手机降到999分钟'] }],
    })),
    /数字无依据/,
  )

  const result = await fromTranscript({}, input, async () => ({
    branches: [{ label: '时长', points: ['后来改成116分钟'] }],
  }))

  assert.deepEqual(result.outline, [{ label: '时长', points: ['后来改成116分钟'] }])
  assert.doesNotMatch(JSON.stringify(result), /999/)
})
