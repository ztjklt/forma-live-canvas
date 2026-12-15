// A paid run is deliberately separate from replay. Only the approved, local
// public roundtable fixture is selectable. Drop uncertain attributions before
// any request, group consecutive finals, never retry or prefetch a later turn.
import { parseArgs } from 'node:util'
import { join, resolve } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fixtureDir } from '../../server/archive.js'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { makeMeter } from '../../server/usage.js'
import { liveDeepOutline } from '../../server/providers.js'
import { privateTurn } from '../../server/topicEvents.js'
import { identifyTopics, writerContext, mergeTopics } from '../../src/topicFlow.js'
import { analysisInput, attachEvents, isPrivate } from '../../src/meetingGraph.js'
import { appendExcerpt } from '../../src/corrections.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { bindProposals, projectStage } from '../../src/engine/project.js'
import { publicStageGraph } from '../../src/stageGraph.js'
import { knowledgeStats } from '../../src/engine/graph.js'
import { isDeepStrictEqual } from 'node:util'

const { values } = parseArgs({
  options: { out: { type: 'string' }, perform: { type: 'boolean' }, replay: { type: 'boolean' } },
})
if (!values.out || !!values.perform === !!values.replay)
  throw Error('请选择 --out 工作目录 和 --perform 实际调用或 --replay 回放')
process.umask(0o077)
const dir = resolve(values.out)
if (values.perform) mkdirSync(dir, { recursive: false })
const log = (file, line) => appendFileSync(join(dir, file), JSON.stringify(line) + '\n')
const content = readFileSync(join(fixtureDir, 'b2.json'))
const sha = (s) => createHash('sha256').update(s).digest('hex')
const [{ rows }] = JSON.parse(content)
const used = makeMeter(null),
  meter = makeMeter()
const cached = values.replay
  ? readFileSync(join(dir, 'responses.ndjson'), 'utf8').trim().split('\n').map(JSON.parse)
  : []
const live = {
  id: 'table',
  title: '科学传播的辩论',
  theme: 'ink',
  writer: 'deepseek',
  sceneMode: 'debate',
  outline: [],
  records: [],
  sources: {},
  autoArt: false,
}
const journal = createShadow(live.id)
const frames = [],
  entries = [],
  proposals = []
let previous,
  lastAt = 0,
  attempts = 0,
  completed = 0,
  failures = 0,
  mismatch = 0,
  local = 0,
  skipped = 0,
  store
