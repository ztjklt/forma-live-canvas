// Local preview of a public recording. Use only already-published graphs.
// No transcript, provisional ASR, private refs or model responses enter the file.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { planField } from '../../src/engine/plan.js'
import { stabilizeField } from '../../src/fieldLayout.js'

const [flag, dir, audio, out, credit = '本机预览'] = process.argv.slice(2)
if (flag !== '--public-audio' || !out || !/\.mp3$/i.test(audio))
  throw Error('仅用于公开 MP3 演讲的本机预览，请提供 --public-audio 复盘目录 公开录音.mp3 预览.html')
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
const raw = readFileSync(audio)
const { finished, hash, duration } = read('input')
if (!finished || createHash('sha256').update(raw).digest('hex') !== hash)
  throw Error('需要同一次完整复盘的公开音频')
const frames = []
let earlier
for (const { at, graph } of read('timeline')) {
  if (!graph || at > duration * 1000) continue
  earlier = stabilizeField(planField(graph).graph, earlier)
  frames.push({ at, graph: { ...graph, slots: earlier.slots, placements: earlier.placements } })
}
const text = JSON.stringify({ duration, frames, credit }).replaceAll('<', '\\u003c')
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('replay.jsx', import.meta.url))],
  bundle: true,
  write: false,
  minify: true,
  outdir: 'packed',
  platform: 'browser',
  format: 'iife',
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
})
const take = (ext) => bundle.outputFiles.find((f) => f.path.endsWith(ext)).text
writeFileSync(
  out,
  '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>织语 · 在画布中回听</title><style>' +
    take('.css') +
    '</style><body><div id="app"></div><audio id="voice" preload="auto" src="data:audio/mpeg;base64,' +
    raw.toString('base64') +
    '"></audio><script type="application/json" id="recording">' +
    text +
    '</script><script>' +
    take('.js').replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>',
)
console.log(frames.length, '个公开画面版本', out)
