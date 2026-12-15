// Feed only real final transcripts, in order. Skip idle audio, measuring API
// latencies and applying the results on a virtual speech clock. No saved
// outline, grouping or semantic decision is fed to either strategy.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createShadow } from '../../src/engine/adapters.js'
import { stageView } from '../../src/editorial.js'
import { analysisInput, isPrivate } from '../../src/meetingGraph.js'
import { writerContext, literalTurn } from '../../src/topicFlow.js'
import { projectStage } from '../../src/engine/project.js'
import { judgeTurn, repairPool, liveWait } from '../../src/engine/liveTurns.js'
import { reviewSchedule, threadRequest } from '../../src/engine/threads.js'
import { relationSchedule } from '../../src/engine/relationWindows.js'
import { visualStrategy, needsArbitration } from '../../server/visualStrategy.js'
import { privateTurn } from '../../server/topicEvents.js'
import { makeMeter } from '../../server/usage.js'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { source, hash } from './fixtures.mjs'
import { enrichGraph } from '../../src/engine/enrichment.js'
import { planField } from '../../src/engine/plan.js'
import { stabilizeField } from '../../src/fieldLayout.js'
import { audienceMap } from '../../src/engine/audienceMap.js'
import { isPublicMap } from '../../server/mapRoom.js'
const [mode, id] = process.argv.slice(2)
const writer = { luna: 'gpt-6-luna', sol: 'gpt-6.2-sol', sol0: 'gpt-6-sol' }[id]
assert(writer && ['--perform', '--offline'].includes(mode))
const real = mode === '--perform',
  dir = join('output/观众探索验证/混合模型试跑', id)
