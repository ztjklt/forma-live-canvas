// Rebuild the presenter's field in actual event order, without importing any
// provider. A model response is bound to the specific final that triggered it.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { analysisInput, attachEvents } from '../../src/meetingGraph.js'
import { writerContext, mergeTopics } from '../../src/topicFlow.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage, bindProposals } from '../../src/engine/project.js'
const dir = process.argv[2]
const lines = (name) =>
  readFileSync(join(dir, name + '.ndjson'), 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(JSON.parse)
const asr = lines('asr'),
  answers = lines('decisions')
const live = {
  id: 'formula-test',
  title: answers[0].title,
  writer: 'deepseek',
  theme: 'ink',
  records: [],
  outline: [],
  sources: {},
  autoArt: false,
}
const journal = createShadow(live.id)
const proposals = [],
  frames = [],
  check = []
let previous = null,
  action = '等待第一段定稿，临时听写不上屏',
  status = '开始接收',
  text = live.title
const series = [...asr, ...answers.map((a) => ({ ...a, kind: 'answer' }))].sort((a, b) => a.at - b.at)
for (const event of series) {
  const { at, kind, ref, result } = event
  let graph
  if (kind === 'partial') {
    status = '百炼听写中'
    text = event.text
  } else if (kind === 'final' || kind === 'answer' || kind === 'start') {
    if (kind === 'final') {
      status = '百炼定稿'
      text = event.text
      live.records.push({ text, begin: event.begin / 1000, end: event.end / 1000, recorded: true })
      journal.sync(
        live.records,
        live.outline.map((b) => ({ id: b.topicId, label: b.label })),
      )
    } else if (kind === 'answer') {
      const original = live.records[ref]
      if (!original || createHash('sha256').update(original.text).digest('hex') !== event.sha256)
        throw Error('模型回复找不到对应定稿')
      if (!result) continue
      const context = analysisInput(live, [ref])
      proposals.push(...bindProposals(result.proposals, context, journal, journal.batch([ref])))
      if (result.events?.length)
        live.semanticEvents = attachEvents(live, result.events, [ref], 'deepseek-flash')
      Object.assign(
        live,
        mergeTopics(live, result.outline, [ref], writerContext(live.outline, original.text)),
      )
    }
    const next = projectStage(stageView(live), journal, { hidden: true, proposals }, previous)
    const { knowledge: k } = next
    const formulas = k.nodes.filter((n) => n.formula),
      latest = formulas.find((n) => n.id === k.activeId)
    const changes = formulas.filter(
      (n) =>
        !previous?.knowledge.nodes.some(
          (old) => old.id === n.id && old.formula?.central === n.formula.central && old.label === n.label,
        ),
    )
    const added = k.pendingFormulas?.filter((p) =>
      p.refs.some((r) => r.sourceId === journal.rows.at(-1)?.sourceId),
    )
    if (kind !== 'start') {
      const n = k.nodes.find((n) => n.id === k.activeId)
      const explanation = k.formulas?.find((f) => f.id === n?.id)
      if (latest)
        action =
          (latest.formula.central ? '核心公式' : '随文公式') +
          '　' +
          latest.label +
          '　·　' +
          explanation.reason
      else if (added?.length) action = '暂不展示算式　·　' + added[0].reason
      else if (kind === 'answer')
        action =
          'DeepSeek 整理　·　' +
          (live.outline[live.active]?.label || live.outline.at(-1)?.label || '沿用当前画面')
      else action = '收到第 ' + live.records.length + ' 段定稿　·　正在整理'
    }
    if (k.formulas?.some((f) => f.confirmedByWriter && f.id === latest?.id)) action += '　·　原句已匹配'
    if (next.graph !== previous?.graph) graph = next.graph
    const entry = {
      at,
      kind,
      ref,
      id: next.graph.activeId,
      revision: next.graph.revision,
      topics: next.graph.branches.length,
      links: next.graph.links.length,
      action,
      changes: changes.map((n) => n.label),
      formulas: formulas.map((n) => ({
        id: next.publicIds.get(n.id),
        text: n.label,
        central: n.formula.central,
        active: n.formula.active,
      })),
      pending: k.pendingFormulas?.length || 0,
    }
    check.push(entry)
    if (changes.length || latest || added?.length)
      console.log(at / 1000, kind, entry.id, entry.topics, entry.links, action, entry.changes.join('；'))
    previous = next
  } else if (kind === 'reconnect') {
    action = '音频从上一个定稿边界重连，丢弃未定稿片段'
  } else if (kind === 'done') continue
  frames.push({
    at,
    info: {
      text: text.length > 36 ? '…' + text.slice(-35) : text,
      status,
      action,
      replay: true,
      locator: true,
    },
    ...(graph ? { graph } : {}),
  })
}
writeFileSync(join(dir, 'timeline.json'), JSON.stringify(frames))
writeFileSync(join(dir, 'projection.json'), JSON.stringify(check, null, 2))
