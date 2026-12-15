import test from 'node:test'
import assert from 'node:assert/strict'
import { Resvg } from '@resvg/resvg-js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { approvedGlossary, enrichGraph, hasResource } from '../src/engine/enrichment.js'

const now = Date.UTC(2026, 11, 14)
const options = {
  sessionId: 'event',
  role: 'presenter',
  allowNetwork: true,
  allowImages: true,
  allowSearch: true,
  publicEvent: true,
  now,
}
const fixture = (texts, settings = {}) => {
  const live = {
    title: '年会',
    id: 'event',
    outline: [],
    records: [],
    sources: {},
    photos: {},
    citations: {},
    reactions: {},
    writer: 'deepseek',
  }
  for (const [i, text] of texts.entries()) {
    live.records.push({ text, begin: i * 8 + 2, end: i * 8 + 7, recorded: true })
    const label = settings.label || '章节' + i
    live.outline.push({ label, points: [settings.point || text] })
    live.sources[label] = [i]
  }
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const projection = projectStage(live, shadow)
  const graph = projection.graph,
    rows = shadow.rows
  return {
    live,
    graph,
    projection,
    rows,
    plan: (opts = {}, view = graph) => enrichGraph(view, projection, rows, { ...options, ...opts }),
  }
}
const cards = (plan) => Object.values(plan.graph.resources || {}).flat()
const event = '假设在中山大学做演讲，用 ASR 生成实时字幕。'
const school = '这次的重点是介绍中山大学。'
const cacheEntry = (request, data) =>
  new Map([
    [request.key, { ...request.body, status: 'ok', checkedAt: now, expiresAt: now + 300000, ...data }],
  ])

test('A public point can offer two independent local sources, only one short explanation, and no invented relationship', () => {
  const s = fixture([event])
  const result = s.plan()
  assert.deepEqual(
    cards(result).map((c) => c.id),
    ['asr', 'sysu'],
  )
  assert.equal(result.graph.highlightResource.id, 'asr')
  assert.equal(hasResource(result.graph, result.graph.activeId), true)
  assert.equal(cards(result)[0].cue, 2)
  assert.equal(cards(result)[0].fullName, 'Automatic Speech Recognition')
  assert.match(cards(result)[1].source.url, /www.sysu.edu.cn/)
  assert.equal(cards(result)[1].icon, 'campus')
  assert.deepEqual(result.requests, [])
  for (const k of ['branches', 'weights', 'links', 'activeId', 'revision'])
    assert.equal(result.graph[k], s.graph[k])
  assert.equal(s.graph.resources, undefined)
  assert.doesNotMatch(JSON.stringify(result.graph.resources), /sourceId|r1@|sessionId|speaker|假设|做演讲/)
  assert.deepEqual(s.plan({}, result.graph).graph, result.graph)
})

test('Distinct spoken contexts, uncertain schools and speaker explanations do not gain speculative materials', () => {
  for (const text of [
    '中大召开活动。',
    '香港中文大学简称中大。',
    '台湾高雄的国立中山大学。',
    '中山大学附属医院。',
    'ASR 用于汽车防滑。',
    'MIT 开源许可证。',
    'ASR。',
    '我们的 API 指原料药。',
    '中山大学不是今天的主题。',
    '有人提到 PASR 用于字幕。',
  ]) {
    const s = fixture([text]).plan({ verify: true })
    assert.equal(cards(s).length, 0, text)
    assert.deepEqual(s.requests, [], text)
  }
  const local = fixture(['ASR 是自动语音识别，把讲话转成文字。']).plan()
  assert.equal(cards(local)[0].id, 'asr')
  assert.equal(local.graph.highlightResource, undefined)
  assert.deepEqual(local.requests, [])
  const city = fixture(['案例是中山大学广州校区和深圳校区。']).plan()
  assert.equal(cards(city)[0].icon, 'campus')
  assert.equal(city.requests.length, 0)
})

