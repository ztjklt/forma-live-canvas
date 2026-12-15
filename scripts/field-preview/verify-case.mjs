// Rebuild M2–M4 from the original final/reply clock. Keep all earlier
// facts, bind each point to its original final and stop on any wrong owner.
import { mkdirSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { archive, loadEvents } from './replay-events.mjs'
import { fieldFrame } from '../realtime-speech/field.mjs'
import { createShadow } from '../../src/engine/adapters.js'
const { values } = parseArgs({ options: { records: { type: 'string' }, out: { type: 'string' } } })
const historic = archive(),
  source = loadEvents(values.records)
const journal = createShadow('case')
const events = [
  ...historic.timeline.map((t) => ({ event: 'snapshot', ...t })),
  ...source.rows.filter((e) => e.event === 'final'),
].sort((a, b) => a.at - b.at)
const frames = [],
  summary = []
let previous,
  base,
  numberAt,
  held,
  explained,
  example,
  wrong = 0
for (const event of events) {
  const { at } = event
  if (event.event === 'snapshot') base = event.graph
  else journal.record(event, base?.branches || [])
  if (!base) continue
  const state = {
    ...base,
    links: [],
    sources: {},
    branches: base.branches.map((b) => ({
      ...b,
      points: b.groups
        .flatMap((g) => g.items)
        .map((p) => {
          const key = Number(p.id.slice(1))
          return { ...p, key, refs: [key], generated: !!p.image }
        }),
    })),
  }
  const result = fieldFrame(state, journal, previous, at * 1000)
  previous = result
  const graph = result.graph
  const story = graph.branches.find((b) =>
    b.groups.some((g) => g.items.some((p) => p.id === result.publicIds.get('p64'))),
  )
  if (story) {
    if (story.label.includes('广告') || story.label.includes('商品')) wrong++
    if (!held) held = at
    if (story.label === '创造力' && !explained) explained = at
    if (at < 679.15) {
      example ??= result.publicIds.get('p64')
      assert.equal(result.publicIds.get('p64'), example)
    }
  }
  if (
    !numberAt &&
    graph.branches.some((b) =>
      b.groups.some((g) => g.items.some((p) => p.mark?.a === 120 && p.mark.b === 114)),
    )
  )
    numberAt = at
  const reason =
    story && at < 679.15
      ? story.label === '案例待核'
        ? '举例尚未说完 · 暂存，不挂在广告竞拍下面'
        : '原话已给出解释 · 同一个案例接回「' + story.label + '」'
      : at >= 679.15
        ? '旧版此时才更正 · 新版保留同一个案例'
        : at >= 608.364
          ? '讲者回到挑战周 · 寻找案例的具体依据'
          : '原有画布 · 开始核对转场'
  if (at <= 603) frames[0] = { at: 603, graph, reason }
  else if (at < 682) frames.push({ at, graph, reason })
  if (at >= 603 && at < 682)
    summary.push({
      at,
      owner: story?.label,
      point: story ? result.publicIds.get('p64') : undefined,
      links: graph.links.length,
    })
}
const report = { source: source.source, hash: source.hash, wrong, held, explained, numberAt, steps: summary }
console.log(JSON.stringify(report))
assert.equal(wrong, 0)
assert.equal(held, 630.802)
assert.equal(explained, 648.166)
if (values.records) assert.equal(numberAt, 762.175)
if (values.out) {
  mkdirSync(values.out, { recursive: true })
  writeFileSync(join(values.out, 'case.json'), JSON.stringify({ frames, photos: historic.photos, report }))
}
