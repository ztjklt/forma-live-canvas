import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { readFileSync as read, writeFileSync as write, mkdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { replay } from './replay.mjs'
import { events, transcript } from './evidence.mjs'
import { phone, thoughts, mark, challenge, scene } from '../focus-preview/art.mjs'
import { placeCores } from '../../src/fieldLayout.js'
const dir = fileURLToPath(new URL('.', import.meta.url)),
  root = resolve(dir, '../..')
const out = join(root, 'previews/多核心画布')
mkdirSync(out, { recursive: true })
const encoded = (kind, buffer) => 'data:' + kind + ';base64,' + Buffer.from(buffer).toString('base64')
const svg = (s) => encoded('image/svg+xml', s)
const stock = (name) => encoded('image/webp', read(join(root, 'public/art/ink-' + name + '.webp')))
const illustrations = {
  coffee: stock('coffee'),
  calendar: phone(),
  stroller: stock('idea0'),
  drift: thoughts(),
  focus: stock('time'),
  pocket: challenge('pocket'),
  remove: challenge('remove'),
  window: scene(242, 240, 14, { boatScale: 0.48, birdScale: 0.19, birdY: 0.22, sx: 0.52, sy: 0.32 }),
}
const tags = {
  coffee: '等咖啡时',
  calendar: '回到家',
  stroller: '讲者回忆',
  drift: '自由联想',
  goal: '设定目标',
  focus: '注意力切换',
  pocket: '第一天',
  remove: '第三天',
  control: '听众反馈',
  minutes: '每天少用 6 分钟',
  survey: '参与者反馈',
  window: '尾声',
}
const cores = [
  ['screen', '手机与注意力', ['coffee', 'calendar', 'focus']],
  ['mind', '无聊与联想', ['stroller', 'drift', 'goal']],
  ['week', '听众挑战周', ['pocket', 'remove', 'control']],
  ['results', '时间与感受', ['minutes', 'survey', 'window']],
]
const byId = Object.fromEntries(events.map((q) => [q.id, q]))
const relationships = [
  ['screen', 'mind', 'compare', '两种状态'],
  ['screen', 'week', 'progress', '改变习惯'],
  ['week', 'results', 'progress', '观察变化'],
  ['mind', 'results', 'related', '回应问题'],
  ['mind', 'week', 'related', '尝试验证'],
  ['pocket', 'remove', 'progress', '接着'],
]
const graph = {
  title: '无聊与灵感',
  theme: 'ink',
  colors: ['#165448', '#935033', '#385a75', '#70445c'],
  slots: { screen: 0, mind: 1, week: 2, results: 3 },
  branches: cores.map(([id, label, ids]) => ({
    id,
    label,
    groups: [
      {
        id: 'set-' + id,
        items: ids.map((id) => {
          const { at, text } = byId[id],
            art = illustrations[id]
          const image = art?.startsWith('data:') ? art : art ? svg(art) : undefined
          return { id, text, image, tag: tags[id], cue: at, banner: id === 'window' }
        }),
      },
    ],
  })),
  links: relationships.map(([from, to, kind, label]) => ({ from, to, kind, label })),
  weights: { screen: 0.58, mind: 0.97, week: 0.82, results: 0.71 },
}
graph.slots = placeCores(graph, graph.slots)
const source = join(root, 'previews/实时整理实录/纯画布投影.mp4')
const raw = process.argv.find((v) => v.startsWith('--records='))?.slice(10)
const data = {
  graph,
  events,
  transcript,
  mark: svg(mark.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" color="#184c40" ')),
}
if (raw) {
  const { graph, timeline, photos, stats } = replay(raw)
  if (stats.problems.length) throw Error('复盘画布检测未通过')
  console.log(stats)
  Object.assign(data, { graph, timeline, photos, events: [] })
}
const film = join(out, raw ? '无聊与灵感·逐句回放.html' : '无聊与灵感·画布.html')
let audio
if (process.argv.includes('--reuse-audio') && existsSync(film))
  audio = read(film, 'utf8').match(/data:audio\/mpeg;base64,[A-Za-z0-9+/=]+/)?.[0]
if (!audio)
  audio = encoded(
    'audio/mpeg',
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        '-loglevel',
        'error',
        '-i',
        source,
        '-map',
        '0:a:0',
        '-vn',
        ...(raw ? ['-af', 'apad=whole_dur=947.85'] : []),
        '-ar',
        '24000',
        '-ac',
        '1',
        '-codec:a',
        'libmp3lame',
        '-b:a',
        '64k',
        '-f',
        'mp3',
        'pipe:1',
      ],
      { maxBuffer: 16e6 },
    ),
  )
const { outputFiles } = await build({
  entryPoints: [join(dir, 'preview.jsx')],
  outdir: 'packed',
  write: false,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  minify: true,
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
})
const js = outputFiles.find((x) => x.path.endsWith('.js')).text
const css = outputFiles.find((x) => x.path.endsWith('.css')).text
const html =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>无聊与灵感 · 织语无限画布</title><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>' +
  css +
  '</style></head><body><div id="root"></div><audio id="talk" preload="metadata" src="' +
  audio +
  '"></audio><script type="application/json" id="data">' +
  JSON.stringify(data).replaceAll('<', '\\u003c') +
  '</script><script>' +
  js.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
write(film, html)
console.log('Offline field', film, html.length)
