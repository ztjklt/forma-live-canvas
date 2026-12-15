// Read-only evidence for the v0.1.0 review. Read JSON, never run the archived
// page. Measurements describe the archived decisions, not a new model run.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { layoutField } from '../../src/fieldLayout.js'
import { insideFrame, resolveFieldView } from '../../src/fieldCamera.js'

const file = new URL('../../previews/多核心画布/无聊与灵感·逐句回放.html', import.meta.url)
const html = readFileSync(file, 'utf8')
const data = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)
assert.ok(data, '未找到画布回放数据')
const { timeline, transcript, photos } = JSON.parse(data[1])
const digest = createHash('sha256').update(JSON.stringify(timeline)).digest('hex')
const subtitleDigest = createHash('sha256').update(JSON.stringify(transcript)).digest('hex')
assert.equal(
  digest,
  '0181a512cab437b55253a6aa0e3d5264cf9bcc0481a08c61ec10dd5eee3ec19c',
  '回放更新了。请另建样本版本，保留原基线',
)
assert.equal(
  subtitleDigest,
  '41502c3f598f1d9958cff5cdeea9627b8941df130fe26795e6f40cda30fdb69f',
  '字幕版本变化，请重新核对转场与结论范围',
)
const last = timeline.at(-1).graph
const items = (b) => b.groups.flatMap((g) => g.items)
const owner = (graph, id) => graph.branches.find((b) => b.id === id || items(b).some((n) => n.id === id))
const at = (seconds) => timeline.findLast((t) => t.at <= seconds).graph
const connected = new Set()
for (const e of last.links) {
  const a = owner(last, e.from),
    b = owner(last, e.to)
  if (a && b && a !== b) {
    connected.add(a.id)
    connected.add(b.id)
  }
}
const first = timeline.find((t) => owner(t.graph, 'p64'))
assert.ok(first, '未找到楼梯案例')
const revised = timeline.find((t) => t.at > first.at && owner(t.graph, 'p64')?.label === '创造力因人而异')
const resume = transcript.find((t) => t.text.includes('回到挑战周'))
const conclusion = transcript.find((t) => t.text.includes('创造力') && t.text.includes('对于不同的人来说'))
const spoken = transcript.find((t) => t.text.includes('120 分钟') && t.text.includes('114 分钟'))
const chart = timeline.find((t) =>
  t.graph.branches.flatMap(items).some((n) => n.id === 'p78' && /114分钟/.test(n.text)),
)
assert.ok(revised && resume && conclusion && spoken && chart, '缺少对照时间点')
const interval = timeline.filter((t) => t.at >= first.at && t.at < revised.at)
assert.ok(
  interval.every((t) => owner(t.graph, 'p64')?.label === '注意力成为商品'),
  '期间归属有变化',
)
// Match the interactive preview, which uses a cue tag for each recorded point.
function world(s) {
  const g = structuredClone(at(s))
  for (const p of g.branches.flatMap(items)) {
    p.tag = [Math.floor(p.cue / 60), Math.floor(p.cue % 60)].map((v) => String(v).padStart(2, '0')).join(':')
    p.image = photos[p.image]
  }
  return layoutField(g)
}
const before = world(622),
  after = world(631),
  target = before.byId.get('p61')
const region = { x: target.x, y: target.y, w: 950, h: 600 }
const visible = (w) => {
  const view = resolveFieldView(w, { region }, 1920, 1080)
  return insideFrame(w.byId.get('p61'), view, 1920, 1080, 1)
}
console.log(
  JSON.stringify(
    {
      timelineSha256: digest,
      subtitleSha256: subtitleDigest,
      frames: timeline.length,
      topics: last.branches.length,
      points: last.branches.flatMap(items).length,
      singletonTopics: last.branches.filter((b) => items(b).length === 1).length,
      links: last.links.length,
      relationTypes: [...new Set(last.links.map((e) => e.kind))],
      noCrossTopicLinks: last.branches.length - connected.size,
      stairs: {
        resumeSubtitleStart: resume.at,
        first: first.at,
        firstOwner: owner(first.graph, 'p64').label,
        conclusionSubtitleStart: conclusion.at,
        conclusionSubtitleEnd: conclusion.end,
        wrongSnapshots: interval.length,
        revised: revised.at,
        laterOwner: owner(revised.graph, 'p64').label,
        durationSeconds: +(revised.at - first.at).toFixed(3),
        subtitleEndToRevisionSeconds: +(revised.at - conclusion.end).toFixed(3),
      },
      data: {
        subtitleEnd: spoken.end,
        firstGraph: chart.at,
        gapSeconds: +(chart.at - spoken.end).toFixed(3),
      },
      // Rerun the *working tree* projector on archived snapshots. This may change
      // when geometry changes. A fixed rectangle is not meant to follow a node.
      fixedRectangle: { region, at622: visible(before), at631: visible(after) },
    },
    null,
    2,
  ),
)
