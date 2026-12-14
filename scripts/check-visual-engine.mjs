// No service calls. Use linked local programme transcripts when present.
// Keep audio, raw transcripts and individual quotes out of output files.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixtureDir } from '../server/archive.js'
import { literalTurn, identifyTopics } from '../src/topicFlow.js'
import { appendExcerpt } from '../src/corrections.js'
import { stageView } from '../src/editorial.js'
import { engineSteps, engineRehearsal } from '../src/topicRehearsal.js'
import { chooseVisual } from '../src/visualDecision.js'
import { nextScene, validScene, readingTime } from '../src/guidePacing.js'
import { publicMap } from '../src/publicMap.js'
import { liveMap } from '../src/live.js'
import { reportSource } from '../src/ai.js'
import interview from '../src/interview.json' with { type: 'json' }
import archive from '../src/listeningRuns.json' with { type: 'json' }

let calls = 0
globalThis.fetch = async () => {
  calls++
  throw Error('回放禁止联网')
}
const checks = [
  ['以前两小时，这次三十分钟。', 'bars'],
  ['以前两小时，这次可能三十分钟。', 'hold'],
  ['因为下雨，所以演出改到室内。', 'cause'],
  ['首先清场，然后关灯，最后锁门。', 'steps'],
  ['一方面增加班次，另一方面保留夜班车。', 'contrast'],
  ['保密，今天最重要的是预算。', 'hold'],
  ['刚才说错了，是十万元。', 'hold'],
]
const actual = checks.map(([text]) => chooseVisual({ outline: [], records: [{ text }] }).winner.kind)
assert.deepEqual(
  actual,
  checks.map(([, kind]) => kind),
)
const chart = interview.transcript.findIndex((r) => r.node === 'chart')
const { title, rows } = reportSource(null, interview.transcript.slice(0, chart + 1))
const scene = chooseVisual({ title, records: rows, outline: [] }, { mode: 'interview' })
assert.equal(scene.winner.kind, 'bars')
assert.deepEqual(
  scene.winner.card.bars.map((b) => b.width),
  [100, 25],
)
const demo = engineSteps.map((_, i) => stageView(engineRehearsal(i)))
assert.deepEqual(
  demo.slice(0, 3).map((s) => s.outline.length),
  [1, 4, 8],
)
const stages = demo.slice(2)
const boards = stages.map((s) => liveMap(publicMap(s, true)))
assert.deepEqual(
  stages.map((s) => chooseVisual(s).winner.kind),
  ['map', 'map', 'map', 'map', 'map', 'hold', 'points', 'bars'],
)
assert.equal(stages[1].structure.spotlight.explicit, true)
assert.deepEqual(stages[2].structure.spotlight.children, [5, 6, 7])
assert.equal(stages[2].structure.groups.length, 0)
assert.deepEqual(stages[3].structure.groups[0].children, [5, 6, 7])
assert.equal(stages[4].structure.revisit.topic, 2)
assert.equal(stages[5].artPlan.next, null)
assert.equal(chooseVisual(stages[5]).prep.slots.length, 3)
const distance = (from, to, ids) =>
  Math.max(
    ...ids.map((i) => {
      const find = (board) => board.find((n) => n.id === 'topic-t' + i)
      const a = find(boards[from]),
        b = find(boards[to])
      return Math.hypot(a.x - b.x, a.y - b.y)
    }),
  )
const linked = distance(0, 2, [1, 2, 3, 4, 5, 6, 7, 8]),
  grouped = distance(2, 3, [1, 2, 3, 4, 5])
assert.equal(linked, 0)
assert.equal(grouped, 0)
console.log('构造用例', checks.length, '项通过，访谈用时图比例 4∶1，试演 10 步通过')
console.log('共同目的八项最大位移', linked, '归组后其他五项最大位移', grouped, '画布单位')

// Small regression set chosen by reading the second capture of these public
// fixture episodes. A mid-turn question followed by an answer must not
// become an isolated question. These are not a blind accuracy benchmark.
const points = {
  b2: { 12: 'question', 13: 'pair', 15: 'question' },
  b3: { 3: 'map', 29: 'map', 59: 'question', 67: 'question' },
  b4: { 38: 'map', 83: 'question' },
  i1: { 80: 'map', 130: 'question' },
  i2: { 66: 'map' },
  s1: { 6: 'question', 26: 'map' },
  s2: { 8: 'map', 30: 'map' },
}
let programs = 0,
  correct = 0,
  count = 0,
  frames = 0,
  held = 0,
  switched = 0,
  unexpected = 0
