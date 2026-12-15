// Offline reconstruction. No provider imports. Future records are inaccessible
// when the public graph, short focus and evidence attachments are computed.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { toTimeline } from './events.mjs'
import { analysisInput, attachEvents } from '../../src/meetingGraph.js'
import { writerContext, mergeTopics, withholdRecordedOutline, literalTurn } from '../../src/topicFlow.js'
import { dictatedDelta } from '../../src/engine/dictated.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage, bindProposals } from '../../src/engine/project.js'
import { prepareFocus, focusForScreen } from '../../src/engine/shortFocus.js'
import { enrichGraph } from '../../src/engine/enrichment.js'
import { audienceMap } from '../../src/engine/audienceMap.js'
import { planField } from '../../src/engine/plan.js'
import { stabilizeField } from '../../src/fieldLayout.js'
const [, , dir, photoFile, writerMode] = process.argv
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const input = json(join(dir, 'input.json'))
if ((!input.finished && process.env.PARTIAL_REPLAY !== '1') || input.attempts.length !== 1)
  throw Error('这份复盘仅用于完整单次连续播放')
const lines = (base) =>
  readFileSync(join(dir, base + '.ndjson'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
const stream = toTimeline(lines('events'))
const received = stream.filter((r) => r.kind === 'final')
const decisions = lines('decisions')
const images = {}
if (photoFile) {
  const image = json(photoFile)
  if (image.status !== 'ok' || image.mode !== 'image' || !image.id || !image.image?.src)
    throw Error('需要已核验的图片结果')
  images[image.id] = image.image
}
const live = {
  id: 'replay',
  title: decisions[0].title,
  theme: 'ink',
  writer: 'deepseek',
  autoArt: false,
  records: [],
  outline: [],
  sources: {},
}
const shadow = createShadow(live.id),
  proposals = [],
  frames = [],
  summary = [],
  fast = [],
  agreements = []
frames.push({
  at: 0,
  graph: projectStage(stageView(live), shadow).graph,
  info: {
    replay: true,
    locator: true,
    text: live.title,
    status: '原声开始',
    action: '等待第一段定稿，临时听写不进入公开画布',
  },
})
const normalize = (s) => s.replace(/[，。！？；、,!?;\s]/gu, '')
let earlier,
  prepared,
  graph,
  quick,
  position,
  graphKey,
  recording,
  attempts = 0
let action = '等待首段定稿，临时听写仅供对照',
  status = '接收原声',
  text = live.title
// Use the measured service time and the 500 ms live coalescing interval.
let ready = 0
// Reconstruct the request context of old captures separately. The updated
// publication check must not treat an old point as a new contribution.
const requestState = { outline: [], sources: {} }
const answers = decisions.map((d) => {
  const trigger = received[d.ref]
  if (!trigger) throw Error('缺少定稿')
  ready = Math.max(ready, trigger.at + 500) + d.ms
  const previous = d.previous || writerContext(requestState.outline, trigger.text)
  if (
    d.result &&
    (writerMode !== 'filtered' || !withholdRecordedOutline(d.result.outline, previous, [{ recorded: true }]))
  )
    Object.assign(requestState, mergeTopics(requestState, d.result.outline, [d.ref], previous))
  return { ...d, previous, at: ready, kind: 'answer', id: trigger.id }
})
const held = [],
  trimmed = []
const requested = new Set(decisions.map((d) => d.ref))
for (const [ref, f] of received.entries())
  if (!requested.has(ref)) {
    answers.push({ at: f.at + 500, id: f.id, kind: 'answer', ref, local: true })
  }
const flow = [...stream, ...answers].sort((a, b) => a.at - b.at)
for (const item of flow) {
  const { at, kind, ref, result, id, phrase } = item
  let changed = false
  if (kind === 'other' || kind === 'done') continue
  if (kind === 'start') {
    recording = at
    continue
  }
  if (quick && at >= quick.until) {
    action = '已结束短句提示，等待新的定稿'
    frames.push({
      at: quick.until - recording,
      info: { replay: true, locator: true, text, status, action },
      graph,
    })
    quick = null
  }
  if (kind === 'partial') {
    text = item.text
    status = '临时听写'
  } else if (kind === 'phrase') {
    const before = quick
    if (phrase.action === 'prepare') {
      attempts++
      prepared = prepareFocus(earlier?.graph, live, phrase)
      quick = null
    } else if (phrase.action === 'verified') {
      agreements.push({ at, id, phrase: phrase.text, ms: phrase.ms })
      const node = focusForScreen(prepared, phrase, earlier?.graph)
      if (node) {
        quick = { id, node, term: prepared.term, until: at + 4200 }
        fast.push({ id, node, at, phrase: phrase.text, term: prepared.term })
        action = '两路听写相符，提示画布上的已有概念'
      }
    } else if (phrase.action === 'cancel') {
      if (prepared?.key === phrase.key) prepared = quick = null
    }
    if (!before && !quick) continue
    changed = !!graph
    if (before && !quick) action = '已结束短句提示，等待新的定稿'
  } else if (kind === 'final' || kind === 'answer') {
    if (kind === 'final') {
      quick = prepared = null
      text = item.text
      status = '百炼定稿'
      live.records.push({ text, begin: item.begin / 1000, end: item.end / 1000, recorded: true })
      shadow.sync(
        live.records,
        live.outline.map((b) => ({ id: b.topicId, label: b.label })),
      )
      action = '第 ' + live.records.length + ' 段定稿，等待整理'
    } else {
      const source = live.records[ref]
      if (!source || (!item.local && createHash('sha256').update(source.text).digest('hex') !== item.sha256))
        throw Error('定稿与整理记录不匹配')
      const direct = literalTurn(live, source, ref)
      if (direct) Object.assign(live, direct)
      else {
        const fallback = result && withholdRecordedOutline(result.outline, item.previous, [source])
        const outline = result && !fallback && dictatedDelta(result.outline, item.previous, source.text, result.audit, live.outline)
        if (!outline?.length) {
          held.push({
            ref,
            at: at - recording,
            reason: !result ? '未返回' : fallback ? result.audit?.rejected.join('、') || '原文摘录' : '没有可核对的新要点',
          })
          action = graph?.branches?.some((b) => (b.collection || b.revisit) && b.id === graph.activeId)
            ? '回看已有讨论 · 未添加新观点'
            : '已保留原文，等待有依据的要点'
          frames.push({ at: at - recording, info: { replay: true, locator: true, text, status, action } })
          continue
        }
        const before = result.outline.flatMap((b) =>
          b.points.filter((p) => !item.previous.find((x) => x.label === b.label)?.points.includes(p)),
        )
        if (before.length > outline.flatMap((b) => b.points).length) trimmed.push(ref)
        const context = analysisInput(live, [ref])
        proposals.push(...bindProposals(result.proposals, context, shadow, shadow.batch([ref])))
        if (result.events?.length)
          live.semanticEvents = attachEvents(live, result.events, [ref], 'deepseek-flash')
        Object.assign(live, mergeTopics(live, outline, [ref], writerContext(live.outline, source.text)))
      }
    }
    earlier = projectStage(stageView(live), shadow, { proposals }, earlier)
    const local = enrichGraph(earlier.graph, earlier, shadow.rows, {
      sessionId: live.id,
      role: 'presenter',
      images,
    })
    const candidates = enrichGraph(earlier.graph, earlier, shadow.rows, {
      sessionId: live.id,
      role: 'presenter',
      allowNetwork: true,
      publicEvent: true,
      allowImages: true,
    })
    graph = local.graph
    const key = JSON.stringify(graph)
    changed = key !== graphKey || frames.at(-1)?.graph?.shortFocus
    graphKey = key
    const cards = Object.entries(graph.resources || {}).flatMap(([node, list]) =>
      list.map((c) => ({ node, term: c.name, source: c.source?.url, photo: !!c.image })),
    )
    if (graph.branches.length && changed) {
      position = stabilizeField(planField(graph).graph, position)
      const audience = audienceMap({ infinite: { graph: position } })
      for (const c of cards) {
        const publicNode = audience?.nodes.find((n) => n.id === c.node)
        c.label = publicNode?.label
        c.mobile = !!publicNode?.resources?.some(
          (r) => r.name === c.term && r.href === c.source && (!c.photo || r.image),
        )
      }
    }
    const active = earlier.knowledge.nodes.find((n) => n.id === earlier.knowledge.activeId)
    const revisit = graph.branches.find((b) => (b.collection || b.revisit) && graph.activeId === b.id)
    if (revisit) action = '回到「' + revisit.label + '」 · ' + (revisit.collection ? '同一画布的 ' + revisit.groups.length + ' 组讨论' : '同一话题的已有要点')
    const prior = summary.at(-1)?.cards || []
    const added = cards.find((c) => !prior.some((p) => p.term === c.term))
    if (kind === 'answer' && !revisit)
      action = added
        ? '原话与节点匹配，补充' + added.term + '资料' + (added.photo ? '和授权照片' : '')
        : 'DeepSeek 整理 · ' + (active?.label || '保留当前画面')
    summary.push({
      at,
      audioMs: at - recording,
      kind,
      id,
      ref,
      ms: item.ms,
      active: revisit?.label || active?.label,
      revisit: revisit?.id,
      revision: graph.revision,
      branches: graph.branches.length,
      collections: graph.branches
        .filter((b) => b.collection)
        .map((b) => ({ id: b.id, name: b.label, titles: b.groups.map((g) => g.label) })),
      links: graph.links.length,
      cards,
      onlinePlan: candidates.requests.map((q) => q.body.id),
      changed: !!changed,
    })
  }
  const frame = { at: 0, info: { replay: true, locator: true, text, status, action } }
  frame.at = Math.max(0, at - recording)
  if (changed && graph?.branches?.length)
    frame.graph = quick ? { ...graph, shortFocus: quick.node, shortLabel: quick.term } : graph
  frames.push(frame)
}
// Only the post-run audit has access to the eventual finals.
function audit(sample) {
  const final = received.find((r) => r.id === sample.id)
  return {
    id: sample.id,
    at: sample.at,
    node: sample.node,
    term: sample.term,
    lead: final ? final.at - sample.at : null,
    agrees: !!final && normalize(final.text).includes(normalize(sample.phrase)),
  }
}
function quantile(values, q) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  return sorted[Math.ceil(q * sorted.length) - 1] ?? null
}
const report = {
  complete: !!input.finished,
  held,
  trimmed,
  firstPublicMs: summary.find((e) => e.branches)?.audioMs,
  duration: input.duration,
  finals: received.length,
  decisions: decisions.length,
  answers: answers.filter((a) => a.result).length,
  attempts,
  verified: agreements.length,
  confirmedAfterFinal: agreements.map(audit).filter((a) => a.agrees).length,
  leadMedian: quantile(
    agreements
      .map(audit)
      .filter((a) => a.agrees)
      .map((a) => a.lead),
    0.5,
  ),
  localMedian: quantile(
    agreements.map((a) => a.ms),
    0.5,
  ),
  localP95: quantile(
    agreements.map((a) => a.ms),
    0.95,
  ),
  finalDelayMedian: quantile(
    received.map((e) => e.sourceClock - e.end),
    0.5,
  ),
  finalDelayP95: quantile(
    received.map((e) => e.sourceClock - e.end),
    0.95,
  ),
  writerMedian: quantile(
    decisions.map((d) => d.ms),
    0.5,
  ),
  writerP95: quantile(
    decisions.map((d) => d.ms),
    0.95,
  ),
  early: fast.map(audit),
  firstResource: summary.find((e) => e.cards.length),
  updates: frames.filter((f) => f.graph).length,
  finalGraph: {
    branches: graph.branches.length,
    links: graph.links.length,
    originals: graph.branches.reduce((sum, b) => sum + (b.collection ? b.groups.length : 1), 0),
    collections: summary.at(-1)?.collections,
  },
}
for (const [name, data] of Object.entries({ timeline: frames, projection: summary, report }))
  writeFileSync(join(dir, name + '.json'), JSON.stringify(data, null, name === 'timeline' ? 0 : 2))
console.log(JSON.stringify(report, null, 2))
