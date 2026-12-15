// Rebuild the local review for the December 14 trial from the three private
// recording directories. Never embed model replies, complete turns or paths.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { confirmedBrief } from '../../src/engine/brief.js'
import { reassess } from './reassess.mjs'
const { values: v } = parseArgs({
  options: Object.fromEntries(['live', 'meeting', 'case', 'out'].map((k) => [k, { type: 'string' }])),
})
if (!v.live || !v.meeting || !v.case) throw Error('需要 --live 演讲目录 --meeting 圆桌目录 --case 案例目录')
const dst = resolve(v.out || 'previews/多核心试演')
mkdirSync(dst, { recursive: true })
const read = (dir, name) => readFileSync(join(dir, name), 'utf8').trim()
const events = read(v.live, 'records.ndjson').split('\n').map(JSON.parse)
const select = (type) => events.filter((e) => e.event === type)
const own = JSON.parse(read(v.live, 'own.json')).providers
const { info: m, frames: meetingFrames } = JSON.parse(read(v.meeting, 'meeting.json'))
const { report: stair, frames: caseFrames, photos } = JSON.parse(read(v.case, 'case.json'))
const frames = select('paint').filter((e) => e.graph)
const graph = frames.at(-1).graph
const finals = select('final')
const decisions = select('decision')
const changes = decisions.flatMap((e) =>
  e.changes.filter((c) => c.op === '重新归组').map((c) => ({ at: e.at, ...c })),
)
const art = select('generate').map((e) => {
  const end = select('stale-image').find((f) => f.point === e.point && f.at > e.at)
  assert.match(end.key, /^[a-f0-9]{15}$/)
  const url = read(join(v.live, 'photos'), end.key + '.txt')
  assert.match(url, /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/)
  const brief = confirmedBrief(
    e.word,
    e.subject,
    finals.find((r) => r.id === e.row),
    finals.filter((r) => r.id < e.row),
  )
  return { at: e.at, word: e.word, point: e.point, returned: end.at, brief, url }
})
assert.deepEqual(
  art.map((p) => p.brief),
  [null, '盲盒'],
)
assert.equal(changes.length, 3)
assert.equal(events.at(-1).event, 'complete')
assert.equal(m.source, 'b2')
assert.equal(stair.wrong, 0)
const quote = (c) =>
  c.op === '重新归组'
    ? c.op + ' · ' + c.item + ' 从「' + c.from + '」移到「' + c.to + '」'
    : c.op + (c.to ? ' · ' + c.to : '')
const decisionsLog = decisions.map((e) => ({
  at: e.at,
  row: e.id,
  ms: e.ms,
  reason: e.reason || e.changes.map(quote).join('  /  '),
}))
const plans = []
for (const e of select('paint')) {
  const plan = e.screenState?.latestPlan
  if (!plan || !plan.reason || plans.at(-1)?.reason === plan.reason) continue
  plans.push({ at: e.at, reason: plan.reason })
}
const usage = select('usage').map(({ at, model, tokens, images, failed }) => ({
  at,
  model,
  tokens,
  images,
  failed,
}))
const meetingLog = m.entries.map(({ at, reason, branches, rows, rejected, references, ms, cost }) => ({
  at,
  reason,
  branches,
  rows,
  rejected,
  references,
  ms,
  cost,
}))
const meetingUsage = m.entries.flatMap((e) => (e.usage || []).map((x) => ({ at: e.at, ...x })))
const overlays = JSON.parse(read(v.meeting, 'samples.json'))
  .filter((e) => e.reason?.includes('讲者'))
  .map((e) => ({ at: e.ms / 1000, reason: e.reason }))
