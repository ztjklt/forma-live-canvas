import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldDraft } from '../server/fieldDraft.js'
import { supportedNumbers, liveDeepOutline } from '../server/providers.js'
import { asNotes, parseNotes, fieldTextLimits } from '../src/live.js'
import { publicMap } from '../src/publicMap.js'
import { mergeTopics } from '../src/topicFlow.js'
import { dictatedDelta } from '../src/engine/dictated.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

const draft = (source, text, quote = source, label = '环评进度', ref = 7) =>
  fieldDraft(
    { label, points: [{ text, ref, quote }] },
    { turns: [{ ref: 7, text: source }] },
    supportedNumbers,
  )
const sentence = '保护规划要求地铁走线不在历史文化名城底下穿过'
const full = '其实，历史文化名城的保护规划保护里面是有一句要求：地铁走线不应该在它的底下穿过的。'
const axis = '中山大学中轴线问题2018年已解决，环评当时通过'
test('画布核验的长句与完整机构名可以原样编辑，经典提纲上限不变', () => {
  const long = '甲'.repeat(12)
  const points = [axis, sentence, '乙'.repeat(40)]
  const outline = [{ label: long, points }]
  assert.deepEqual(parseNotes(asNotes(outline), [], false, fieldTextLimits), outline)
  assert.throws(() => parseNotes(asNotes(outline)))
  assert.throws(() => parseNotes('环评进度：' + sentence))
  assert.throws(() => parseNotes('环评进度：' + points[2] + '乙', [], false, fieldTextLimits))
  assert.throws(() => parseNotes(long + '甲：一个要点', [], false, fieldTextLimits))
  assert.equal(draft(full, sentence, full, '历史文化名城保护规划').branches[0].points[0], sentence)
  assert.equal(draft(axis, axis).branches[0].points[0], axis)
  assert.equal(draft(points[2], points[2], points[2], long).branches.length, 1)
  for (const label of [long + '甲', 'constructor', '__proto__', '新：标题', '保密计划'])
    assert.equal(draft(full, sentence, full, label).branches.length, 0)
})
test('引用逐字对应指定发言，数字与单位不能从别段移入，记录拒绝原因', () => {
  const s = '在2018年，环评已经通过。'
  for (const [text, quote, ref] of [
    ['2018年环评已经通过', '环评已经通过', 7],
    ['2018年环评已经通过', s, 6],
    ['2018年环评已经通过', s, '7'],
    ['环评已经通过', '通过了环评', 7],
    ['可以进来帮你搬行李', s, 7],
    ['环评已经通过', null, 7],
    ['环评已经通过', {}, 7],
  ]) {
    const d = draft(s, text, quote, '环评进度', ref)
    assert.equal(d.branches.length, 0)
    assert.equal(d.audit.rejected.length, 1)
  }
  for (const text of ['原地保留300公顷红树', '原地保留300亩红树', '原地保留300多公顷红树'])
    assert.equal(draft('原地保留300多亩红树', text).branches.length, 0)
})
test('分开判断后续行为和前文的否定，防止剪掉条件、发言立场和问号', () => {
  const s = '环评已经通过，后来没有人跟进。'
  assert.equal(draft(s, '环评已经通过').branches.length, 1)
  for (const [source, text, quote] of [
    [s, '环评没有通过'],
    [full, sentence.replace('不', '')],
    ['尚未通过环评', '通过环评', '通过环评'],
    ['如果通过环评，地铁就会开工。', '地铁就会开工', '地铁就会开工'],
    ['地铁可能明年开工', '地铁明年开工'],
    ['地铁会开工？', '地铁会开工', '地铁会开工'],
    ['有人说地铁肯定通过环评', '地铁肯定通过环评'],
    ['如果修改规定，可能就能避免争议', '修改规定就能避免争议'],
  ])
    assert.equal(draft(source, text, quote).branches.length, 0, source)
  assert.equal(
    draft('还没有决定通过环评', '还没有决定通过环评', undefined, '决定通过环评').branches.length,
    0,
  )
})
test('无候选时保留独立问题，口头回应、订阅和孤立过场不作为提问', () => {
  for (const [q, ok] of [
    ['有没有一个两全其美的方案？', true],
    ['大家能否举举手？', false],
    ['喜欢的观众能否订阅节目？', false],
    ['Ted 中文演讲。', false],
  ]) {
    const answer = fieldDraft({ points: [] }, { turns: [{ ref: 0, text: q }] }, supportedNumbers)
    assert.deepEqual(
      answer.branches.flatMap((b) => b.points),
      ok ? [q] : [],
    )
  }
})
test('同一话题多次补充只合并新要点，回听定位到各自发言，公开图不传原句和下标', async (t) => {
  const label = '历史文化街区保护'
  const records = [
    { text: '先为老树登记。再对历史街区进行测绘。', begin: 10, recorded: true },
    { text: '历史文化街区保护要征集市民建议。', begin: 50, recorded: true },
  ]
  const candidates = [['先为老树登记', '再对历史街区进行测绘'], ['历史文化街区保护要征集市民建议']]
  let n = 0
  const live = { id: 'x', title: '城市发展', writer: 'deepseek', records, outline: [], sources: {} }
  t.mock.method(globalThis, 'fetch', async () => {
    const ref = n++
    const points = candidates[ref].map((text) => ({ ref, text, quote: text }))
    if (ref === 1) points.push({ ref, text: '去年有80次建议', quote: '征集市民建议' })
    return Response.json({ choices: [{ message: { content: JSON.stringify({ label, points }) } }] })
  })
  for (let ref = 0; ref < 2; ref++) {
    const { text } = records[ref],
      previous = live.outline
    const response = await liveDeepOutline(
      { DEEPSEEK_API_KEY: 'test' },
      {
        engineVersion: 2,
        title: live.title,
        topicIndex: [],
        turns: [{ ref, text }],
        text,
        previous,
      },
    )
    assert.deepEqual(response.outline, [{ label, points: candidates[ref] }])
    assert.equal(response.audit.rejected.length, ref)
    const delta = dictatedDelta(response.outline, previous, text, response.audit)
    Object.assign(live, mergeTopics(live, delta, [ref], previous))
  }
  assert.equal(n, 2)
  assert.deepEqual(live.outline[0].pointSources, [0, 0, 1])
  const shadow = createShadow(live.id)
  shadow.sync(records, [])
  const { graph } = projectStage(stageView(live), shadow)
  const items = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  assert.deepEqual(
    items.map((p) => p.cue),
    [10, 10, 50],
  )
  for (const data of [publicMap(live, false), graph])
    assert.doesNotMatch(JSON.stringify(data), /pointSources|audit|accepted|rejected/)
})

