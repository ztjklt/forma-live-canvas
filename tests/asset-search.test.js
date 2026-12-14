import assert from 'node:assert/strict'
import test from 'node:test'
import { artCandidates, houseArt, stageView } from '../src/editorial.js'
import { searchShelf } from '../src/assetSearch.js'
import { assetVector, topicVector, cosine } from '../src/assetVectors.js'
import { materialId, retainUsage, usageFor, assetMetadata } from '../src/assetMemory.js'
import { canReview, reviewAsset } from '../src/assetReview.js'
import { publicMap } from '../src/publicMap.js'
import { canvasData } from '../src/sessions.js'

const point = (label, text, topicId = 't1') => ({ label, points: [text], topicId })
const meeting = (outline, extra = {}) => ({
  id: 'view',
  title: '分享',
  overview: false,
  records: [],
  outline,
  ...extra,
})
const opening = point('开场', '一只翠鸟停在芦苇上')
const wind = point('海上风电', '风机沿海岸排开', 't2')
const illustration = 'data:image/png;base64,QUJD'
const reserve = (s) => ({ key: stageView(s).artPlan.next.key, theme: 'ink' })

test('local concept vectors retrieve Chinese and English synonyms without inventing a subject', (t) => {
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected cloud call')
  })
  const drink = { src: 'mine', caption: '杯中饮品', tags: ['咖啡'] }
  const a = topicVector(['拿铁', 1])
  assert.equal(cosine(a, assetVector(drink)), 1)
  assert.ok(cosine(a, topicVector(['咖啡和单车', 1])) < 1)
  assert.equal(
    artCandidates({ label: '饮品', points: ['试吃', '最后端上拿铁'], library: [drink] })[0].anchor,
    '最后端上拿铁',
  )
  drink.tags = ['热茶']
  assert.equal(cosine(a, assetVector(drink)), 0)
  for (const [query, id] of [
    ['脚踏车', 'bike'],
    ['绿皮车', 'train'],
    ['远洋航行', 'boat'],
    ['espresso', 'coffee'],
  ]) {
    assert.equal(searchShelf(houseArt, query)[0].id, id)
    assert.equal(artCandidates({ points: [query] })[0].asset.id, id)
  }
  for (const points of [
    ['企业扬帆远航'],
    ['公司出海'],
    ['一场人生的马拉松'],
    ['河边'],
    ['共同学习'],
    ['这是拿铁吗？'],
  ]) {
    assert.deepEqual(artCandidates({ points }), [], points[0])
  }
  assert.deepEqual(artCandidates({ points: ['意见交流'], records: [{ text: '喝咖啡' }] }), [])
  assert.deepEqual(artCandidates({ points: ['拿铁'], records: [{ text: '没有喝咖啡' }] }), [])
  assert.equal(globalThis.fetch.mock.calls.length, 0)
})

test('style, frame shape, preferred position and past assignments rank equally relevant local pictures', () => {
  const photo = { src: 'first', caption: '湖岸风机', tags: ['风机'] }
  const other = { ...photo, src: 'other' }
  const lookup = (first, second, opts = {}) =>
    artCandidates({
      points: wind.points,
      theme: 'ink',
      topicId: 't2',
      library: [first, second],
      ...opts,
    })[0].asset.src
  assert.equal(lookup(photo, other), 'first')
  assert.equal(lookup(photo, { ...other, style: '木刻版画' }), 'other')
  assert.equal(
    lookup({ ...photo, generatedTheme: 'ink' }, { ...other, generatedTheme: 'night' }, { theme: 'night' }),
    'other',
  )
  assert.equal(lookup({ ...photo, aspect: 0.5 }, { ...other, aspect: 1.6 }), 'other')
  assert.equal(lookup({ ...photo, placement: 'cover' }, { ...other, placement: 'point' }), 'other')
  assert.equal(
    lookup({ ...photo, placement: 'point' }, { ...other, placement: 'cover' }, { placement: 'cover' }),
    'other',
  )
  assert.equal(lookup(photo, other, { history: [{ id: materialId('other'), topic: 't2' }] }), 'other')
  assert.equal(lookup(photo, other, { history: [{ id: materialId('first'), topic: 't3' }] }), 'other')
  const custom = { src: 'local', caption: '风车', tags: ['风力涡轮机'] }
  const session = meeting([wind], { library: [custom] })
  assert.equal(stageView(session).photos.海上风电.src, 'local')
  assert.equal(stageView(session).artPlan.next, null)
  assert.equal(stageView({ ...session, photos: { 海上风电: null } }).photos.海上风电, null)
})

