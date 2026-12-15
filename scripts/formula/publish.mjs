import { build } from 'esbuild'
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const [dir, source, output] = process.argv.slice(2)
const out = resolve(output)
mkdirSync(out, { recursive: true })
for (const f of ['公式与画布.mp4', '纯画布.mp4'])
  if (resolve(source) !== out) copyFileSync(join(source, f), join(out, f))
execFileSync('ffmpeg', [
  '-nostdin',
  '-y',
  '-v',
  'error',
  '-ss',
  '439',
  '-i',
  join(out, '公式与画布.mp4'),
  '-frames:v',
  '1',
  '-q:v',
  '2',
  join(out, '公式预览.jpg'),
])
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('./viewer.jsx', import.meta.url))],
  write: false,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  outdir: 'review',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
})
const css = outputFiles.find((f) => f.path.endsWith('.css')).text
const js = outputFiles.find((f) => f.path.endsWith('.js')).text
const chapters = [
  [0, 36, '演讲开场', '上方是观众画面，下方是实时听写、当前变化和全图定位。'],
  [48, 70, '识别利润公式', '讲者先说收益和成本，再说利润。画布把利润放在等号左边。'],
  [103, 116, '普通要点升为核心', '讲者多次讲到利润，原公式成为核心，保留原声位置。'],
  [236, 265, '定义与算例', '原定义、分子、分母和代入示例保留在同一块画布。'],
  [362, 377, '周长和面积', '在数学语境中把“派”识别为 π，排版周长和面积。'],
  [388, 405, '四个算例与通式', '讲者说出通式后，一维至四维的例子聚到通式旁。'],
  [414, 440, '解释变量 N', '后续解释回到同一条公式，N 的含义和符号同时突出。'],
  [486, 491, '查看完整画布', '最后 7 秒由录屏程序切到全图，交互模式可自行取景。'],
].map(([at, inspect, name, note]) => ({ at, inspect, name, note }))
const frames = JSON.parse(readFileSync(join(dir, 'timeline.json')))
  .filter((f) => f.graph)
  .map(({ at, graph }) => ({ at, graph }))
const cues = readFileSync(join(dir, 'asr.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
  .filter((e) => e.kind === 'final')
  .map((e) => [e.begin / 1000, e.end / 1000])
const data = JSON.stringify({ chapters, frames, cues }).replaceAll('<', '\\u003c')
const license = ['katex', 'decimal.js', 'lucide-react', 'react', 'react-dom']
  .map((p) =>
    readFileSync('node_modules/' + p + '/' + (p === 'decimal.js' ? 'LICENCE.md' : 'LICENSE'), 'utf8'),
  )
  .join('\n\n')
writeFileSync(
  join(out, '回看.html'),
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>织语 · 用数学来反抗内卷</title><style>' +
    css +
    '</style><body><div id="review"></div><script type="application/json" id="projection-data">' +
    data +
    '</script><script>' +
    js.replaceAll('</script', '<\\/script') +
    '</script></body></html>\n<!--' +
    license.replaceAll('--', '—') +
    '-->',
)
