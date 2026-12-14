import test from 'node:test'
import assert from 'node:assert/strict'
import {
  identifyTopics,
  grouping,
  literalTurn,
  mergeTopics,
  topicStructure,
  writerContext,
} from '../src/topicFlow.js'
import { topicRehearsal } from '../src/topicRehearsal.js'
import { stageView } from '../src/editorial.js'
import { publicMap } from '../src/publicMap.js'
import { asNotes, chartFor, liveMap, liveMarkdown, parseNotes } from '../src/live.js'
import { connector } from '../src/model.js'
import { reportSource } from '../src/ai.js'
import { canvasData } from '../src/sessions.js'
import { publishScene } from '../src/composition.js'
import { cueList, findCorrections, safeHistory, snapshot } from '../src/playbook.js'
import { storyFor } from '../src/story.js'
import { correctionPatch } from '../src/corrections.js'
import { textCanvas } from '../src/launch.js'

const topics = [
  '公交客流',
  '地铁客流',
  '骑行人数',
  '步行人数',
  '轮渡客流',
  '出租客流',
  '班车客流',
  '站台客流',
]
const rows = (...lines) => lines.map((text) => ({ text }))
const projected = (s, layout = 'landscape') => liveMap(publicMap(stageView(s), true), {}, layout)

test('A spoken agenda can seed eight bare topics before later grouping and a specific return', async () => {
  const agenda =
    '我们今天讨论八个问题，分别是乐队演出、摊位安排、饮水点、志愿者、停车位、散场时间、末班车和出口照明。'
  const text = [
    agenda,
    '散场时间、末班车和出口照明，统一归到安全离场。',
    '回到饮水点，南门再增设一处。',
  ].join('\n')
  const s = await textCanvas({ text, writer: 'excerpt' })
  assert.equal(s.outline.length, 8)
  assert.equal(s.outline[0].points.length, 0)
  assert.deepEqual(s.sources.饮水点, [0, 2])
  assert.equal(parseNotes(asNotes(s.outline), [], true).length, 8)
  assert.deepEqual(topicStructure(s).groups[0].children, [5, 6, 7])
  assert.equal(projected(s).filter((n) => n.parentId).length, 3)
  for (const input of [agenda.replace('八个', '九个'), '如果' + agenda, agenda.replace('志愿者', '饮水点')])
    assert.equal(literalTurn({ writer: 'excerpt', outline: [] }, { text: input }, 0), null)
})

test('Eight chart topics return to the original branch, retain both sources and never promote axis ticks', () => {
  const records = rows(
    ...topics.map((t) => t + '，周一10人，周二16人，周三23人。'),
    '公交客流，周四40人，周五50人，周六60人。',
  )
  let session = { title: '出行', outline: [], records, photos: { 公交客流: null } }
  for (const [index, r] of records.entries()) session = { ...session, ...literalTurn(session, r, index) }
  const b = session.outline[0]
  assert.equal(session.outline.length, 8)
  assert.equal(b.topicId, 't1')
  assert.deepEqual(session.sources.公交客流, [0, 8])
  assert.equal(chartFor(b.points, b.label).series.values.length, 6)
  assert.deepEqual(Object.keys(stageView(session).emphasis), ['公交客流'])
  assert.equal(session.active, 0)
  assert.equal(session.photos.公交客流, null)
  assert.equal(
    stageView({
      title: '日程',
      outline: [{ label: '周一', points: ['见面'] }],
      records: rows('周一开会', '周一见面'),
    }).emphasis.周一.count,
    2,
  )
})

test('Writers see a bounded context with the matched earlier topic, and a delta can also return outside it', () => {
  const s = topicRehearsal(0)
  const previous = writerContext(s.outline, '回到乐队演出这件事')
  assert.equal(previous[0].label, '乐队演出')
  assert.ok(previous.length <= 3)
  assert.deepEqual(Object.keys(previous[0]).sort(), ['label', 'points'])
  const result = mergeTopics(s, [...previous, { label: '饮水点', points: ['南门加一处'] }], [8], previous)
  assert.equal(result.outline.length, 8)
  assert.equal(result.outline[2].topicId, s.outline[2].topicId)
  assert.deepEqual(result.outline[2].points, ['北门有一个', '南门加一处'])
  assert.deepEqual(result.sources.饮水点, [2, 8])
  assert.deepEqual(result.sources.乐队演出, [0])
  assert.deepEqual(s.outline[2].points, ['北门有一个'])
  const edited = identifyTopics([result.outline[2], result.outline[0]], result.outline)
  assert.equal(edited[0].topicId, result.outline[2].topicId)
})