test('history writes only visible assignments once and stores no text, image, or projection metadata', () => {
  const s = meeting([opening, wind], { photos: { 海上风电: { src: illustration } }, cover: 'private-image' })
  const stage = stageView(s)
  const artHistory = retainUsage(stage)
  assert.equal(artHistory.length, 2)
  assert.equal(usageFor({ artHistory }, illustration)[0].topic, 't2')
  assert.equal(retainUsage({ ...stage, artHistory, records: [{ text: '更多发言' }] }), artHistory)
  assert.equal(retainUsage({ ...stage, overview: true }).length, 1)
  assert.deepEqual(canvasData({ ...s, artHistory }).artHistory, artHistory)
  assert.doesNotMatch(JSON.stringify(artHistory), /private|base64|风机|海上风电/)
  assert.doesNotMatch(JSON.stringify(publicMap({ ...stage, artHistory }, true)), /artHistory/)
  assert.deepEqual(
    assetMetadata({
      aspect: 1.5,
      style: '木刻',
      placement: 'point',
      suggestion: { caption: 'private' },
      src: illustration,
    }),
    { aspect: 1.5, style: '木刻', placement: 'point' },
  )
})

test('local signs can reuse a heading SVG or insert a matching pictogram, never paying for directions', () => {
  const s = meeting([point('无障碍服务', '轮椅可在南门领取'), point('饮水点', '饮水点设在北门', 't2')])
  const { artPlan, photos } = stageView(s)
  assert.deepEqual(
    artPlan.icons.map((i) => i.symbol),
    ['wheelchair', 'water'],
  )
  assert.equal(artPlan.next, null)
  assert.match(photos.无障碍服务.src, /^data:image\/svg\+xml;base64,/)
  assert.equal(photos.饮水点, undefined)
  const encoded = Buffer.from(photos.无障碍服务.src.split(',')[1], 'base64').toString()
  assert.doesNotMatch(encoded, /轮椅|南门|<script|href=/)
  assert.notEqual(stageView({ ...s, theme: 'night' }).photos.无障碍服务.src, photos.无障碍服务.src)
  assert.equal(stageView({ ...s, photos: { 无障碍服务: null } }).photos.无障碍服务, null)
  assert.equal(
    stageView(meeting([point('活动现场', '志愿者推着轮椅穿过广场')])).artPlan.next.label,
    '活动现场',
  )
})

test('a stronger later scene can pass an illustrated introduction, equal additions cannot', () => {
  const first = meeting([opening])
  const artJobs = [{ ...reserve(first), src: illustration }]
  const tied = point('见闻', '一只飞鸟落在屋脊上', 't2')
  assert.equal(stageView(meeting([opening, tied], { artJobs })).artPlan.next, null)
  const revised = meeting([opening, wind], { artJobs })
  const view = stageView(revised)
  assert.equal(view.artPlan.next.label, '海上风电')
  assert.equal(view.photos.开场.src, illustration)
  const reserved = { ...revised, artJobs: [...artJobs, reserve(revised)] }
  assert.equal(stageView(reserved).artPlan.next, null)
  assert.equal(stageView(reserved).artPlan.target.key, reserve(revised).key)
  const later = ['观点', '意见', '建议'].map((title, i) => point(title, '讨论细节', 't' + (i + 3)))
  const overview = { ...reserved, outline: [...reserved.outline, ...later], overview: true }
  assert.equal(stageView(overview).artPlan.target, null)
  assert.equal(stageView({ ...overview, overview: false, page: 1 }).artPlan.target, null)
  assert.equal(stageView({ ...reserved, photos: { 海上风电: null } }).artPlan.target, null)
  assert.equal(
    stageView({ ...reserved, library: [{ src: 'manual', tags: ['风机'], caption: '海风' }] }).artPlan.target,
    null,
  )
})

