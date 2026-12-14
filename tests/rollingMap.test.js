import test from 'node:test'
import assert from 'node:assert/strict'
import { mapRequest, reviseMap } from '../src/rollingMap.js'
import {
  emptySynthesis,
  findPoint,
  similarPoint,
  synthesisGraph,
  unsupportedOrder,
} from '../src/liveSynthesis.js'
import { layoutContinuousGraph } from '../src/continuousCanvas.js'
const first = { id: 1, text: '北门摆放饮水点。' }
const step = (state, map, row, focus = row.id, more = {}) =>
  reviseMap(state, { title: '集市安排', focus, map, ...more }, row)
const base = () => step(emptySynthesis(), [['场地', [[1, '北门摆放饮水点']]]], first).state

test('A live request has no final chapter, future utterance, hidden note, or audio metadata', () => {
  const s = { ...base(), notes: '只在后台', duration: 900, closing: '最后发言' }
  const req = mapRequest(s, '口头说明', '入口分为两条队伍', 2)
  const data = JSON.stringify(req.data)
  assert.match(data, /北门摆放饮水点/)
  assert.match(data, /入口分为两条队伍/)
  assert.doesNotMatch(data, /只在后台|最后发言|duration|closing|notes/)
  assert.equal(mapRequest(s, '刚刚说过', '这句保密', 2), null)
  assert.doesNotMatch(JSON.stringify(mapRequest(s, '这句保密', '入口放两张桌子', 2)), /保密/)
})
test('A renamed branch and a migrated point keep their IDs and the previous snapshot remains unchanged', () => {
  const s = step(
    base(),
    [
      [
        '场地',
        [
          [1, '北门摆放饮水点'],
          [2, '南门增加两个出口'],
        ],
      ],
    ],
    { id: 2, text: '南门增加两个出口' },
  ).state
  const snapshot = structuredClone(s)
  const r = step(
    s,
    [
      ['场地', [[1, '北门摆放饮水点']]],
      [
        '离场安全',
        [
          [2, '南门增加两个出口'],
          [3, '末班车延后'],
        ],
      ],
    ],
    { id: 3, text: '离场安全要带上末班车延后' },
  )
  assert.deepEqual(s, snapshot)
  assert.equal(findPoint(s, 'p2').b.label, '场地')
  assert.equal(findPoint(r.state, 'p2').b.label, '离场安全')
  assert.ok(r.changes.some((c) => c.op === '重新归组'))
  const view = step(
    r.state,
    [
      [
        '出口和接驳',
        [
          [2, '南门增加两个出口'],
          [3, '末班车延后'],
        ],
      ],
      ['场地', [[1, '北门和西门都能饮水']]],
    ],
    { id: 4, text: '回到饮水点，再加一个西门。' },
    1,
  )
  assert.equal(findPoint(view.state, 'p2').b.id, findPoint(r.state, 'p2').b.id)
  assert.ok(view.changes.some((c) => c.op === '回到'))
  assert.ok(view.changes.some((c) => c.op === '修订'))
  assert.equal(view.state.activeId, 'p1')
  const layout = layoutContinuousGraph(synthesisGraph(view.state))
  assert.equal(layout.nodes.length, 6)
  assert.equal(layout.byId.size, layout.nodes.length)
  assert.equal(layout.byId.get('p1').label, '北门和西门都能饮水')
})
test('Unsupported direction, numbers, missing IDs, duplicate IDs and a partial word stay off the wall', () => {
  const row = { id: 1, text: '两次发布只相差三周' }
  const s = emptySynthesis()
  const r = step(s, [['时间', [[1, '首次发布比后一次早三周']]]], row)
  assert.equal(r.state, s)
  assert.equal(unsupportedOrder('提前五分钟', '提前五分钟'), false)
  const filtered = step(
    s,
    [
      [
        '时间',
        [
          [1, '两次发布相差三周'],
          [1, '重复'],
          [2, '还没说到'],
        ],
      ],
    ],
    row,
  )
  assert.equal(filtered.state.branches[0].points.length, 1)
  assert.equal(step(s, [['时间', [[1, '两次发布相差30天']]]], row).state, s)
  assert.equal(reviseMap(s, {}, row).state, s)
  assert.equal(step(s, [['时间', [[1, '保密信息']]]], row).state, s)
})
test('Equivalent facts collapse while numbers and polarity keep distinct points', () => {
  assert.equal(similarPoint('儿子出生比iPhone早三周', '婴儿比iPhone早三周出生'), true)
  assert.equal(similarPoint('来访者增加了10人', '来访者增加了12人'), false)
  assert.equal(similarPoint('市民支持延长营业时间', '市民反对延长营业时间'), false)
  const r = step(
    base(),
    [
      [
        '场地',
        [
          [1, '北门摆放饮水点'],
          [2, '北门摆放饮水点。'],
        ],
      ],
    ],
    { id: 2, text: '北门摆放饮水点。' },
  )
  assert.equal(r.state.branches[0].points.length, 1)
})
test('A picture must come from an audible term and cannot remain attached to unrelated revised copy', () => {
  const propose = (word, image) =>
    step(emptySynthesis(), [['场地', [[1, '北门摆放饮水点']]]], first, 1, { word, image })
  assert.equal(propose('路灯', '北门两旁的路灯亮起').picture, null)
  assert.equal(propose('饮水点', '饮水点显示品牌和标志').picture, null)
  const r = propose('饮水点', '北门树下摆放饮水点')
  assert.equal(r.picture.point, 'p1')
  const p = findPoint(r.state, 'p1').p
  p.image = 'photo'
  p.imageWord = '饮水点'
  const next = step(
    r.state,
    [['场地', [[1, '北门用于存放路障']]]],
    { id: 2, text: '刚才说错了，北门用于存放路障。' },
    1,
  )
  assert.equal(findPoint(next.state, 'p1').p.image, undefined)
  assert.equal(synthesisGraph(r.state).branches[0].groups[0].items[0].image, 'photo')
})
test('A model response that loses most of the existing map is held for review', () => {
  const s = step(
    emptySynthesis(),
    [
      [
        '场地',
        [
          [1, '北门树下'],
          [2, '南门旁边'],
          [3, '西侧台阶'],
        ],
      ],
      [
        '物料',
        [
          [4, '桌布'],
          [5, '贴纸'],
        ],
      ],
    ],
    { id: 5, text: '还要加桌布和贴纸' },
  ).state
  assert.equal(step(s, [['场地', [[1, '北门树下']]]], { id: 6, text: '回到北门' }, 1).state, s)
})
test('Nine independent topics and their evidence survive a long talk, including focus beyond the seventh', () => {
  const names = ['背景', '场地', '布置', '餐点', '接驳', '时长', '展品', '反馈', '报名']
  const entries = names.map((name, i) => [name, [[i + 1, name + '安排']]])
  const prev = step(emptySynthesis(), entries.slice(0, 8), { id: 8, text: '接下来谈反馈安排' }).state
  const next = step(prev, entries, { id: 9, text: '报名安排' }).state
  assert.equal(next.branches.length, 9)
  assert.deepEqual(findPoint(next, 'p8'), findPoint(prev, 'p8'))
  assert.equal(next.activeId, 'p9')
  const world = layoutContinuousGraph(synthesisGraph(next))
  assert.equal(world.nodes.length, 19)
  assert.equal(world.byId.get(next.activeId).label, '报名安排')
})
test('Transcribed Chinese counts can be displayed as digits while wrong values and units are rejected', () => {
  const before = emptySynthesis()
  const attempt = (text, spoken = '挑战前，每天用手机两个小时，检查六十次。') =>
    step(before, [['习惯', [[1, text]]]], { id: 1, text: spoken }).state
  assert.equal(attempt('每天用手机2小时，检查60次').activeId, 'p1')
  assert.equal(attempt('每天检查六十次', '每天检查60次').activeId, 'p1')
  assert.equal(attempt('每天检查61次'), before)
  assert.equal(attempt('每天检查60小时'), before)
  assert.equal(attempt('每天检查六十分钟'), before)
  assert.equal(attempt('持续150分钟', '持续一百五十分钟').activeId, 'p1')
  assert.equal(attempt('来访者达到2008人', '来访者达到两千零八人').activeId, 'p1')
  assert.equal(attempt('每天检查60次', '每天检查160次'), before)
})
test('A dense projector follows the speaker without hiding the current note or its picture', async () => {
  const { liveCamera } = await import('../src/synthesisStage.js')
  const { fitContinuous } = await import('../src/continuousCanvas.js')
  const simple = layoutContinuousGraph(synthesisGraph(base()))
  assert.deepEqual(liveCamera(simple, 1920, 1080), fitContinuous(simple, 1920, 1080, null, 0.93))
  const items = Array.from({ length: 35 }, (_, i) => ({
    id: 'n' + i,
    text: '报名需要准备哪些材料',
    image: i === 34 ? 'pic' : undefined,
  }))
  const world = layoutContinuousGraph({
    presentation: true,
    activeId: 'n34',
    title: '集市报名',
    branches: [{ id: 'b', label: '报名', groups: [{ items }] }],
  })
  const point = world.byId.get('n34')
  const camera = liveCamera(world, 1920, 1080)
  assert.ok(camera.k * 40 >= 30)
  assert.ok((Math.abs(camera.y - point.y) + point.h / 2) * camera.k <= 540)
  assert.ok((Math.abs(camera.x - point.x) + point.w / 2) * camera.k <= 960)
  assert.ok((Math.abs(camera.y - point.iy) + 104) * camera.k <= 540)
  assert.ok((Math.abs(camera.x - point.ix) + 158) * camera.k <= 960)
  assert.equal(world.byId.size, 37)
  assert.deepEqual(liveCamera(world, 1920, 1080, camera), camera)
})