test('Ambiguous legacy labels, different sites, full branches and incompatible units do not overwrite anything', () => {
  for (const [old, next] of [
    [['东门每天两百人'], ['西门每天三百人']],
    [
      ['周一10人', '周二12人', '周三15人'],
      ['周四12元', '周五16元', '周六20元'],
    ],
    [['一', '二', '三', '四', '五', '六'], ['第七']],
  ]) {
    const outline = [{ label: '客流', points: old }]
    const s = mergeTopics({ outline, sources: { 客流: [0] } }, [{ label: '客流', points: next }], [1])
    assert.equal(s.outline.length, 2)
    assert.deepEqual(s.outline[0].points, old)
    assert.deepEqual(s.sources.客流, [0])
    assert.deepEqual(s.sources[s.outline[1].label], [1])
  }
  const duplicate = { label: '交通', points: ['原文'] }
  const old = identifyTopics([duplicate, duplicate])
  const result = mergeTopics({ outline: old }, [{ label: '交通', points: ['补充'] }], [1])
  assert.equal(new Set(result.outline.map((b) => b.topicId)).size, 3)
})

test('A new focus can precede a title. Frequency never implies a parent or agreement', () => {
  const meeting = topicRehearsal(0)
  meeting.records = rows(
    '我们得考虑安全离场。',
    '安全离场关系到每一位游客。',
    '安全离场这一点很关键。',
    '我还是想聊安全离场。',
  )
  const graph = topicStructure(meeting)
  assert.deepEqual(graph.groups, [])
  assert.equal(graph.focus.label, '安全离场')
  assert.equal(graph.focus.count, 4)
  assert.equal(topicStructure(meeting, [{ label: '安全离场', mode: 'mute' }]).focus, undefined)
  meeting.records[2].partial = true
  assert.equal(topicStructure(meeting).focus, undefined)
  meeting.records[2] = { text: '保密，安全离场。' }
  assert.equal(topicStructure(meeting).focus, undefined)
})

test('A current report can supply an exact phrase, never the fourth vote or an obsolete claim', () => {
  const s = {
    ...topicRehearsal(),
    records: rows('优先看跨区接驳。', '跨区接驳要提前。', '跨区接驳有人管吗？', '跨区接驳先落实。'),
  }
  s.aiReport = { stamp: reportSource(s).stamp, topics: [{ title: '跨区接驳', refs: [1] }] }
  assert.equal(topicStructure(s).focus.count, 4)
  s.aiReport.topics[0].refs = [15]
  assert.equal(topicStructure(s).focus, undefined)
  s.aiReport.topics[0].refs = [1]
  s.records.pop()
  assert.equal(topicStructure(s).focus, undefined)
  s.aiReport.stamp = reportSource(s).stamp
  assert.equal(topicStructure(s).focus, undefined)
})

test('Only explicit links regroup the three named items. Others retain coordinates and identity', () => {
  const before = projected(topicRehearsal(1))
  const s = topicRehearsal(2)
  const nodes = projected(s)
  const group = nodes.find((n) => n.label === '安全离场')
  assert.equal(group.section, 3)
  assert.deepEqual(
    nodes.filter((n) => n.parentId === group.id).map((n) => n.label),
    ['散场时间', '末班车', '出口照明'],
  )
  for (const original of before.slice(1, 6)) {
    const item = nodes.find((n) => n.id === original.id)
    assert.deepEqual([item.x, item.y], [original.x, original.y])
  }
  assert.match(liveMarkdown(stageView(s)), /安全离场 · 散场时间、末班车、出口照明/)
  const graph = stageView(s).structure
  assert.equal(topicStructure({ ...s, rejectedGroups: [graph.groups[0].signature] }).groups.length, 0)
  const copy = canvasData({ id: 'copy', ...s, rejectedGroups: [graph.groups[0].signature] })
  assert.equal(topicStructure(copy).groups.length, 0)
  assert.equal(topicStructure({ ...s, needsReview: true }).groups.length, 0)
  const corrected = correctionPatch(s, { index: s.records.length - 1, speaker: '', text: '先不归组。' })
  assert.equal(topicStructure({ ...s, ...corrected }).groups.length, 0)
  const revised = { ...s, records: [...s.records, { text: '更正，撤回刚才的分组。' }] }
  assert.equal(topicStructure(revised).groups.length, 0)
})