test('a generated title does not block a different subject, its own title is not charged twice', () => {
  const other = ['意见', '讨论', '建议', '结果'].map((title, i) => point(title, '内容交流', 't' + (i + 5)))
  const initial = meeting([wind, ...other], { title: '海上风电', overview: true })
  const job = reserve(initial)
  const detail = { ...initial, overview: false }
  for (const src of [illustration, undefined]) {
    const artJobs = [{ ...job, src }]
    assert.equal(stageView({ ...detail, artJobs }).artPlan.next, null)
    const night = point('灯会', '灯笼沿街道亮起', 't3')
    const later = stageView({ ...detail, artJobs, outline: [wind, night, ...other] })
    assert.equal(later.artPlan.next.label, '灯会')
    if (src) assert.equal(later.cover, src)
  }
})

test('speaker priority can promote a later subject, forecasting never spends', () => {
  const night = point('灯会', '灯笼沿街道亮起', 't3')
  const outline = [wind, night]
  const initial = meeting(outline)
  const artJobs = [{ ...reserve(initial), src: illustration }]
  assert.equal(stageView({ ...initial, artJobs }).artPlan.next, null)
  const records = [{ text: wind.points[0] }, { text: night.points[0] }, { text: '最重要的是灯会' }]
  const live = stageView({ ...initial, artJobs, records })
  assert.equal(live.structure.spotlight.label, '灯会')
  assert.equal(live.artPlan.next.label, '灯会')
  const forecast = stageView({
    ...initial,
    artJobs,
    records: [...records, { text: '接下来我给大家介绍灯会的三个步骤' }],
  })
  assert.equal(forecast.structure.preparation.count, 3)
  assert.equal(forecast.artPlan.target, null)
  assert.equal(forecast.artPlan.next, null)
  assert.equal(forecast.photos.海上风电.src, illustration)
})

test('archived attempts survive punctuation, reordered topics and changed headings without duplicate billing', () => {
  const job = reserve(meeting([wind]))
  const revised = point('新能源', '风机，沿海岸排开。', 't2')
  const failed = meeting([revised], { artJobs: [job] })
  assert.equal(stageView(failed).artPlan.next, null)
  const complete = { ...failed, artJobs: [{ ...job, src: illustration }] }
  assert.equal(stageView(complete).photos.新能源.src, illustration)
  const duplicate = stageView({ ...complete, outline: [revised, { ...wind, topicId: 't3' }] })
  assert.equal(Object.keys(duplicate.photos).length, 1)
  assert.equal(duplicate.artPlan.next, null)
  assert.equal(
    stageView({ ...complete, outline: [point('新能源', '风机位于另一处山谷')] }).artPlan.next.label,
    '新能源',
  )
})

test('Gemini review accepts local image previews only and never sends file names or transcript context', async () => {
  assert.equal(canReview('https://example.invalid/x.webp'), false)
  assert.equal(canReview('data:image/svg+xml;base64,PHN2Zy8+'), false)
  let count = 0
  const send = async (action, body) => {
    count++
    assert.equal(action, 'asset-review')
    assert.deepEqual(body, { provider: 'gemini', image: 'preview' })
    return { caption: ' 风力发电 ', tags: ['风机', '涡轮机', '风机'], style: ' 木刻 ' }
  }
  await assert.rejects(reviewAsset('https://example.invalid/x.webp', send), /本机图片/)
  assert.equal(count, 0)
  const suggestion = await reviewAsset(illustration, send, async () => 'preview')
  assert.equal(count, 1)
  assert.deepEqual(suggestion, { caption: '风力发电', keywords: '风机，涡轮机', style: '木刻' })
})

test('when literal matches tie, the object of the action wins over the setting', () => {
  const points = ['在市集，我们试着做了一杯咖啡。']
  const [cup, market] = artCandidates({ points })
  assert.equal(cup.score, market.score)
  assert.equal(cup.asset.id, 'coffee')
  assert.equal(market.asset.id, 'market')
  assert.equal(artCandidates({ points, label: '市集' })[0].asset.id, 'market')
  assert.equal(
    artCandidates({ points, library: [{ src: 'mine', tags: ['市集'], caption: '手绘市集' }] })[0].asset.src,
    'mine',
  )
  assert.equal(artCandidates({ points: ['在市集，我们没有喝咖啡。'] }).length, 0)
})