test('Repeated mentions share one institution, one thumbnail request and no raw transcript outside the device', () => {
  const s = fixture(['会场在中山大学。', '我们回到中山大学。'])
  const result = s.plan()
  assert.equal(cards(result).length, 1)
  assert.deepEqual(
    result.requests.map((r) => r.body),
    [{ sessionId: 'event', mode: 'image', id: 'sysu' }],
  )
  const verification = s.plan({ verify: ['sysu'] })
  assert.deepEqual(
    verification.requests.map((r) => r.body.mode),
    ['search', 'image'],
  )
  for (const deny of [
    { role: 'viewer' },
    { publicEvent: false },
    { allowNetwork: false },
    { allowImages: false },
    { held: true },
    { paused: true },
    { manual: true },
    { preview: true },
    { audience: true },
    { projector: true },
  ]) {
    assert.deepEqual(s.plan(deny).requests, [])
  }
  const original = s.graph.branches.at(-1).groups[0].items[0]
  original.image = 'data:image/jpeg;base64,/9j/2Q=='
  assert.deepEqual(s.plan().requests, [])
  const png = new Resvg(
    '<svg width="180" height="120" xmlns="http://www.w3.org/2000/svg"><rect width="180" height="120" fill="#408080"/></svg>',
  )
    .render()
    .asPng()
  const photo = {
    src: 'data:image/png;base64,' + png.toString('base64'),
    title: '主办方提供的校园照片',
    author: '校方',
    license: '主办方授权',
  }
  const local = fixture([school]).plan({ images: { sysu: photo } })
  assert.equal(cards(local)[0].image.src, photo.src)
  assert.deepEqual(local.requests, [])
  const bad = fixture([school]).plan({ images: { sysu: { ...photo, src: 'https://example.org/photo.jpg' } } })
  assert.equal(cards(bad)[0].image, undefined)
})

test('Never enrich unsupported names, unconfirmed public text, a stale revision or derived content', () => {
  const hallucinated = fixture(['这次要介绍一所大学。'], { point: school })
  assert.equal(cards(hallucinated.plan()).length, 0)
  for (const change of [
    { private: true },
    { draft: true },
    { withdrawn: true },
    { partial: true },
    { final: false },
    { speakerReview: true },
    { generated: true },
    { provisional: true },
    { revision: 2 },
    { text: '内部会议的重点是介绍中山大学。' },
  ]) {
    const s = fixture([school])
    const old = s.plan().graph
    s.rows[0] = { ...s.rows[0], ...change }
    const result = s.plan({}, old)
    assert.deepEqual(result.requests, [])
    assert.equal(result.graph.resources, undefined)
    assert.equal(result.graph.highlightResource, undefined)
  }
  for (const option of [{ sessionId: 'changed' }, { blackout: true }, { hidden: true }]) {
    const s = fixture([school])
    assert.equal(s.plan(option, s.plan().graph).graph.resources, undefined)
  }
  for (const key of ['blocked', 'withdrawn']) {
    const s = fixture([school])
    s.projection[key].add(0)
    assert.equal(s.plan().graph.resources, undefined)
  }
  const s = fixture([school])
  assert.equal(s.plan({}, { ...s.graph, revision: s.graph.revision + 1 }).graph.resources, undefined)
})

test('A verified source can arrive after focus moves, cannot change the camera, revive expired permissions, or replace a source with a lookalike', () => {
  const s = fixture([school, '接下来是现场问答。'])
  const opts = { verify: ['sysu'], allowImages: false }
  const current = s.plan(opts)
  const request = current.requests[0]
  const local = cards(current)[0]
  const source = local.source
  const cache = cacheEntry(request, { source })
  const verified = s.plan({ ...opts, cache })
  assert.equal(cards(verified)[0].source.verified, true)
  assert.equal(verified.graph.activeId, s.graph.activeId)
  assert.equal(verified.graph.highlightResource, undefined)
  for (const deny of [
    { publicEvent: false },
    { allowSearch: false },
    { now: now + 300001 },
    { generation: 2 },
  ]) {
    assert.equal(cards(s.plan({ ...opts, cache, ...deny }))[0].source.verified, undefined)
  }
  for (const bad of [
    { source: { ...source, url: 'https://www.sysu.edu.cn.rogue.org/xxg/zdjj1.htm' } },
    { source: { ...source, excerpt: '来源不明' } },
    { source, sessionId: 'wrong' },
    { source, mode: 'image' },
  ]) {
    assert.equal(cards(s.plan({ ...opts, cache: cacheEntry(request, bad) }))[0].source.verified, undefined)
  }
})

