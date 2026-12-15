import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { hash, source } from './fixtures.mjs'
import { planField } from '../../src/engine/plan.js'
import { stabilizeField } from '../../src/fieldLayout.js'
const dir = 'output/观众探索验证/混合模型试跑',
  out = 'previews/混合模型试跑'
const read = (root, f) => JSON.parse(readFileSync(join(root, f + '.json'), 'utf8'))
const meta = read(source, 'input')
const archive = readFileSync('previews/证据与多核心实录/可交互画布.html', 'utf8')
const audio = archive.match(/src="data:audio\/mpeg;base64,([a-zA-Z0-9+/=]+)"/)[1]
assert.equal(hash(Buffer.from(audio, 'base64')), meta.hash)
function track(id) {
  const folder = id === 'ds' ? source : join(dir, id)
  const input = read(folder, 'input')
  assert(input.finished && input.hash === meta.hash)
  let prev
  const frames = []
  for (const { at, graph } of read(folder, 'timeline')) {
    if (!graph?.branches?.length || prev?.revision === graph.revision) continue
    prev = stabilizeField(planField(graph).graph, prev)
    frames.push({ at, graph: { ...graph, slots: prev.slots, placements: prev.placements } })
  }
  assert(frames.length)
  return frames
}
const ids = process.argv[2] === '--baseline' ? ['ds'] : ['luna', 'sol', 'sol0', 'ds']
const tracks = Object.fromEntries(ids.map((id) => [id, track(id)]))
const data = JSON.stringify({ duration: meta.duration, tracks }).replaceAll('<', '\\u003c')
assert(
  !/api[_-]?key|system_prompt|\/Users\/jitian|routeBook|sourceId/iu.test(
    data.replaceAll(/data:[\w/+.-]+;base64,[\w/+=]+/g, ''),
  ),
)
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('./compare.jsx', import.meta.url))],
  bundle: true,
  minify: true,
  write: false,
  outdir: 'pkg',
  format: 'iife',
  platform: 'browser',
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
})
const take = (end) => bundle.outputFiles.find((f) => f.path.endsWith(end)).text
const html =
  '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>织语 · 同一场演讲的四张画布</title><style>' +
  take('.css') +
  '</style><body><div id="app"></div><audio preload="metadata" id="audio" src="data:audio/mpeg;base64,' +
  audio +
  '"></audio><script type="application/json" id="data">' +
  data +
  '</script><script>' +
  take('.js').replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
mkdirSync(out, { recursive: true })
writeFileSync(join(ids.length === 1 ? dir : out, '画布对照.html'), html)
console.log(
  '组合',
  ids.map((id) => [id, tracks[id].length, tracks[id].at(-1).at]),
)