const times = []
// Simulate the former fixed gate and the current gate with the same selector.
// Count actual cue changes, not provisional winners. A safety withdrawal is
// immediate for both and is never counted as a reading-time violation.
function replay(adaptive) {
  let frame, pending, clock, now
  const counts = { changes: 0, short: 0, withdrawals: 0 }
  function flush(t) {
    if (!pending || pending.due > t) return
    if (frame?.card && pending.due - frame.revision < readingTime(frame.card)) counts.short++
    if (pending.card || frame?.card) counts.changes++
    frame = { ...pending, revision: pending.due }
    if (frame.card) clock = frame.revision
    pending = null
  }
  return {
    start() {
      frame = pending = null
      clock = -Infinity
      now = 0
    },
    push(view, end) {
      now = Math.max(now, Math.round(end * 1000))
      flush(now)
      const decision = chooseVisual(view, { current: frame?.card?.kind })
      if (decision.blocked || (adaptive && frame && !validScene(frame, view, decision))) {
        if (frame?.card) counts.withdrawals++
        frame = pending = null
        return
      }
      if (adaptive) pending = nextScene({ live: view, decision, frame, pending, now })
      else
        pending = decision.key ? { card: decision.winner.card, due: Math.max(now + 650, clock + 2400) } : null
    },
    end: () => flush(Infinity),
    counts,
  }
}
const fixed = replay(false),
  paced = replay(true)
let timed = 0
for (const sample of archive) {
  let data
  try {
    data = JSON.parse(await readFile(join(fixtureDir, sample.id + '.json'), 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    continue
  }
  programs++
  for (const [run, { rows }] of data.entries()) {
    const timedRun = rows.every((r) => Number.isFinite(r.end))
    fixed.start()
    paced.start()
    // No future transcript or final summary fed to the selector.
    const live = {
      title: sample.title,
      sceneMode: sample.mode,
      writer: 'excerpt',
      outline: [],
      records: [],
      sources: {},
    }
    let current = 'map'
    for (const [i, r] of rows.entries()) {
      live.records.push(r)
      const start = performance.now()
      const turn = literalTurn(live, r, i) || appendExcerpt(live.outline, live.sources, r, i)
      live.outline = identifyTopics(turn.outline, live.outline)
      live.sources = turn.sources
      const view = stageView(live)
      const d = chooseVisual(view, { current })
      liveMap(publicMap(view, true))
      times.push(performance.now() - start)
      if (timedRun) {
        timed++
        fixed.push(view, r.end)
        paced.push(view, r.end)
      }
      if (run === 1 && points[sample.id]?.[i]) {
        const tested = chooseVisual(view, { mode: 'auto' }).winner.kind
        count++
        if (tested === points[sample.id][i]) correct++
        else console.log('固定样本变化', sample.id, i, tested)
      }
      if ((r.partial || r.final === false || r.speakerReview) && d.winner.card) unexpected++
      if (d.winner.kind === 'hold') {
        held++
        continue
      }
      if (d.winner.kind !== current) switched++
      current = d.winner.kind
      if (d.winner.card) frames++
    }
    fixed.end()
    paced.end()
  }
}
assert.equal(unexpected, 0)
assert.equal(correct, count)
assert.equal(calls, 0)
times.sort((a, b) => a - b)
const percentile = (q) => times[Math.floor(times.length * q)]?.toFixed(2)
if (programs) {
  console.log('本机节目', programs, '段，逐段回放', times.length, '条，固定判断样本', correct + '/' + count)
  console.log('候选卡片', frames, '保持画面', held, '画面类型切换', switched, '待复核误推', unexpected)
  console.log('按转写结束时间模拟', timed, '条，固定间隔 / 自适应间隔（切屏、未到阅读时长即切走、立即撤下）')
  console.log(fixed.counts, paced.counts)
  console.log(
    '纯本地分析与选图 P50 / P95',
    percentile(0.5),
    '/',
    percentile(0.95),
    'ms，不含渲染、转写及网络',
  )
} else console.log('未检测到本机节目，已跳过节目转写回放')
console.log('回放外部请求', calls, 'DeepSeek ¥0，GPT $0，Gemini $0')
