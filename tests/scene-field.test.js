import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { planField } from '../src/engine/plan.js'
import { publisher, subscriber } from '../src/engine/publication.js'
import { stageView } from '../src/editorial.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { publicStageGraph } from '../src/stageGraph.js'
import { roundtable } from '../src/roundtable.js'

const points = (graph) => graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
function project(live, previous) {
  const journal = createShadow(live.id || 'demo')
  journal.sync(live.records)
  return projectStage(live, journal, { hidden: true }, previous)
}
function published(graph) {
  const challenge = 'audience-test'
  const channel = publisher()
  channel.connect(challenge)
  const message = structuredClone(channel.issue({ type: 'show', data: { infinite: { graph } } }))
  assert.ok(subscriber(challenge).accept(message))
  return message.data.infinite.graph
}

test('A selected interview pairs the public turns, including a narrow follow view and the projection', () => {
  const live = stageView(roundtable('interview'))
  const projection = project(live)
  const plan = planField(projection.graph, null, { width: 390 })
  for (const graph of [published(plan.graph), publicStageGraph(live, true)]) {
    assert.equal(graph.sceneMode, 'interview')
    assert.deepEqual(
      points(graph).map((p) => p.text),
      live.outline.flatMap((b) => b.points),
    )
    for (const branch of graph.branches) {
      const [prompt, response] = branch.groups[0].items
      assert.equal(prompt.sceneLabel, '提问')
      assert.equal(response.sceneLabel, '回应')
      assert.equal(response.replyTo, prompt.id)
    }
    assert.doesNotMatch(JSON.stringify(graph), /许言|周宁|主持人|sourceId|pointSources|speaker/)
  }
  assert.deepEqual(plan.companions, [points(plan.graph).at(-2).id])
  const projected = layoutField(published(stabilizeField(plan.graph)))
  for (const response of points(plan.graph).filter((p) => p.replyTo)) {
    assert.equal(projected.byId.get(response.id).linkTo, response.replyTo)
    assert.ok(
      projected.wires.some((w) => w.from === response.replyTo && w.to === response.id && w.label === '回应'),
    )
  }
  assert.equal(project(live, projection).graph, projection.graph)
  const reset = project({ ...live, sceneMode: 'auto' }, projection).graph
  assert.equal(reset.sceneMode, 'auto')
  assert.ok(reset.revision > projection.graph.revision)
  assert.deepEqual(
    points(reset).map((p) => p.id),
    points(projection.graph).map((p) => p.id),
  )
  assert.ok(points(reset).every((p) => !p.replyTo && !p.sceneLabel))
  assert.deepEqual(reset.links, projection.graph.links)
  assert.equal(project({ ...live, sceneMode: 'constructor' }).graph.sceneMode, 'auto')
})

test('A scene never publishes missing turns or pairs across withheld turns, one voice or a backchannel', () => {
  const prompt = { speaker: '访谈主持', text: '下一步该怎么做？' }
  const answer = { speaker: '受访嘉宾', text: '首先完善路口的灯光。' }
  const gap = { speaker: '内部专员', text: '内部补充内容。', private: true }
  for (const records of [
    [prompt, gap, answer],
    [prompt, { ...answer, speaker: prompt.speaker }],
    [prompt, { ...answer, text: '嗯嗯' }],
    [prompt, { ...answer, text: '你如何考虑？' }],
  ]) {
    const visible = records.filter((r) => !r.private)
    const live = {
      title: '河岸改造',
      writer: 'local',
      sceneMode: 'interview',
      records,
      outline: [{ label: '方案', points: visible.map((r) => r.text) }],
      sources: { 方案: [0, records.length - 1] },
    }
    const { graph, fallback } = project(live)
    for (const view of [graph, publicStageGraph(fallback, true)]) {
      assert.ok(points(view).every((p) => !p.replyTo))
      assert.doesNotMatch(JSON.stringify(view), /补充内容|专员|访谈主持|受访嘉宾/)
    }
    const only = project({ ...live, outline: [{ label: '方案', points: [visible[1].text] }] }).graph
    assert.deepEqual(
      points(only).map((p) => p.text),
      [visible[1].text],
    )
    assert.ok(!JSON.stringify(only).includes(prompt.text))
  }
})

