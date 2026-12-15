import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createBackend } from '../server/backend.js'
import { createGroup2 } from '../server/visualStrategy.js'
import { group2, groupName, liveOptions, hasGroup } from '../src/modelGroup.js'
import { isCloud, routeDefaults, routes, usable, vendors } from '../src/ai.js'
import { routesFor } from '../src/launch.js'
const available = { openai: true, deepseek: true, gemini: true, modelGroups: [group2] }
const base = { OPENAI_API_KEY: 'test', GEMINI_API_KEY: 'test', DEEPSEEK_API_KEY: 'test' }
const source = (text) => ({
  provider: group2,
  engineVersion: 2,
  liveReview: true,
  sessionId: 'session-1',
  title: '进度',
  previous: [],
  topicIndex: [],
  text,
  turns: [{ ref: 4, text }],
})
const entry = (text, quote = text) => ({ ref: 4, text, quote })
const answer = (...points) => ({ label: '项目进度', points })
test('测试模型组-2 只在服务端支持且三方都可用时成为默认值，保留手选与本地模式', () => {
  assert.equal(routes.writer.options[group2], groupName)
  assert.equal(Object.hasOwn(vendors, group2), false)
  assert.ok(isCloud(group2))
  for (const id of ['openai', 'deepseek', 'gemini', 'modelGroups']) {
    const status = { ...available, [id]: undefined }
    assert.equal(hasGroup(status), false)
    assert.notEqual(routeDefaults(status).writer, group2)
    assert.equal(usable(status, group2), false)
  }
  for (const mode of ['voice', 'file', 'text']) {
    assert.equal(routesFor(available, mode).writer, group2)
    assert.equal(routesFor(available, mode, { writer: 'excerpt' }).writer, 'excerpt')
  }
  assert.deepEqual(liveOptions(group2, true), {
    startExploring: true,
    reviewStructure: true,
    reviewRelations: true,
    threadMode: true,
  })
  assert.equal(liveOptions(group2, true, true, false).reviewRelations, false)
  assert.equal(liveOptions(group2, false).reviewStructure, false)
  assert.equal(liveOptions('excerpt', true).reviewRelations, false)
})
test('服务端固定模型和推理档。日常发言只提炼一次，关键事实独立复核后再上屏', async () => {
  const calls = []
  const m = createGroup2(base, async (env, provider, args) => {
    assert.equal(provider, 'openai')
    assert.equal(args.model, env.OPENAI_TEXT_MODEL)
    calls.push([args.model, args.effort])
    return answer(entry(args.data.turns[0].text))
  })
  const ordinary = await m.outline({ ...source('地铁明年开工'), model: 'gpt-6.3-astra', role: 'arbitrate' })
  assert.equal(ordinary.writerModel, 'gpt-6-luna')
  assert.equal((await m.outline(source('新增20个自习座位'))).writerModel, 'gpt-6.2-sol')
  assert.deepEqual(calls, [
    ['gpt-6-luna', 'none'],
    ['gpt-6-luna', 'none'],
    ['gpt-6.2-sol', 'low'],
  ])
  assert.equal(base.OPENAI_TEXT_MODEL, undefined)
})
test('不完整的第二次提炼、复核失败与旧场次不能覆盖已有证据', async () => {
  const s = source('新增20个自习座位')
  for (const fail of [false, true]) {
    const m = createGroup2(base, async (_, p, r) => {
      if (r.model === 'gpt-6-luna') return answer(entry(s.text))
      if (fail) throw Error('offline')
      return answer(entry('新增90个自习座位', s.text))
    })
    const output = await m.outline(s)
    assert.equal(output.writerModel, 'gpt-6-luna')
    assert.equal(output.outline[0].points[0], s.text)
    assert.equal((await m.outline({ ...s, liveReview: false })).writerModel, 'gpt-6-luna')
  }
})
test('两轮都拒绝丢失的限定才请 Astra 仲裁。按场次限两次，仲裁也需精确引文', async () => {
  const calls = []
  const s = source('如果通过环评，地铁就会开工。')
  const m = createGroup2(base, async (_, p, r) => {
    calls.push(r.model)
    if (r.model === 'gpt-6.3-astra' && calls.length === 3) return answer(entry(s.text))
    return answer(entry('地铁就会开工'), entry('地铁就会开工'))
  })
  assert.equal((await m.outline(s)).writerModel, 'gpt-6.3-astra')
  for (let i = 0; i < 3; i++) assert.equal((await m.outline(s)).audit.accepted.length, 0)
  assert.equal(calls.filter((k) => k === 'gpt-6.3-astra').length, 2)
  await m.outline({ ...s, sessionId: 'other' })
  assert.equal(calls.filter((k) => k === 'gpt-6.3-astra').length, 3)
})
test('补漏、分区、关系和整段文字分别交给指定模型，跳过变动的补漏范围', async () => {
  const calls = []
  const m = createGroup2(base, async (_, p, r) => {
    calls.push([p, r.model, r.effort])
    if (p === 'deepseek') return answer(entry('今年将新建三座图书馆'))
    if (r.format) return { title: '阅读', branches: [{ label: '新馆', points: ['今年将新建三座图书馆'] }] }
    return { groups: [], candidates: [] }
  })
  const request = source('今年将新建三座图书馆。')
  const opt = { provider: group2, approved: true }
  await m.outline({ ...request, repair: { ref: 4, start: 0, end: 5 } })
  assert.equal(calls.length, 0)
  await m.outline({ ...request, repair: { ref: 4, start: 0, end: 10 } })
  await m.architecture({
    ...opt,
    topics: [
      { id: 't1', label: '甲馆', sample: '甲馆改建' },
      { id: 't2', label: '乙馆', sample: '乙馆新建' },
    ],
  })
  await m.relations({
    ...opt,
    turns: [
      { id: 'u1', text: '甲馆改建' },
      { id: 'u2', text: '乙馆新建', fresh: true },
    ],
    points: [
      { id: 'p1', owner: 't1', label: '甲馆', text: '甲馆改建', turn: 'u1' },
      { id: 'p2', owner: 't2', label: '乙馆', text: '乙馆新建', turn: 'u2' },
    ],
  })
  await m.transcript(request)
  assert.deepEqual(calls, [
    ['deepseek', 'deepseek-flash', undefined],
    ['openai', 'gpt-6.2-sol', 'low'],
    ['gemini', 'gemini-3.8-flash', 'low'],
    ['openai', 'gpt-6.2-sol', 'low'],
  ])
})
for (const cloud of [undefined, { origin: 'https://sample.invalid', rooms: new Map() }]) {
  test((cloud ? '网页' : '桌面') + ' API 在云调用前检查公开范围、授权和任务类型', async (t) => {
    const server = createServer()
    const route = await createBackend(server, { base, test: true, cloud })
    server.on('request', route)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
      server.close()
      server.closeAllConnections()
    })
    const url = 'http://127.0.0.1:' + server.address().port
    const post = globalThis.fetch.bind(globalThis)
    const send = (name, body) =>
      post(url + '/' + name, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: cloud?.origin || url },
        body: JSON.stringify({ provider: group2, ...body }),
      })
    const calls = t.mock.method(globalThis, 'fetch', async () => {
      throw Error('unexpected call')
    })
    assert.ok(hasGroup(await (await send('status', {})).json()))
    // The status probe may query the local Ollama catalog. No provider requests.
    assert.ok(calls.mock.calls.every((c) => c.arguments[0] === 'http://127.0.0.1:11434/api/tags'))
    calls.mock.resetCalls()
    for (const path of ['architecture', 'relations']) assert.equal((await send(path, {})).status, 403)
    assert.equal((await send('outline', source('这段内容不公开'))).status, 400)
    assert.equal(
      (
        await send('outline', {
          ...source('地铁明年开工'),
          turns: [{ ref: 4, text: '地铁明年开工', withdrawn: true }],
        })
      ).status,
      400,
    )
    assert.equal((await send('outline', { ...source('地铁明年开工'), text: '发言已变' })).status, 200)
    for (const path of ['arbitrate', 'cover', 'minutes', 'prepare'])
      assert.equal((await send(path, {})).status, 400)
    assert.equal(calls.mock.callCount(), 0)
  })
}