const moments = stair.steps.map(({ at, owner, point, links }) => ({
  at: +(at - 603).toFixed(3),
  point,
  links,
  reason: owner ? '楼梯故事 · ' + owner : '先保留已有主题',
}))
const zero = { calls: 0, tokens: 0, cost: 0, images: 0, failed: 0 }
const totals = [
  own,
  { deepseek: m.entries.findLast((e) => e.cost).cost, openai: zero, gemini: zero },
  { deepseek: zero, openai: zero, gemini: zero },
]
for (const [i, series] of [usage, meetingUsage].entries()) {
  for (const [provider, sum] of Object.entries(totals[i])) {
    const rows = series.filter(
      (r) =>
        (r.model.startsWith('deepseek') ? 'deepseek' : r.model.startsWith('gpt-') ? 'openai' : 'gemini') ===
        provider,
    )
    assert.equal(rows.length, sum.calls)
    assert.equal(
      rows.reduce((n, r) => n + r.tokens, 0),
      sum.tokens,
    )
  }
}
const quantiles = (nums) => {
  const a = nums.slice().sort((a, b) => a - b)
  const q = (v) => a[Math.ceil(a.length * v) - 1]
  return { n: a.length, p50: q(0.5), p95: q(0.95), max: q(1) }
}
const timing = {
  finalAfterSpeechMs: quantiles(finals.map((e) => Math.round((e.at - e.end) * 1000))),
  decisionLatencyMs: quantiles(decisions.map((e) => e.ms)),
  afterSpeechToDecisionMs: quantiles(
    decisions.flatMap((e) => {
      const row = finals.find((r) => r.id === e.id)
      return row ? [Math.round((e.at - row.end) * 1000)] : []
    }),
  ),
}
const { updates, highlights } = reassess(events)
const info = {
  scope: '本机试演，费用为项目估算。演讲按回复计数，圆桌按批次回放时刻计数。决策时间不代表画面已稳定。',
  live: {
    emphasis: {
      recorded: frames.filter((f) => f.graph.branches.some((b) => b.core)).length,
      replay: updates.filter((u) => u.ids.length).length,
      total: frames.length,
      highlights,
    },
    source: 's1',
    hash: createHash('sha256').update(read(v.live, 'records.ndjson')).digest('hex'),
    finals: finals.length,
    timing,
    topics: graph.branches.map((b) => ({
      name: b.label,
      points: b.groups.reduce((n, g) => n + g.items.length, 0),
    })),
    changes,
    decisions: decisionsLog,
    plans,
    usage,
    totals: totals[0],
    art: art.map(({ url, ...p }) => ({ ...p, status: '过期未上屏', brief: p.brief || '等待另一条定稿' })),
    assets: select('library').map(({ at, word, match, considered }) => ({ at, word, match, considered })),
  },
  meeting: {
    source: m.source,
    hash: m.hash,
    rows: m.rows,
    held: m.skipped,
    offline: m.local,
    replayMismatch: m.mismatch,
    entries: meetingLog,
    overlays,
    usage: meetingUsage,
    totals: totals[1],
  },
  stairs: {
    source: stair.source,
    hash: stair.hash,
    offset: 603,
    wrong: stair.wrong,
    steps: moments,
    totals: totals[2],
  },
}
const files = [
  ['剩余食物·观众大屏.mp4', '剩余食物·讲者核对.mp4'],
  ['科学传播圆桌·原速回放.mp4', '科学传播圆桌·讲者核对.mp4'],
  ['楼梯案例·观众屏.mp4', '楼梯案例·79秒.mp4'],
]
for (const [i, dir] of [v.live, v.meeting, v.case].entries())
  for (const [k, file] of files[i].entries())
    copyFileSync(
      join(dir, (i === 0 ? ['纯画布投影.mp4', '实时整理实录.mp4'] : ['audience.mp4', 'review.mp4'])[k]),
      join(dst, file),
    )
execFileSync('ffmpeg', [
  '-y',
  '-v',
  'error',
  '-ss',
  '903',
  '-i',
  join(dst, files[0][0]),
  '-frames:v',
  '1',
  '-vf',
  'scale=1400:-2',
  '-q:v',
  '2',
  join(dst, '反食物浪费·回看封面.jpg'),
])
writeFileSync(join(dst, '试演记录.json'), JSON.stringify(info, null, 2) + '\n')
const page = readFileSync(new URL('trial.html', import.meta.url), 'utf8')
// Only the public graph passed to the audience window may enter this local replay.
// The two discarded illustrations are separately shown for the reviewer.
const timelines = [frames, meetingFrames, caseFrames].map((items, i) =>
  items.map(({ at, graph }, j) => {
    for (const b of graph.branches)
      for (const g of b.groups)
        for (const p of g.items) {
          if (p.image) {
            assert.equal(i, 2)
            assert.match(photos[p.image], /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/)
          }
          if (i === 2 && p.cue != null) {
            if (p.cue < 603) delete p.cue
            else p.cue -= 603
          }
        }
    return { at: i === 2 ? +(at - 603).toFixed(3) : at, graph, review: i === 0 ? updates[j] : undefined }
  }),
)
const shown = new Set(
  caseFrames.flatMap((f) =>
    f.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items.map((p) => p.image).filter(Boolean))),
  ),
)
const images = Object.fromEntries([...shown].map((key) => [key, photos[key]]))
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('trial-field.jsx', import.meta.url))],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  minify: true,
  outdir: 'packed',
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
})
const js = outputFiles.find((f) => f.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script')
const css = outputFiles.find((f) => f.path.endsWith('.css')).text
const data = JSON.stringify({ files, art, info, timelines, images }).replaceAll('<', '\\u003c')
writeFileSync(
  join(dst, '回看.html'),
  page
    .replace(/\/\*DATA\*\/\s*null/, () => data)
    .replace('/*BUNDLE*/', () => js)
    .replace('/*STYLE*/', () => css),
)
console.log(timing, info.live.art)
