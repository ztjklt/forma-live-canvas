import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createMap,
  getCamera,
  portraitMap,
  connector,
  zoomAt,
  phaseAt,
  exportMarkdown,
} from '../src/model.js'
import { liveMap, parseNotes, asNotes, metricsFor, liveMarkdown } from '../src/live.js'
import media from '../src/interview.json' with { type: 'json' }

test('Timing matches the interview and reveals parents before children', () => {
  const nodes = createMap()
  const visited = new Set()
  for (const [i, line] of media.transcript.entries()) {
    assert.equal(phaseAt(media.transcript, line.at), i)
    const n = nodes.find((x) => x.id === line.node)
    if (n.group !== n.id) assert.ok(visited.has(n.group))
    assert.ok(line.at < media.duration)
    visited.add(line.node)
  }
  assert.equal(visited.size, nodes.length)
  assert.match(exportMarkdown('试场', nodes, media.transcript), /01:20 林知夏/)
})

test('Overview fits stage, 720p editor, sidebar and phone without overlap', () => {
  for (const [w, h] of [
    [1920, 1080],
    [1280, 562],
    [810, 502],
    [390, 658],
    [360, 505],
  ]) {
    const all = w < 750 ? portraitMap(createMap()) : createMap()
    const cam = getCamera(all, 'root', { w, h, x: w / 2, y: h / 2 })
    all.forEach((n, i) => {
      assert.ok(Math.abs(cam.x + n.x * cam.s - w / 2) + (n.w / 2) * cam.s <= w / 2)
      assert.ok(Math.abs(cam.y + n.y * cam.s - h / 2) + (n.h / 2) * cam.s <= h / 2)
      for (const m of all.slice(0, i)) {
        assert.ok(
          Math.abs(m.y - n.y) * 2 >= m.h + n.h || Math.abs(m.x - n.x) * 2 >= m.w + n.w,
          n.id + '/' + m.id,
        )
      }
      if (i) assert.doesNotMatch(connector(all[0], n).d, /NaN/)
    })
  }
})

test('Zoom preserves the point under the cursor and clamps the range', () => {
  const a = { x: 21, y: -1, s: 0.6 },
    p = { x: 60, y: 45 }
  const b = zoomAt(a, p, 7)
  assert.equal(b.s, 4.8)
  for (const k of ['x', 'y']) assert.ok(Math.abs((p[k] - a[k]) / a.s - (p[k] - b[k]) / b.s) < 1e-6)
})
test('Manual map input can be corrected, charted and exported with original text', () => {
  const outline = parseNotes('街道:散步;骑车\n时间：步行 30 分钟；骑车 10 分钟')
  assert.deepEqual(parseNotes(asNotes(outline)), outline)
  assert.throws(() => parseNotes('这是非结构化输入'))
  assert.throws(() => parseNotes('甲：一；二；三；四；五；六；七'))
  const live = { title: '湖畔城市', outline, records: [{ text: '说话人原文' }] }
  const chart = liveMap(live).find((n) => n.kind === 'chart')
  assert.equal(chart.metrics[1].width, 100 / 3)
  assert.equal(metricsFor(['去年 10 次', '今年 8 天']), null)
  assert.equal(metricsFor(['上午 0 次', '下午 0 次']), null)
  assert.match(liveMarkdown(live), /说话人原文/)
})
