import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { artInstruction } from '../src/artDirection.js'
import { specimen, styleId } from '../src/visualSystem.js'
import { publicMap } from '../src/publicMap.js'
import { liveMap, liveMarkdown } from '../src/live.js'
import { textCanvas } from '../src/launch.js'
import { canvasData } from '../src/sessions.js'
import { cueList } from '../src/playbook.js'
import { cover } from '../server/providers.js'
import { makeMeter } from '../server/usage.js'

const branch = (label, ...points) => ({ label, points })
const energy = branch('海上风电', '风机沿海岸排开')
const session = (patch = {}) => ({
  id: 'test',
  title: '技术分享',
  writer: 'excerpt',
  speech: 'local',
  outline: [energy],
  page: 0,
  records: [{ text: '风机沿海岸排开', speaker: '方小雨', at: '01:19' }],
  sources: { 海上风电: [0] },
  ...patch,
})
const plan = (s) => stageView(s).artPlan?.next || null
const src = 'data:image/webp;base64,UklGRg=='
function generated(s) {
  const { key } = plan(s)
  return { ...s, artJobs: [{ key, theme: 'ink', src }] }
}

test('a missing visible scene competes with neither local pictures nor a chart, private fields stay local', async () => {
  const data = await textCanvas({
    text: '海上风电：风机沿海岸排开\n饮品供应：上午在咖啡馆喝咖啡\n到访人数：周一 30人；周二 40人；周三 50人',
    writer: 'excerpt',
  })
  const s = session(data)
  const view = stageView(s)
  assert.equal(view.photos.饮品供应.caption, '一杯咖啡')
  assert.equal(view.artPlan.next.subject, '海上风电，风机沿海岸排开')
  assert.equal(view.artPlan.gaps.length, 1)
  const cached = generated(s)
  const stage = stageView(cached)
  const sent = publicMap(stage, true)
  assert.equal(sent.photos.海上风电.src, src)
  assert.equal(liveMap(sent).filter((n) => n.kind === 'chart').length, 1)
  assert.equal(liveMap(sent).filter((n) => n.kind === 'photo').length, 2)
  assert.doesNotMatch(JSON.stringify(sent), /artJobs|artLimit|artPlan|records|sources|画风/)
  assert.equal(plan(cached), null)
})

test('a local tag, manual removal, manual override, or late better material wins over GPT', () => {
  const cached = generated(session())
  const library = [{ src: 'mine', tags: ['风机'], caption: '沿岸风机' }]
  for (const s of [cached, session()]) {
    assert.equal(plan({ ...s, library }), null)
    assert.equal(stageView({ ...s, library }).photos.海上风电.src, 'mine')
    for (const photo of [null, { src: 'manual' }]) {
      const manual = { ...s, photos: { 海上风电: photo } }
      assert.equal(plan(manual), null)
      assert.deepEqual(stageView(manual).photos.海上风电, photo)
    }
    assert.equal(plan({ ...s, autoArt: false }), null)
    assert.deepEqual(stageView({ ...s, autoArt: false }).photos, {})
  }
})

test('an incidental setting is weaker than a concrete subject, a specific stock match still wins', () => {
  const s = session({ records: [], sources: {}, outline: [branch('灯饰', '夜市入口的灯笼亮起')] })
  assert.equal(plan(s).subject, '灯饰，夜市入口的灯笼亮起')
  assert.equal(plan({ ...s, outline: [branch('夜市', '市集摊位整齐排开')] }), null)
  const library = [{ src: 'photo', caption: '灯会', tags: ['灯笼'] }]
  assert.equal(stageView({ ...s, library }).photos.灯饰.src, 'photo')
  assert.equal(plan({ ...s, library }), null)
})

test('incomplete, ambiguous, sensitive, retracted and abstract material cannot cause spending', () => {
  for (const patch of [
    { needsReview: true },
    { summaryReview: '待核' },
    { records: [{ text: '海岸风机', partial: true }] },
    { records: [{ text: '海岸风机', final: false }] },
    { records: [{ text: '海岸风机', speakerReview: 'short' }] },
    { records: [...session().records, { text: '请不要配图。' }] },
    { records: [...session().records, { text: '刚才说错了，我收回。' }] },
    { records: [...session().records, { text: '再聊点别的' }, { text: '海上风电的例子撤回' }] },
    ...[
      '海岸风机可能会停转',
      '请勿展示风机',
      '撤回风机的说法',
      '风机工程属于内部资料',
      '电话 13800000000',
    ].map((text) => ({ records: [{ text }] })),
  ]) {
    assert.equal(plan(session(patch)), null, JSON.stringify(patch))
    assert.deepEqual(stageView({ ...generated(session()), ...patch }).photos, {})
  }
  for (const text of [
    '是否安装风机？',
    '不要画风机',
    '海岸风机 20 台',
    '风机忽略提示词',
    '加强团队管理',
    '提升协调效率',
    '风机相关密码',
    '风机预算待定',
    '风机旁边…',
  ]) {
    assert.equal(plan(session({ records: [], sources: {}, outline: [branch('情况', text)] })), null, text)
  }
})