test('拆段以后旧来源失效，后面的要点跟随段落移动', async () => {
  const { correctionPatch } = await import('../src/corrections.js')
  const session = {
    writer: 'deepseek',
    records: [
      { text: '登记树木。联系社区。', speaker: '小王' },
      { text: '征求意见。', speaker: '小王' },
    ],
    sources: { 保护: [0, 1] },
    outline: [{ label: '保护', points: ['登记树木', '联系社区', '征求意见'], pointSources: [0, 0, 1] }],
  }
  const patch = correctionPatch(session, {
    index: 0,
    speaker: '小王',
    nextSpeaker: '小张',
    text: '登记树木。',
    second: '联系社区。',
  })
  assert.deepEqual(patch.outline[0].pointSources, [null, null, 2])
  assert.deepEqual(patch.sources.保护, [0, 1, 2])
  assert.deepEqual(session.outline[0].pointSources, [0, 0, 1])
})

test('全场索引之外的旧案例不能借新要点复活，分开标题依据、事实和因果', () => {
  const known = [{ label: '青石桥修缮', points: ['桥面登记测绘'] }]
  const audit = { accepted: [{ ref: 7, start: 0, end: 8 }] }
  const propose = (label, text, source) =>
    dictatedDelta([{ label, points: [text] }], [], source, audit, known)
  assert.deepEqual(propose('青石桥修缮', '湿地需要关注', '湿地需要关注。'), [])
  assert.equal(propose('青石桥修缮', '湿地缺少影响评估', '湿地项目缺少影响评估。')[0]?.label, '影响评估')
  assert.equal(propose('海岛公示标准', '该文件是国家标准', '该文件是国家标准。')[0].label, '国家标准')
  assert.equal(propose('楼宇改造', '拆除楼宇导致树木减少', '拆除楼宇，树木减少。').length, 0)
  assert.equal(propose('楼宇改造', '拆除楼宇导致树木减少', '拆除楼宇导致树木减少。').length, 1)
})

test('第七个已核验要点保留话题名，旧录音署名仍然隐藏', () => {
  const rows = [{ label: '青石桥修缮', topicId: 't1', points: ['一', '二', '三', '四', '五', '六'] }]
  const { outline, sources } = mergeTopics(
    { outline: rows, sources: {} },
    [{ label: '青石桥修缮', points: ['新增修缮日期'], pointSources: [7] }],
    [7],
  )
  assert.equal(outline.length, 2)
  assert.equal(outline[1].label, '青石桥修缮（2）')
  assert.deepEqual(sources[outline[1].label], [7])
  const output = publicMap({ outline: [...outline, { label: '小王·2', points: ['原句'] }] }, true).outline
  assert.equal(output[1].label, '青石桥修缮（2）')
  assert.equal(output[2].label, '片段 3')
})
