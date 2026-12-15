// One ordered writer queue, explicitly opt-in. No prefetch of the next final.
// Save only model results and observed latencies, so the same stream can be
// checked with different projection builds without querying a second time.
import { join } from 'node:path'
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { makeMeter } from '../../server/usage.js'
import { liveDeepOutline } from '../../server/providers.js'
import { privateTurn } from '../../server/topicEvents.js'
import { analysisInput, isPrivate } from '../../src/meetingGraph.js'
import { writerContext, mergeTopics, literalTurn, withholdRecordedOutline } from '../../src/topicFlow.js'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { toTimeline } from '../audience-field/events.mjs'
import { dictatedDelta } from '../../src/engine/dictated.js'
const {
  values: { dir, title, perform, resume, events },
} = parseArgs({
  options: {
    dir: { type: 'string' },
    title: { type: 'string' },
    perform: { type: 'boolean' },
    resume: { type: 'boolean' },
    events: { type: 'boolean' },
  },
})
if (!perform || !dir || !title) throw Error('需要 --dir 工作目录 --title 演讲名 --perform')
process.umask(0o077)
const path = join(dir, 'decisions.ndjson')
const store = keyStore({}, await macEntries())
await store.load(savedProviders())
await store.unlock('deepseek')
if (!store.status().deepseek.enabled) throw Error('请配置 DeepSeek')
const meter = makeMeter(),
  used = makeMeter(null)
const env = {
  ...store.env,
  meter: {
    add(e) {
      meter.add(e)
      used.add(e)
    },
  },
}
const live = { title, writer: 'deepseek', outline: [], sources: {}, records: [] }
const prior = resume ? readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []
if (!resume) writeFileSync(path, '', { flag: 'wx' })
const until = Date.now() + 1850000
let drained = false,
  ready = 0
while (!drained && Date.now() < until) {
  const buffer = readFileSync(join(dir, events ? 'events.ndjson' : 'asr.ndjson'), 'utf8')
  const lines = buffer.slice(0, buffer.lastIndexOf('\n')).split('\n').filter(Boolean).map(JSON.parse)
  const stream = events ? toTimeline(lines).filter((r) => r.kind !== 'other') : lines
  for (const row of stream.filter((e) => e.kind === 'final').slice(live.records.length)) {
    const ref = live.records.length
    live.records.push({ text: row.text, recorded: true, begin: row.begin / 1000, end: row.end / 1000 })
    const refs = [ref],
      context = analysisInput(live, refs)
    if (!context.turns.length || privateTurn(row.text) || isPrivate(row.text)) continue
    const previous = writerContext(live.outline, row.text)
    const local = events && literalTurn(live, live.records[ref], ref)
    if (local) {
      Object.assign(live, local)
      continue
    }
    const apply = (answer) => {
      if (!answer || (events && withholdRecordedOutline(answer.outline, previous, [live.records[ref]])))
        return
      const outline = events ? dictatedDelta(answer.outline, previous, row.text, answer.audit, live.outline) : answer.outline
      if (outline.length) Object.assign(live, mergeTopics(live, outline, refs, previous))
    }
    const input = { ...context, engineVersion: 2, previous, title, text: row.text }
    const sha256 = createHash('sha256').update(row.text).digest('hex')
    const cached = prior.find((d) => d.ref === ref)
    if (cached) {
      if (cached.sha256 !== sha256 || cached.title !== title) throw Error('已有记录与音频不符，停止续跑')
      apply(cached.result)
      ready = cached.at
      continue
    }
    if (ref >= (events ? 140 : 100)) throw Error('超出本次试验的请求预算')
    const start = performance.now()
    let result
    try {
      result = await liveDeepOutline(env, input)
    } catch (e) {
      console.warn(ref, e.name)
    }
    const ms = Math.ceil(performance.now() - start)
    ready = Math.max(row.at, ready) + ms
    const record = {
      ref,
      sha256,
      title,
      ...(events ? { previous } : {}),
      at: ready,
      ms,
      result,
      usage: used.report().providers.deepseek,
    }
    appendFileSync(path, JSON.stringify(record) + '\n')
    apply(result)
    console.log(ref, ms, live.outline.at(-1)?.label, result?.proposals?.length, record.usage.tokens)
  }
  drained = stream.at(-1)?.kind === 'done'
  if (!drained) await wait(200)
}