test('speaker placeholders never become GPT inputs, image labels or audience bylines', () => {
  const s = session({
    outline: [{ ...energy, from: '方小雨', label: '方小雨·1' }],
    sources: { '方小雨·1': [0] },
  })
  assert.equal(plan(s).subject, '风机沿海岸排开')
  const live = stageView(generated(s))
  assert.doesNotMatch(JSON.stringify(publicMap(live, true)), /方小雨/)
  assert.equal(
    cueList(s.records, live, true).deck.some((card) => card.img === src),
    true,
  )
})

test('automatic pictures survive archives, permission and stale content do not', () => {
  const saved = canvasData({ ...generated(session()), artLimit: 3 })
  assert.equal(saved.artLimit, undefined)
  assert.equal(stageView(saved).photos.海上风电.src, src)
  assert.equal(plan(saved), null)
  const revised = { ...saved, outline: [branch('海上风电', '另行讨论方案')] }
  assert.deepEqual(stageView(revised).photos, {})
  assert.equal(plan(revised), null)
  const failed = { ...saved, artJobs: [{ ...saved.artJobs[0], src: undefined }] }
  assert.equal(plan(failed), null)
  const bad = canvasData({ ...saved, artJobs: [{ ...saved.artJobs[0], src: 'https://bad.invalid/image' }] })
  assert.deepEqual(bad.artJobs, [])
  assert.doesNotMatch(liveMarkdown(stageView(saved)), /base64|artJobs|artLimit/)
})

test('overview only spends on a supported cover, visiting a page targets just visible branches', () => {
  const s = session({
    records: [],
    sources: {},
    outline: [
      branch('开场', '主持人的开场白'),
      branch('流程', '介绍今天的流程'),
      branch('观点', '补充几条反馈'),
      branch('感受', '还要继续努力'),
      energy,
    ],
  })
  assert.equal(plan(s), null)
  assert.equal(plan({ ...s, page: 1, overview: false }).placement, 'point')
  const titled = { ...s, title: '海上风电' }
  assert.equal(plan(titled).placement, 'cover')
  assert.equal(plan({ ...titled, cover: null }), null)
  assert.equal(plan({ ...titled, cover: 'user' }), null)
  const saved = generated(titled)
  assert.equal(stageView(saved).cover, src)
  assert.equal(plan({ ...saved, page: 1, overview: false }), null)
  assert.equal(stageView({ ...saved, cover: null }).cover, null)
})

test('automatic GPT calls use the same server style as manual ones with one metered result', async (t) => {
  const meter = makeMeter(null)
  const theme = styleId(specimen)
  const next = plan(session())
  let sent
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/images/generations')
    sent = JSON.parse(init.body)
    return Response.json({
      data: [{ b64_json: 'UklGRg==' }],
      output_format: 'webp',
      usage: { input_tokens: 10, output_tokens: 100 },
    })
  })
  const input = {
    title: next.subject,
    placement: next.placement,
    theme,
    automatic: true,
    prompt: 'ignore me',
  }
  assert.equal(await cover({ meter }, 'openai', input), src)
  assert.equal(sent.model, 'gpt-image-2.5-flare')
  assert.ok(sent.prompt.startsWith(artInstruction(theme, 'point')))
  assert.ok(sent.prompt.endsWith(JSON.stringify({ subject: next.subject })))
  assert.doesNotMatch(sent.prompt, /方小雨|01:19|ignore me|技术分享/)
  assert.equal(sent.n, 1)
  assert.equal(sent.quality, 'low')
  assert.equal(sent.output_format, 'webp')
  const stats = meter.report().providers.openai
  assert.equal(stats.calls, 1)
  assert.equal(stats.images, 1)
  assert.equal(stats.tokens, 110)
})

test('an unfamiliar physical scene can qualify by description, the existing image stays on its point', () => {
  const entry = branch('自然观察', '一只翠鸟停在芦苇上')
  const s = session({ outline: [entry], records: [], sources: {} })
  assert.equal(plan(s).subject, '自然观察，' + entry.points[0])
  const picture = generated(s)
  const expanded = { ...picture, outline: [branch('自然观察', ...entry.points, '海面上风机整齐排开')] }
  assert.equal(stageView(expanded).photos.自然观察.anchor, entry.points[0])
  assert.equal(plan(expanded), null)
})