test('Reject speculative, private, partial, missing and circular associations', () => {
  const s = topicRehearsal()
  const yes = '把末班车和出口照明归到安全离场'
  assert.equal(grouping(yes, s.outline).children.length, 2)
  assert.equal(grouping('安全离场包括末班车和出口照明。', s.outline).children.length, 2)
  for (const text of [
    '不要' + yes,
    yes + '吗？',
    '建议' + yes,
    '保密，' + yes,
    '末班车和未知归到安全离场',
    '末班车和出口照明归到末班车',
  ]) {
    assert.equal(grouping(text, s.outline), null, text)
  }
  for (const meta of [{ partial: true }, { final: false }, { speakerReview: '待核' }]) {
    assert.equal(topicStructure({ ...s, records: [{ text: yes, ...meta }] }).groups.length, 0)
  }
  const records = [...s.records, ...rows('末班车和出口照明归到散场时间', '散场时间和停车位归到末班车')]
  assert.equal(topicStructure({ ...s, records }).groups.length, 1)
})

test('Revisit, local paste, privacy and responsive graph geometry agree', async () => {
  const s = topicRehearsal(3)
  const state = await textCanvas({ writer: 'excerpt', text: s.records.map((r) => r.text).join('\n') })
  assert.deepEqual(state.sources.饮水点, [2, 13])
  assert.equal(state.outline.length, 9)
  assert.equal(state.outline.filter((b) => b.label === '安全离场').length, 1)
  assert.ok(state.outline.every((b) => !b.from))
  const map = publicMap(stageView(s), true)
  assert.doesNotMatch(
    JSON.stringify(map),
    /signature|records|refs|speaker|sources|latest|rejectedGroups|统一归到/,
  )
  for (const layout of ['landscape', 'portrait', 'balanced']) {
    const nodes = projected(s, layout)
    assert.equal(nodes.find((n) => n.label === '饮水点').note, '南门再增设一处')
    for (const [i, n] of nodes.entries()) {
      if (i)
        assert.doesNotMatch(
          connector(
            nodes.find((p) => p.id === (n.parentId || 'root')),
            n,
          ).d,
          /NaN|undefined/,
        )
      for (const other of nodes.slice(0, i))
        assert.ok(
          Math.abs(n.x - other.x) * 2 >= n.w + other.w || Math.abs(n.y - other.y) * 2 >= n.h + other.h,
          layout + '/' + other.label + '/' + n.label,
        )
    }
  }
})

test('A single explicit decision needs both current minutes and a supported visible point', () => {
  const s = {
    title: '夜市',
    outline: [{ label: '散场时间', points: ['演出提前半小时结束'] }],
    records: rows('今天确定，演出提前半小时结束。'),
  }
  const stamp = () => reportSource(s).stamp
  s.aiReport = { stamp: stamp(), decisions: [{ text: '演出提前半小时结束', refs: [1] }] }
  const check = () => liveMap(publicMap(stageView(s), false)).find((n) => n.kind === 'branch')
  assert.equal(check().note, '有会议决定')
  assert.equal(check().emphasis, undefined)
  s.aiReport.decisions[0].refs = [2]
  assert.equal(check().note, undefined)
  s.aiReport.decisions[0].refs = [1]
  s.records.push({ text: '更正，散场时间还没定。' })
  assert.equal(check().note, undefined)
  s.aiReport.stamp = stamp()
  assert.equal(check().note, undefined)
  s.records = rows('要不要决定演出提前半小时结束？')
  s.aiReport.stamp = stamp()
  assert.equal(check().note, undefined)
})

test('Interview timing comparison retains both evidence rows and the public question', () => {
  const records = [
    { text: '它真的让你画得更快了吗？', speaker: '主持人' },
    { text: '以前两小时，这次三十分钟。', speaker: '嘉宾' },
  ]
  const live = { title: '访谈', outline: [], records }
  const compose = () =>
    storyFor(
      cueList(records, live, true, [], 'interview').deck,
      live,
      'interview',
      [],
      findCorrections(records),
    )
  const card = compose().find((c) => c.answerChart)
  assert.equal(card.label, records[0].text)
  assert.deepEqual(card.indices, [0, 1])
  const frame = publishScene(card, 'ink', false)
  assert.equal(frame.speaker, undefined)
  assert.equal(frame.text, undefined)
  assert.deepEqual(
    frame.bars.map((b) => b.unit),
    ['小时', '分钟'],
  )
  assert.deepEqual(safeHistory([snapshot(frame, card, live, records)])[0].scene, frame)
  records[0].partial = true
  assert.equal(
    compose().some((c) => c.answerChart),
    false,
  )
  records[0] = { text: '不要上屏，快了吗？' }
  assert.equal(
    compose().some((c) => c.answerChart),
    false,
  )
})