process.umask(0o077)
fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const save = (f, obj) => {
  const temp = join(dir, f + '.tmp')
  fs.writeFileSync(temp, JSON.stringify(obj))
  fs.renameSync(temp, join(dir, f + '.json'))
}
const info = read(join(source, 'input.json'))
assert(info.finished && info.hash === '3d1a3f5384243fc527277e1f94acea0f0ffab0340c2f8b7408345ae09c543df3')
const finals = fs
  .readFileSync(join(source, 'events.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
  .filter((o) => o.event.final)
assert.equal(finals.length, info.finals)
const title = JSON.parse(fs.readFileSync(join(source, 'decisions.ndjson'), 'utf8').split('\n')[0]).title
const live = {
  id: 'live-run',
  writer: 'deepseek',
  title,
  theme: 'ink',
  records: [],
  outline: [],
  sources: {},
  autoArt: false,
  threadMode: true,
}
const shadow = createShadow(live.id),
  pool = repairPool(),
  groups = reviewSchedule(),
  relations = relationSchedule()
const store = keyStore({}, real ? await macEntries() : null)
const overall = real ? makeMeter() : null
if (real) {
  await store.load(savedProviders())
  for (const p of ['openai', 'gemini', 'deepseek']) {
    await store.unlock(p)
    assert(store.status()[p]?.enabled, p)
  }
}
const requests = [],
  projection = [],
  timeline = [],
  inbox = [],
  pending = []
let prior,
  stable,
  clock = 0,
  arbitrations = 0
async function call(task, ref, input) {
  const key = task + '-' + ref,
    path = join(dir, key + '.json'),
    digest = hash(JSON.stringify([writer, task, input]))
  if (fs.existsSync(path)) {
    const saved = read(path)
    assert.equal(saved.digest, digest, key)
    requests.push(saved)
    return saved
  }
  assert(real, 'Missing offline record ' + key)
  const row = { task, ref, digest, at: clock },
    m = makeMeter(null)
  const strategy = visualStrategy(
    {
      ...store.env,
      meter: {
        add(e) {
          overall.add(e)
          m.add(e)
          row.provider = e.provider
          row.model = e.model
          row.usage = m.report().providers[e.provider]
        },
      },
    },
    writer,
  )
  const start = Date.now()
  try {
    row.result = await strategy[task](input)
  } catch (e) {
    row.error = e.name
  }
  row.ms = Date.now() - start
  save(key, row)
  requests.push(row)
  return row
}
function project(kind, ref, details = {}) {
  const before = prior?.graph?.revision
  prior = projectStage(stageView(live), shadow, { proposals: live.suggestions || [] }, prior)
  const graph = enrichGraph(prior.graph, prior, shadow.rows, {
    sessionId: live.id,
    role: 'presenter',
    images: {},
  }).graph
  if (graph.branches.length && before !== prior.graph.revision) {
    stable = stabilizeField(planField(graph).graph, stable)
    assert(isPublicMap(audienceMap({ infinite: { graph: stable } })))
    timeline.push({ at: clock, graph })
  }
  const cores = graph.branches.filter((b) => b.core).map((b) => b.label)
  const points = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  projection.push({
    kind,
    ref,
    at: clock,
    cores,
    n: graph.branches.length,
    points: points.length,
    links: graph.links.filter((e) => e.kind !== 'reference').length,
    cross: (graph.connections || []).filter((e) => e.kind !== 'reference').length,
    ...details,
  })
}
function drain(to) {
  pending.sort((a, b) => a.at - b.at)
  while (pending.length && pending[0].at <= to) {
    const e = pending.shift()
    assert(e.at >= clock)
    clock = e.at
    e.apply()
  }
  if (Number.isFinite(to)) clock = to
}
function later(at, apply) {
  pending.push({ at, apply })
}
async function schedule(ref) {
  const jobs = []
  for (const [lane, task] of [
    [groups, 'group'],
    [relations, 'relations'],
  ]) {
    const req = task === 'group' ? lane.take(prior, clock, true) : lane.take(prior, live.records, clock, true)
    if (!req) continue
    jobs.push(
      call(task, ref, req.input).then((row) => {
        later(clock + row.ms, () => {
          const checked = req.finish(row.result, prior)
          if (!checked) {
            projection.push({ ...projection.at(-1), kind: 'stale-' + task, at: clock, ref })
            return
          }
          if (task === 'group') live.structureReview = checked
          else live.relationReview = checked
          project(task, ref)
          if (task === 'relations')
            projection.at(-1).audit = prior.relationAudit.map(({ status, reason, index }) => ({
              status,
              reason,
              index,
            }))
        })
      }),
    )
  }
  await Promise.all(jobs)
}
function onFinal(ref, event) {
  const { final: text, at: begin, to: end } = event
  assert.equal(ref, live.records.length)
  live.records.push({ text, begin, end, recorded: true })
  shadow.sync(
    live.records,
    live.outline.map((b) => ({ id: b.topicId, label: b.label })),
  )
  inbox.push({ ref, ready: clock + liveWait(text, inbox.length > 0) })
  project('final', ref)
}
for (const [ref, { at, event }] of finals.entries()) later(at, () => onFinal(ref, event))
while (pending.length || inbox.length) {
  if (!inbox.length) {
    drain(Math.min(...pending.map((e) => e.at)))
    continue
  }
  const { ref, ready } = inbox[0]
  drain(Math.max(clock, ready))
  const record = live.records[ref],
    text = record.text
  if (isPrivate(record) || privateTurn(text)) {
    inbox.shift()
    continue
  }
  const local = literalTurn(live, record, ref)
  if (local) {
    Object.assign(live, local)
    project('local', ref)
    inbox.shift()
    continue
  }
  const refs = [ref],
    previous = writerContext(live.outline, text),
    context = analysisInput(live, refs),
    ticket = shadow.batch(refs)
  assert(context.turns.length)
  const input = { ...context, engineVersion: 2, previous, title, text, threads: threadRequest(prior) }
  const first = await call('draft', ref, input)
  pool.count()
  drain(clock + first.ms)
  let row = first
  if ((!first.result || (first.result.warning && !first.result.audit)) && first.usage?.failed) {
    const fallback = await call('repair', ref, input)
    drain(clock + fallback.ms)
    if (fallback.result?.audit) row = fallback
  } else if (needsArbitration(first.result) && arbitrations < 2 && inbox.length === 1) {
    arbitrations++
    const next = await call('arbitrate', ref, input)
    drain(clock + next.ms)
    if (next.result?.audit?.accepted.length) row = next
  }
  const turn = judgeTurn({
    live,
    refs,
    context,
    previous,
    result: row.result,
    shadow,
    ticket,
    writerModel: row.model,
  })
  if (!turn.stale) {
    Object.assign(live, turn.extras, turn.change)
    project('draft', ref, {
      ms: clock - finals[ref].at,
      published: turn.outline.flatMap((b) => b.points),
      model: row.model,
    })
    const gap = inbox.length === 1 && pool.take(turn, live, shadow)
    if (gap) {
      const extra = await call('repair', ref, gap.input)
      drain(clock + extra.ms)
      const second = judgeTurn({ ...gap, live, result: extra.result, shadow, writerModel: extra.model })
      if (second.change && inbox.length === 1) {
        Object.assign(live, second.extras, second.change)
        project('repair', ref, { published: second.outline.flatMap((b) => b.points) })
      }
    }
    if (turn.change) await schedule(ref)
  } else project('skipped', ref)
  inbox.shift()
  console.log(ref, row.model, clock, prior.graph.branches.length, projection.at(-1).cores.length)
}
assert.equal(live.records.length, finals.length)
const byModel = {}
for (const { model, provider, usage } of requests)
  if (usage) {
    const m = (byModel[model] ??= { provider, calls: 0, tokens: 0, cost: 0, failed: 0, unpriced: 0 })
    for (const k of ['calls', 'tokens', 'cost', 'failed', 'unpriced']) m[k] += usage[k]
  }
const result = {
  writer,
  byModel,
  final: projection.at(-1),
  firstTwo: projection.find((o) => o.cores.length >= 2),
  arbitrations,
  frames: timeline.length,
  finals: finals.length,
  errors: requests.filter((o) => o.error).length,
}
save('input', {
  duration: info.duration,
  hash: info.hash,
  finished: true,
  recordedFinals: true,
  virtualTime: true,
})
save('timeline', timeline)
save('projection', projection)
save('metrics', result)
console.log(JSON.stringify(result))