test('Debate sides need a known speaker binding. A talk interleaves verified charts in source order', () => {
  const debate = stageView(roundtable('debate'))
  for (const graph of [project(debate).graph, publicStageGraph(debate, true)]) {
    assert.deepEqual(
      points(graph)
        .filter((p) => p.sceneLabel)
        .map((p) => p.sceneLabel),
      ['正方', '反方'],
    )
    assert.doesNotMatch(JSON.stringify(graph), /正方一辩|反方一辩/)
  }
  const unbound = { ...debate, outline: debate.outline.map(({ pointSources, ...b }) => b) }
  assert.ok(points(project(unbound).graph).every((p) => !p.sceneLabel))
  const talk = stageView(roundtable('talk'))
  const graph = planField(project(talk).graph).graph
  assert.deepEqual(
    graph.branches.map((b) => b.label),
    talk.outline.map((b) => b.label),
  )
  assert.equal(points(graph).filter((p) => p.mark).length, 2)
  assert.equal(points(graph).find((p) => p.text.startsWith('首先')).sceneLabel, '步骤')
})

test('Selected theme, gestures and ideas survive both projections. Disabling reactions clears the mood', () => {
  const words = ['终于成功，我们都非常开心。', '建议把光影投在旧墙上。']
  const live = {
    title: '河岸灯会',
    sceneMode: 'brainstorm',
    theme: 'night',
    autoArt: false,
    records: words.map((text) => ({ text })),
    outline: [{ label: '现场', points: words }],
    sources: { 现场: [0, 1] },
  }
  let prior
  for (const enabled of [true, false]) {
    const stage = stageView(live, true, undefined, enabled)
    prior = project(stage, prior)
    for (const graph of [
      published(planField(prior.graph).graph),
      publicStageGraph(stage, true, null, stage.theme),
    ]) {
      assert.equal(graph.theme, 'night')
      assert.equal(graph.reactions, enabled)
      assert.equal(points(graph)[0].mood, enabled ? 'happy' : undefined)
      assert.equal(points(graph)[1].sceneLabel, '想法')
    }
  }
})

test('Long approved text, standalone pictures and current chart artwork remain on the canvas', () => {
  const long = '经过老桥、河边步道和芦苇荡，'.repeat(20) + '最后到达北门。'
  const number = '通勤用时从40分钟降到35分钟。'
  const live = {
    title: '出行建议',
    sceneMode: 'talk',
    records: [{ text: number }],
    outline: [
      { label: '沿途说明', points: [long, '过桥后右转。'] },
      { label: '照片', points: [] },
      { label: '通勤用时', points: [number] },
    ],
    photos: {
      沿途说明: { src: '/art/walk.jpg', prompt: '私有绘图词' },
      照片: { src: '/art/river.jpg' },
      通勤用时: { src: '/art/bus.jpg' },
    },
    sources: { 通勤用时: [0] },
  }
  const projection = project(live)
  const graph = published(stabilizeField(planField(projection.graph).graph))
  const world = layoutField(graph)
  assert.equal(points(graph)[0].text, long)
  assert.equal(world.byId.get(points(graph)[0].id).label, long)
  for (const item of points(graph)) assert.equal(world.byId.get(item.id).image, item.image)
  assert.deepEqual(
    points(graph)
      .map((p) => p.image)
      .filter(Boolean),
    ['/art/walk.jpg', '/art/river.jpg', '/art/bus.jpg'],
  )
  assert.equal(points(graph).find((p) => p.mark)?.image, '/art/bus.jpg')
  assert.doesNotMatch(JSON.stringify(graph), /私有绘图词/)
  assert.equal(project(live, projection).graph, projection.graph)
  const removed = project({ ...live, records: [...live.records, { text: '撤回上一句。' }] }, projection).graph
  assert.doesNotMatch(JSON.stringify(removed), /bus\.jpg|35分钟/)
})
