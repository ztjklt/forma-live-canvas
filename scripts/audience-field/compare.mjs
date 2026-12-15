// Compare captures of one authorised recording without provider requests.
// Public graph availability and the first sampled settled frame are separate.
// No inferred ASR stop is a human-labelled semantic boundary.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { audienceMap } from '../../src/engine/audienceMap.js'
import { isPublicMap } from '../../server/mapRoom.js'
import { stabilizeField } from '../../src/fieldLayout.js'
import { planField } from '../../src/engine/plan.js'
import { toTimeline } from './events.mjs'

const [term, original, shorter, revised] = process.argv.slice(2)
if (!revised) throw Error('需要检验词、原停顿复盘、短停顿复盘和新版复盘目录')
function inspect(dir) {
  const json = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
  const lines = (name) =>
    readFileSync(join(dir, name + '.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
  const summary = json('report')
  const input = json('input')
  const stream = toTimeline(lines('events'))
  const finals = stream.filter((e) => e.kind === 'final')
  const calls = lines('decisions')
  if (
    !input.finished ||
    !summary.complete ||
    !finals.length ||
    input.attempts.length !== 1 ||
    calls.length !== summary.decisions
  )
    throw Error('这份对照需要连续录音和匹配的完整整理记录')
  const length = finals.map((f) => f.end - f.begin).sort((a, b) => a - b)
  const partial = stream.find((e) => e.kind === 'partial' && e.text.includes(term))?.sourceClock
  const final = finals.find((e) => e.text.includes(term))
  const card = json('projection').find((p) => p.cards.some((c) => c.term === term))
  const usage = calls.at(-1).usage
  return {
    hash: input.hash,
    finals: finals.length,
    writer: calls.length,
    tokens: usage.tokens,
    estimatedCny: +usage.cost.toFixed(6),
    durationP50Ms: length[Math.ceil(0.5 * length.length) - 1],
    durationP95Ms: length[Math.ceil(0.95 * length.length) - 1],
    firstPublicMs: summary.firstPublicMs,
    earlyHints: summary.early.length,
    earlyHintsConfirmed: summary.early.filter((e) => e.agrees).length,
    held: summary.held.length,
    originalTopics: summary.finalGraph.originals,
    displayed: summary.finalGraph.branches,
    references: summary.finalGraph.links,
    resource: {
      term,
      partial,
      final: final?.sourceClock,
      asrEnd: final?.end,
      availableMs: card?.audioMs,
      fromPartialMs: card && partial != null ? card.audioMs - partial : null,
      fromAsrEndMs: card && final ? card.audioMs - final.end : null,
      mobile: card?.cards.find((c) => c.term === term)?.mobile,
    },
  }
}
const base = inspect(original),
  a = inspect(shorter),
  b = inspect(revised)
if (
  base.hash !== a.hash ||
  a.hash !== b.hash ||
  !readFileSync(join(shorter, 'events.ndjson')).equals(readFileSync(join(revised, 'events.ndjson')))
)
  throw Error('三段音频或两次整理使用的听写不同')
const get = (name) => JSON.parse(readFileSync(join(revised, name + '.json'), 'utf8'))
const frames = get('timeline').filter((f) => f.graph?.branches.length)
let placed,
  checked = 0,
  previousActive
const returns = []
for (const f of frames) {
  placed = stabilizeField(planField(f.graph).graph, placed)
  const phone = audienceMap({ infinite: { graph: placed } })
  if (!isPublicMap(phone)) throw Error('手机公开数据不完整 ' + f.at)
  checked++
  const selected = f.graph.branches.find((x) => (x.collection || x.revisit) && x.id === f.graph.activeId)
  if (selected && selected.id !== previousActive)
    returns.push({ at: f.at, id: selected.id, label: selected.label, topics: selected.groups.length })
  previousActive = f.graph.activeId
}
const report = { base, shorter: a, revised: b, checked, returns }
for (const [key, name] of [
  ['before', 'screen-hold'],
  ['after', 'screen'],
]) {
  if (key === 'before' && !existsSync(join(revised, name + '.json'))) continue
  const samples = get(name)
  for (const r of returns) {
    const next = samples.filter((s) => s.t >= r.at && s.t <= r.at + 10000)
    const selected = next.find((s) => s.focus === r.id)
    const settled = next.find(
      (s) => s.focus === r.id && s.visible?.includes(r.id) && (!s.settledFocus || s.settledFocus === r.id),
    )
    r[key] = {
      firstFocusSampleMs: selected?.t,
      firstSettledSampleMs: settled?.t,
      delayToSampleMs: settled ? settled.t - r.at : null,
    }
  }
  const card = samples.find((s) => s.resource === term && s.photo)
  const node = get('projection')
    .find((entry) => entry.audioMs === b.resource.availableMs)
    ?.cards.find((entry) => entry.term === term)?.node
  const shown =
    node &&
    samples.find(
      (s) =>
        s.t >= b.resource.availableMs &&
        s.focus === node &&
        s.visible?.includes(node) &&
        (!s.settledFocus || s.settledFocus === node),
    )
  report[key] = {
    sampleCount: samples.length,
    photoOpenMs: card?.t,
    firstSettledSampleMs: shown?.t,
    fromPartialMs: shown && b.resource.partial != null ? shown.t - b.resource.partial : null,
  }
}
writeFileSync(join(revised, 'compare.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