if (values.perform) {
  store = keyStore({}, await macEntries())
  await store.load(savedProviders())
  await store.unlock('deepseek')
  if (!store.status().deepseek.enabled) throw Error('请在本机设置 DeepSeek')
}
const limit = 36
const queue = []
function paint(at, reason, manual = null, legacy = false) {
  const stage = stageView(live)
  const next = projectStage(stage, journal, { hidden: true, proposals }, previous)
  const cold = projectStage(stage, journal, { hidden: true, proposals })
  const compare = ({ changed, ...rest }) => rest
  if (!isDeepStrictEqual(compare(next.knowledge), compare(cold.knowledge))) {
    mismatch++
    console.warn(
      'diff',
      at,
      Object.keys(compare(next.knowledge)).filter(
        (k) => !isDeepStrictEqual(next.knowledge[k], cold.knowledge[k]),
      ),
      next.knowledge.activeId,
      cold.knowledge.activeId,
    )
  }
  const graph = legacy ? publicStageGraph(next.fallback, true, null, 'ink') : next.graph
  previous = next
  const stamp = Math.max(lastAt, Math.round(at) / 1000)
  lastAt = stamp
  frames.push({ at: stamp, graph, view: manual, reason })
  entries.push({
    at: stamp,
    reason,
    revision: graph.revision,
    legacy,
    rows: live.records.length,
    branches: graph.branches.length,
    edges: next.knowledge.edges.length,
    references: next.references.length,
    changes: next.knowledge.changed.length,
    ...knowledgeStats(next.knowledge),
    rejected: next.knowledge.rejected.length,
    waiting: next.knowledge.pending.length,
  })
}
async function processBatch(indices, at) {
  const context = analysisInput(live, indices)
  const text = context.turns.map((t) => t.text).join('\n')
  const previous = writerContext(live.outline, text)
  const offline = at >= 420 && at < 493
  if (offline || attempts >= limit || context.turns.length !== indices.length) {
    for (const i of indices) {
      const result = appendExcerpt(live.outline, live.sources, live.records[i], i)
      live.outline = identifyTopics(result.outline, live.outline)
      live.sources = result.sources
    }
    local += indices.length
    paint(at * 1000, offline ? '模拟断网 · 本地摘录继续' : '本地摘录')
    return
  }
  const ticket = journal.batch(indices)
  const input = { ...context, engineVersion: 2, title: live.title, previous, text }
  const digest = sha(JSON.stringify(input))
  let record
  if (values.perform) {
    const start = performance.now()
    const calls = []
    try {
      const result = await liveDeepOutline(
        {
          ...store.env,
          meter: {
            add(entry) {
              meter.add(entry)
              used.add(entry)
              calls.push({ model: entry.model, tokens: entry.usage?.total_tokens, failed: !!entry.failed })
            },
          },
        },
        input,
      )
      record = { digest, result }
    } catch (error) {
      record = { digest, error: error.name }
    }
    record.ms = Math.round(performance.now() - start)
    record.usage = calls
    record.cost = used.report().providers.deepseek
    log('responses.ndjson', record)
  } else {
    record = cached[attempts]
    if (record?.digest !== digest) throw Error('本地归档与请求不一致，已停止')
  }
  attempts++
  const { result, ms } = record
  if (!result || !journal.valid(ticket)) {
    failures++
    paint(at * 1000 + ms, '上游失败 · 保持上一帧')
    return
  }
  completed++
  const accepted = bindProposals(result.proposals, context, journal, ticket)
  proposals.push(...accepted)
  if (result.events?.length)
    live.semanticEvents = attachEvents(live, result.events, indices, 'deepseek-flash')
  const patch = mergeTopics(live, result.outline, indices, previous)
  live.outline = patch.outline
  live.sources = patch.sources
  const when = at * 1000 + ms
  paint(when, result.warning ? '保留本地摘录' : '确认新内容')
  Object.assign(entries.at(-1), {
    ms,
    attempts,
    usage: record.usage,
    cost: record.cost,
    accepted: accepted.length,
  })
  if (attempts % 5 === 0) console.log('b2', attempts, 'batches', at, 's')
}
paint(0, '等待发言')
for (const [i, r] of rows.entries()) {
  const at = r.end
  const entry = { ...r, begin: r.start, recorded: true }
  live.records.push(entry)
  journal.sync(
    live.records,
    live.outline.map((b) => ({ id: b.topicId, label: b.label })),
  )
  if (r.speakerReview || isPrivate(r.text) || privateTurn(r.text) || !r.text.trim()) {
    skipped++
    continue
  }
  queue.push(i)
  if (queue.length < 3 && i < rows.length - 1 && rows[i + 1].end - rows[queue[0]].end < 35) continue
  await processBatch(queue.splice(0), at)
}
if (queue.length) await processBatch(queue.splice(0), rows.at(-1).end)
paint(lastAt * 1000 + 2000, '手动回退到原版', { fit: true }, true)
paint(lastAt * 1000 + 4500, '重新启用新版 · 恢复全图', { fit: true })
const info = {
  source: 'b2',
  hash: sha(content),
  rows: rows.length,
  skipped,
  batches: attempts,
  completed,
  failures,
  local,
  limit,
  mismatch,
  proposals: proposals.length,
  entries,
}
writeFileSync(join(dir, 'meeting.json'), JSON.stringify({ frames, info }))
console.log(JSON.stringify({ ...info, entries: entries.length }))
if (mismatch) process.exitCode = 1
