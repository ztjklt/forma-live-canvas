import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { comparePaths, loadEvents } from './replay-events.mjs'
import { reviewFrames } from './compare.mjs'

const { values } = parseArgs({ options: { records: { type: 'string' }, out: { type: 'string' } } })
const out = values.out || fileURLToPath(new URL('../../previews/并行核对/', import.meta.url))
const {
  metadata,
  ticks,
  data: { transcript, photos },
} = comparePaths(loadEvents(values.records))
const frames = reviewFrames(ticks)
const source = readFileSync(
  new URL('../../previews/多核心画布/无聊与灵感·逐句回放.html', import.meta.url),
  'utf8',
)
const sound = source.match(/data:audio\/mpeg;base64,[A-Za-z0-9+/=]+/)?.[0]
if (!sound) throw Error('未找到已有音轨')
const files = (
  await build({
    entryPoints: [fileURLToPath(new URL('./comparison.jsx', import.meta.url))],
    bundle: true,
    write: false,
    outdir: 'bundle',
    format: 'iife',
    platform: 'browser',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
  })
).outputFiles
const bundle = (ext) => files.find((f) => f.path.endsWith(ext)).text
const pack = JSON.stringify({ frames, transcript, photos, finals: metadata.finals }).replaceAll(
  '<',
  '\\u003c',
)
const page =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>织语 · 无聊与灵感 / 并行核对</title>' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
  bundle('.css') +
  '</style>' +
  '<body><div id="root"></div><audio id="talk" preload="auto" src="' +
  sound +
  '"></audio>' +
  '<script id="review" type="application/json">' +
  pack +
  '</script><script>' +
  bundle('.js').replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
mkdirSync(out, { recursive: true })
writeFileSync(join(out, '无聊与灵感·并行核对.html'), page)
writeFileSync(join(out, '逐次判断.json'), JSON.stringify(metadata, null, 2) + '\n')
console.log(frames.length, '帧 /', metadata.finals, '条定稿 /', metadata.changes.length, '次归属对照')