test('Host-approved entries and limited discovery are independent opt-ins with exact URL and evidence binding', () => {
  const x = {
    id: 'custom-seg',
    name: 'VAD',
    kind: 'term',
    fullName: 'Voice Activity Detection',
    url: 'https://www.example.org/speech/vad',
  }
  const bad = [
    { name: 'ASR' },
    { name: '中大' },
    { name: '内部密码' },
    { fullName: 3 },
    { summary: false },
    { url: 'https://localhost/a' },
    { url: 'https://192.168.1.1/' },
    { url: 'https://example.org/path?secret=x' },
    { url: 'javascript:alert(1)' },
  ]
  assert.equal(approvedGlossary([...bad.map((d) => ({ ...x, ...d })), x, x]).length, 1)
  const s = fixture(['我们先用 VAD 处理音频。'])
  assert.equal(cards(s.plan()).length, 0)
  const local = s.plan({ glossary: [{ ...x, summary: '判断音频里是否有人说话。' }] })
  assert.equal(cards(local)[0].source.title, '主办方提供')
  assert.deepEqual(local.requests, [])
  const request = s.plan({ glossary: [x] }).requests[0]
  assert.deepEqual(request.body, { sessionId: 'event', mode: 'search', id: 'custom-seg' })
  const cached = cacheEntry(request, { source: { url: x.url, excerpt: 'VAD是检测人声的技术' } })
  assert.equal(cards(s.plan({ glossary: [x], cache: cached }))[0].summary, 'VAD是检测人声的技术。')
  assert.equal(cards(s.plan({ glossary: [], cache: cached })).length, 0)
  const uni = fixture(['这次重点介绍浙江大学。'], { label: '浙江大学' })
  assert.equal(uni.plan().requests.length, 0)
  const item = uni.plan({ discover: true }).requests[0]
  assert.deepEqual(item.body, { sessionId: 'event', id: 'discover', name: '浙江大学', mode: 'search' })
  assert.equal(hasResource(uni.plan({ discover: true }).graph, uni.graph.activeId), true)
  const unrelated = fixture(['这次重点介绍我们的内部学院。'], { label: '内部学院' })
  assert.deepEqual(unrelated.plan({ discover: true }).requests, [])
})

test('A repeated institution shortened by a writer needs the same public subject and evidence', () => {
  const source = '这里谈到中山大学的图书馆。中山大学图书馆建成了新的馆舍。'
  const s = fixture([source], { point: '图书馆建成新馆舍' })
  const result = s.plan()
  assert.equal(cards(result)[0]?.id, 'sysu')
  assert.equal(result.requests[0]?.body.mode, 'image')
  assert.equal(cards(fixture([source], { point: '建设进度已有调整' }).plan()).length, 0)
  for (const text of [
    '中山大学图书馆建成了新馆舍。',
    source + '说错了。',
    source + '属于内部消息。',
    source + '请不要搜。',
    '高雄的国立' + source,
  ]) {
    assert.equal(cards(fixture([text], { point: '图书馆建成新馆舍' }).plan()).length, 0)
  }
})
test('Only the explicitly approved exploration rehearsal can use network tools', () => {
  const s = fixture(['今天重点介绍中山大学。'])
  s.projection.fallback.showcase = true
  assert.equal(s.plan({ authorizedExample: true }).requests.length, 0)
  s.projection.fallback.exploration = true
  assert.equal(s.plan().requests.length, 0)
  assert.equal(s.plan({ authorizedExample: true }).requests.length, 1)
})
