import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analysisInput,
  attachEvents,
  bindEvents,
  confirmedEvents,
  eventKey,
  forecast,
  localSignal,
  rankTopic,
} from '../src/meetingGraph.js'
import { engineRehearsal } from '../src/topicRehearsal.js'
import { topicStructure } from '../src/topicFlow.js'
import { stageView } from '../src/editorial.js'
import { publicMap } from '../src/publicMap.js'
import { liveMarkdown } from '../src/live.js'
import { canvasData } from '../src/sessions.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { textCanvas } from '../src/launch.js'

const start = engineRehearsal()
const outline = start.outline
const add = (s, text, extra) => ({ ...s, records: [...s.records, { text, ...extra }] })
const speak = (text, extra) => add(start, text, extra)
const cue = '今天最重要的是安全离场。'
const purpose = '我们前面讲的散场时间、末班车和出口照明，其实都是为了保证大家能够安全离场。'
const target = '接下来把散场时间、末班车和出口照明这几个项目都纳入安全离场。'
const proposed = {
  intent: 'group',
  concept: '安全离场',
  topicIds: ['t6', 't7', 't8'],
  ref: 8,
  quote: target,
  relation: '归属',
}

test('one explicit mention earns focus, a purpose leaves eight branches, only an instruction makes a parent', () => {
  const all = [2, 3, 4, 5, 6].map((i) => stageView(engineRehearsal(i)))
  for (const state of all)
    assert.deepEqual(
      state.outline.map((t) => t.topicId),
      outline.map((t) => t.topicId),
    )
  const [before, focus, pair, group, revisit] = all.map((s) => s.structure)
  assert.equal(before.spotlight, undefined)
  assert.equal(focus.priority[0].label, '安全离场')
  assert.equal(focus.spotlight.count, 1)
  assert.equal(pair.spotlight.relation, '共同目的')
  assert.equal(pair.links[0].ref, 9)
  assert.deepEqual(pair.spotlight.children, [5, 6, 7])
  assert.equal(pair.groups.length, 0)
  assert.deepEqual(group.groups[0].children, [5, 6, 7])
  assert.equal(group.spotlight, undefined)
  assert.equal(group.links.length, 1)
  assert.equal(group.priority[0].links, 3)
  assert.equal(revisit.revisit.topic, 2)
  assert.match(liveMarkdown(all[2]), /安全离场 · 共同目的 · 散场时间、末班车、出口照明/u)
  assert.equal(topicStructure(all[1], [], false).spotlight, undefined)
  assert.equal(topicStructure(all[2], [{ label: '安全离场', mode: 'mute' }]).spotlight, undefined)
  assert.equal(topicStructure(add(all[3], '先别把这三项合在一起，我们还没定。')).groups.length, 0)
})
test('implicit reference needs immediate, unambiguous final evidence and the correct number', () => {
  const previous = { text: '我们前面讲的散场时间、末班车和出口照明。' }
  const text = '这三件事，其实都是为了保证大家能够安全离场。'
  assert.deepEqual(localSignal({ text }, outline, previous).children, [5, 6, 7])
  for (const prev of [
    undefined,
    { ...previous, partial: true },
    { ...previous, speakerReview: true },
    { text: '散场时间、末班车。' },
    { text: '散场时间、末班车和交通管制。' },
  ])
    assert.equal(localSignal({ text }, outline, prev), undefined)
  assert.equal(localSignal({ text: purpose }, [...outline, outline[7]]), undefined)
  assert.equal(localSignal({ text: purpose.replace('出口照明', '备用电源') }, outline), undefined)
  for (const r of [
    { text: cue, partial: true },
    { text: cue, final: false },
    { text: cue, speakerReview: true },
    ...['保密，', '可能', '先别', '我收回，', '如果', '不公开，'].map((prefix) => ({ text: prefix + cue })),
  ]) {
    assert.equal(localSignal(r, outline), undefined)
  }
  assert.equal(
    topicStructure(add(speak(cue), '刚才说错了，我收回。')).priority.some((t) => t.label === '安全离场'),
    false,
  )
})
test('weight saturates at 100 and uses distinct turns, seconds and recency separately', () => {
  assert.equal(
    rankTopic({ explicit: true, links: 100, decision: true, count: 42, seconds: 300, age: 0 }),
    100,
  )
  assert.equal(rankTopic({ explicit: false, links: 0, decision: false, count: 30, seconds: 0, age: 12 }), 15)
  const s = speak('我再强调一次，末班车。', { at: '02:15', to: '02:45' })
  const t = topicStructure(s).priority[0]
  assert.equal(t.label, '末班车')
  assert.equal(t.seconds, 30)
  assert.equal(t.count, 2)
  assert.equal(t.score, 48)
})
test('model grouping waits for confirmation, can be declined or undone and cannot survive a correction', () => {
  const base = speak(target)
  const semanticEvents = attachEvents(base, [proposed], [8], 'deepseek-pro')
  const s = { ...base, id: 's', semanticEvents }
  const event = topicStructure(s).suggestions[0]
  assert.equal(topicStructure(s).groups.length, 0)
  const accepted = { ...s, acceptedEvents: [eventKey(event)] }
  const group = topicStructure(accepted).groups[0]
  assert.deepEqual(group.children, [5, 6, 7])
  assert.equal(topicStructure({ ...accepted, rejectedGroups: [group.signature] }).groups.length, 0)
  assert.equal(topicStructure({ ...s, dismissedEvents: [eventKey(event)] }).suggestions.length, 0)
  const saved = canvasData({ ...accepted, autoSwitch: true, artLimit: 5 })
  assert.equal(saved.autoSwitch, undefined)
  assert.equal(saved.artLimit, undefined)
  assert.equal(topicStructure(saved).groups.length, 1)
  const edit = correctionPatch(saved, { speaker: '', text: '还没有定。', index: 8 })
  assert.equal(topicStructure({ ...saved, ...edit }).groups.length, 0)
  assert.equal(topicStructure({ ...saved, ...edit, ...correctionUndo(saved) }).groups.length, 1)
  assert.equal(
    confirmedEvents({ ...s, outline: outline.map((t) => (t.topicId === 't8' ? { ...t, label: '其他' } : t)) })
      .length,
    0,
  )
  assert.equal(confirmedEvents({ ...s, records: speak('后来补充，' + target).records }).length, 0)
})
test('intent checks reject invented quotes, ids and decisions, a purpose cannot be approved as a parent', () => {
  const s = speak(target)
  for (const patch of [
    { ref: 7 },
    { quote: target + '伪造' },
    { topicIds: ['t6', 't6'] },
    { topicIds: ['t6', 't66'] },
    { intent: 'decide' },
    { concept: '消防疏散' },
    { labels: 't6', evidence: target },
  ]) {
    assert.equal(bindEvents(s, [{ ...proposed, ...patch }], [8]).length, 0)
  }
  const rows = bindEvents(speak(purpose), [{ ...proposed, quote: purpose }], [8])
  assert.equal(rows[0].intent, 'associate')
  assert.equal(rows[0].relation, '共同目的')
  const data = analysisInput({
    ...s,
    records: [
      { text: cue, speaker: '真名' },
      { text: '保密，这条不能发。' },
      { text: target, partial: true },
      { text: target, speakerReview: true },
    ],
  })
  assert.deepEqual(data.turns, [{ ref: 0, text: cue }])
  assert.equal(data.topicIndex.length, 8)
  assert.doesNotMatch(JSON.stringify(data), /真名|保密/u)
  const publicData = publicMap(stageView({ ...speak(purpose), semanticEvents: rows }), true)
  assert.equal(publicData.structure.spotlight.relation, '共同目的')
  assert.doesNotMatch(
    JSON.stringify(publicData),
    /evidence|priority|suggestions|semanticEvents|quote|topicIds|ref"|其实都是为了/u,
  )
})
test('a private pasted turn stays out of the projection and summary request while original numbering survives', async () => {
  const text = '照明：测试路灯\n保密，嘉宾姓名小林。\n车辆：末班车十点'
  const s = await textCanvas({ text, writer: 'excerpt' })
  assert.deepEqual(s.sources.车辆, [2])
  assert.doesNotMatch(JSON.stringify(publicMap(stageView(s), false)), /小林/)
  await textCanvas({ text, writer: 'deepseek' }, async (_, payload) => {
    assert.doesNotMatch(payload.text, /小林/)
    return { outline: [{ label: '照明', points: ['测试路灯'] }] }
  })
  assert.equal(forecast({ text: '接下来，我给大家介绍一下我们在海上风电方面的三个突破。' }).count, 3)
})
