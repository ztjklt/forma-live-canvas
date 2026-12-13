import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogue } from '../src/inkArt.js'
import { artworks, sketchSrc } from '../src/art.js'
import { houseArt, visualExample, stageView, matchPhotos } from '../src/editorial.js'
import { chartTurn, liveMap } from '../src/live.js'
import { balancedMap, portraitMap, getCamera } from '../src/model.js'
import { visualSettings, visualKey } from '../src/visuals.js'
import { deepOutline, qwenOutline, summarize } from '../server/providers.js'

test('all local drawings have a stable alternate rendition, other assets are unchanged', () => {
  assert.equal(houseArt.length, catalogue.length + 3)
  const sources = new Set()
  for (const a of artworks) {
    assert.equal(sketchSrc(a.src), sketchSrc(a.src))
    for (const src of [a.src, sketchSrc(a.src)]) {
      assert.ok(src.startsWith('data:image/svg+xml;base64,'))
      const svg = atob(src.split(',')[1])
      assert.doesNotMatch(svg, /undefined|NaN|<script|<foreignObject|href="(?!#)/)
      sources.add(src)
    }
  }
  assert.equal(sources.size, 16)
  assert.equal(sketchSrc('data:image/gif;base64,R0lGODlh'), 'data:image/gif;base64,R0lGODlh')
})

test('explicit choice wins on normal loads, style links only override their own preview', () => {
  const old = [globalThis.localStorage, globalThis.window, globalThis.location]
  try {
    globalThis.window = { matchMedia: () => ({ matches: true }) }
    globalThis.location = { search: '' }
    globalThis.localStorage = { getItem: () => null }
    assert.deepEqual(visualSettings(), { theme: 'ink', motion: false, reactions: true, emphasis: true })
    globalThis.localStorage = {
      getItem: (k) =>
        k === visualKey
          ? JSON.stringify({ theme: 'sketch', motion: true, reactions: false, emphasis: false })
          : null,
    }
    assert.deepEqual(visualSettings(), { theme: 'sketch', motion: true, reactions: false, emphasis: false })
    globalThis.location.search = '?style=night'
    assert.equal(visualSettings().theme, 'night')
    assert.equal(visualSettings().emphasis, false)
    globalThis.location.search = ''
    assert.equal(visualSettings().theme, 'sketch')
  } finally {
    for (const [i, name] of ['localStorage', 'window', 'location'].entries()) {
      if (old[i] === undefined) delete globalThis[name]
      else globalThis[name] = old[i]
    }
  }
})

test('sample shows a quote, restrained reaction and both charts in every layout without collisions', () => {
  const s = stageView(visualExample())
  const map = liveMap(s)
  assert.deepEqual(
    map.filter((n) => n.series).map((n) => n.series.type),
    ['line', 'ring'],
  )
  assert.equal(map.find((n) => n.mood).label, '没想到，老码头成了露天舞台')
  assert.equal(map.find((n) => n.kind === 'quote').citation.name, '夏禾')
  assert.equal(map.find((n) => n.kind === 'photo').image, artworks.find((a) => a.id === 'bike').src)
  assert.equal(
    map.findIndex((n) => n.kind === 'photo'),
    map.findIndex((n) => n.label.includes('绿道')) + 1,
  )
  for (const [w, h, nodes] of [
    [1280, 560, map],
    [713, 635, balancedMap(map)],
    [390, 658, portraitMap(map)],
  ]) {
    const c = getCamera(nodes, 'root', { w, h, x: w / 2, y: h / 2 })
    for (const [i, n] of nodes.entries()) {
      assert.ok(Math.abs(c.x + c.s * n.x - w / 2) + (c.s * n.w) / 2 <= w / 2)
      assert.ok(Math.abs(c.y + c.s * n.y - h / 2) + (c.s * n.h) / 2 <= h / 2)
      for (const m of nodes.slice(0, i))
        assert.ok(Math.abs(n.x - m.x) * 2 >= n.w + m.w || Math.abs(n.y - m.y) * 2 >= n.h + m.h)
    }
  }
})

test('images need a visible clue, match the strongest point and leave negative contexts and manual removals alone', () => {
  const s = {
    title: '讨论',
    outline: [{ label: '现场', points: ['先看一下周围', '一起骑车逛绿道'] }],
    sources: { 现场: [0] },
    records: [{ text: '河岸有座大桥' }],
  }
  assert.equal(matchPhotos(s).现场.anchor, '一起骑车逛绿道')
  s.outline[0].points = ['不放骑车和绿道的照片']
  assert.deepEqual(matchPhotos(s), {})
  s.outline[0].points = ['终于赢得冠军']
  assert.equal(stageView(s).photos.现场.src, '/art/celebrate.gif')
  s.outline[0].points = ['未能赢得冠军']
  assert.deepEqual(matchPhotos(s), {})
  s.outline[0].points = ['一起骑车逛绿道']
  s.photos = { 现场: null }
  assert.equal(matchPhotos(s).现场, null)
})

test('emotional cues exclude serious and ambiguous statements, and occur at most once per page', () => {
  const outline = ['没想到出了事故', '没想到吗？', '太棒了', '终于成功了', '太好了'].map((text, i) => ({
    label: '主题' + i,
    points: [text],
  }))
  const s = stageView({ title: '现场', outline })
  assert.deepEqual(Object.keys(s.reactions), ['主题2', '主题4'])
  assert.deepEqual(
    stageView({
      title: '记录',
      outline: [{ label: '反馈', points: ['这里成了露天舞台'] }],
      records: [{ text: '没想到，这里成了露天舞台！' }],
      sources: { 反馈: [0] },
    }).reactions,
    { 反馈: { point: 0, mood: 'wow' } },
  )
})

test('structured, finalized Chinese speech avoids a writer call without dropping numbers', async (t) => {
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('must not contact a writer')
  })
  const input = { text: '到访人数，周五120人，周六260人，周日320人。', previous: [], title: '周末' }
  const branch = { label: '到访人数', points: ['周五120人', '周六260人', '周日320人'] }
  assert.deepEqual(chartTurn(input.text), branch)
  for (const result of [
    await deepOutline({}, input),
    await qwenOutline(input),
    await summarize({}, 'gemini', input),
    await summarize({}, 'openai', input),
  ])
    assert.deepEqual(result, [branch])
  assert.equal(globalThis.fetch.mock.calls.length, 0)
  assert.equal(chartTurn('到访人数，周五120人，周六大概260人，周日320人。'), null)
  assert.equal(chartTurn('到访人数，周五120人，周六260人，周日320人。后来统计有误。'), null)
  assert.ok(
    liveMap({
      title: '统计',
      outline: [{ label: '数据', points: ['北京 30人', '天津 50人', '上海 3元'] }],
    }).every((n) => n.kind !== 'chart'),
  )
})
