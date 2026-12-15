// Build an offline projector with only public scene snapshots, aggregate
// receipts and the authored commentary. Do not bundle raw turns or prompts.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { makeMap } from './map.mjs'
import { chapters, modules } from './content.mjs'
import { stabilizeField } from '../../src/fieldLayout.js'
import { planField } from '../../src/engine/plan.js'
import { reviewPanel } from '../audience-field/review-panel.mjs'
const dir = path.dirname(fileURLToPath(import.meta.url))
const data = path.resolve(dir, '../../output/观众探索验证/证据与多核心原声')
const scratch = path.resolve(data, '../视觉引擎导览')
const root = path.resolve(dir, '../../previews/视觉引擎导览')
const read = (folder, p) => JSON.parse(fs.readFileSync(path.resolve(folder, p + '.json'), 'utf8'))
const input = read(data, '原声/input')
const summary = read(data, '三轮交叉核对')
assert(input.finished && !input.offline && summary.baseline.audio === input.hash)
for (const m of modules)
  for (const file of m.files) assert(fs.existsSync(path.resolve(dir, '../../', file)), file)
const voice = read(scratch, 'voice/voice').map(({ file, ...t }) => ({
  ...t,
  src: 'data:audio/mp4;base64,' + fs.readFileSync(file).toString('base64'),
}))
const rows = reviewPanel(
  path.join(data, '原声'),
  ...['现场关系', '逐条批注', '复核修订54'].map((f) => path.join(data, f + '.json')),
)
const report = [summary.baseline, ...summary.runs.map((r) => r.summary)].map((s, i) => ({
  first: s.firstTwo.at / 1000,
  areas: s.final.n,
  cores: s.final.core,
  points: s.final.points,
  shifts: s.locationsChanged,
  cross: s.final.cross,
  count: i ? summary.runs[i - 1].digest.reviewed.n : 17,
  added: i ? summary.runs[i - 1].digest.reviewed.accepted.length : 0,
  valid: i ? summary.runs[i - 1].digest.reviewed.valid.length : null,
}))
const photos = {}
function recording(folder) {
  const status = read(data, folder + '/input')
  assert.equal(status.hash, input.hash)
  const frames = read(data, folder + '/timeline').filter((e) => e.graph && e.at <= input.duration * 1000)
  let prior
  for (const x of frames) {
    const g = x.graph
    if (g.resources)
      for (const list of Object.values(g.resources))
        for (const c of list)
          if (c.image?.src) {
            const k = 'image' + c.id
            if (photos[k]) assert.equal(photos[k], c.image.src)
            else photos[k] = c.image.src
            c.image.src = k
          }
    prior = stabilizeField(planField(g).graph, prior)
    x.value = { at: x.at, graph: { ...g, slots: prior.slots, placements: prior.placements } }
  }
  return chapters.map((c) => {
    const frame = frames.findLast((f) => f.at <= c.time * 1000)
    assert(frame)
    return frame.value
  })
}
const doc = { ...makeMap(), voice, rows, report, photos, samples: [recording('原声'), recording('修订复算')] }
const json = JSON.stringify(doc).replaceAll('<', '\\u003c')
assert(
  !/sourceId|routeBook|relations\.ndjson|api[_-]?key|system_prompt|decisions\.ndjson|\/Users\/jitian/i.test(
    json.replace(/data:[\w/+.-]+;base64,[a-zA-Z0-9+/=]+/g, ''),
  ),
)
const result = await build({
  entryPoints: [path.join(dir, 'main.jsx')],
  bundle: true,
  write: false,
  minify: true,
  platform: 'browser',
  format: 'iife',
  outdir: 'out',
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
})
const take = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text
fs.mkdirSync(root, { recursive: true })
fs.writeFileSync(
  path.join(root, '织语视觉引擎.html'),
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>织语 · 视觉引擎是怎样工作的？</title><style>' +
    take('.css') +
    '</style><body><div id="root"></div><script id="record" type="application/json">' +
    json +
    '</script><script>' +
    take('.js').replaceAll('</script', '<\\/script') +
    '</script></body></html>',
)
console.log(
  '已创建织语导览',
  doc.graph.branches.length,
  '区，实测快照',
  doc.samples.flat().length,
  '张，录后复核',
  doc.rows.length,
  '条',
)
