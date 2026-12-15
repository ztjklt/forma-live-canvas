// Independent component check. The ASR lines are passed through unchanged.
// Local files are never included in the participant bundle or the report.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
import { stageView } from '../../src/editorial.js'
import { enrichGraph } from '../../src/engine/enrichment.js'
import { audienceMap } from '../../src/engine/audienceMap.js'
import { isPublicMap } from '../../server/mapRoom.js'
import assert from 'node:assert/strict'
const [audio, transcript, destination] = process.argv.slice(2)
if (!destination) throw Error('请指定原始 MP3、未改写的 JSONL 转写和本地报告路径')
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const audioHash = hash(audio)
assert.equal(audioHash, '3d1a3f5384243fc527277e1f94acea0f0ffab0340c2f8b7408345ae09c543df3')
const rows = readFileSync(transcript, 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const windows = []
let active,
  frames = 0,
  invalid = 0,
  requests = 0,
  withheld = 0
function evaluate(segment, hidden) {
  const sessionId = 'public-sample'
  const journal = createShadow(sessionId)
  const records = segment.map(({ start, end, text }) => ({
    text,
    beginMs: Math.round(start * 1000),
    endMs: Math.round(end * 1000),
    private: hidden,
  }))
  const live = {
    id: sessionId,
    title: '公开样例',
    writer: 'local',
    records,
    outline: records.map((row, i) => ({ topicId: 't' + i, label: row.text, points: [] })),
    sources: Object.fromEntries(records.map((r, i) => [r.text, [i]])),
  }
  journal.sync(records)
  const projection = projectStage(stageView(live), journal)
  const enriched = enrichGraph(projection.graph, projection, journal.rows, { sessionId })
  requests += enriched.requests.length
  const map = audienceMap({ infinite: { graph: enriched.graph } })
  if (!map) return []
  frames++
  if (!isPublicMap(map)) invalid++
  return map.nodes.flatMap((n) => (n.resources || []).map((r) => r.name))
}
for (let i = 0; i < rows.length; i++) {
  const segment = rows.slice(Math.max(0, i - 7), i + 1)
  const names = evaluate(segment, false)
  if (!names.length) {
    active = null
    continue
  }
  if (!active || JSON.stringify(active.names) !== JSON.stringify(names)) {
    active = { at: rows[i].end, names, count: 0 }
    windows.push(active)
  }
  active.count++
  assert.deepEqual(evaluate(segment, true), [])
  withheld++
}
const report = {
  sample: '李文洁 · 一座城市的发展方向，谁说了算？',
  page: 'https://www.ted.com/podcasts/tedinchinese-transcripts-liwenjie2020',
  durationSeconds: 919.823625,
  recordedHash: audioHash,
  transcriptHash: hash(transcript),
  lines: rows.length,
  method:
    '整段使用本地 faster-whisper-large-v3-turbo，无词表，无初始提示。每次取最近八条原始分段，逐条用原文作标题，未调用摘要模型。仅检验公开控制、资料卡和观众载荷。',
  nonemptyFrames: frames,
  invalidPublicFrames: invalid,
  windows,
  withheldChecks: withheld,
  networkRequests: requests,
  humanStudy: false,
  caveat:
    '以主题命中选择了这条素材。项目内未见先前使用记录，无法独立证明调参历史。未计入正式盲测。识别将中轴线误为宗族县，机构命中不代表原话正确。',
}
writeFileSync(destination, JSON.stringify(report, null, 2) + '\n')
console.log(report)
