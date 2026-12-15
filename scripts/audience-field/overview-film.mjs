// A separately labelled overview made from the timestamped public snapshots.
// The live close-ups and their timing are never modified.
import { chromium } from 'playwright-core'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
const [dir, output, scratch, audio] = process.argv.slice(2)
const get = (n) => JSON.parse(readFileSync(join(dir, n + '.json')))
const { finished, hash, duration } = get('input')
assert(finished && hash === createHash('sha256').update(readFileSync(audio)).digest('hex'))
const frames = get('timeline').filter((f) => f.graph && f.at <= duration * 1000)
const events = get('projection')
const tmp = resolve(scratch, 'overview')
mkdirSync(tmp, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--mute-audio'],
})
const lines = ['ffconcat version 1.0']
const image = (n) => "file '" + n + ".png'\noption framerate 1000"
const old = new Map()
let last
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    offline: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  page.setDefaultTimeout(7000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(pathToFileURL(resolve(output, '可交互画布.html')).href + '#at=0&view=map')
  await page.waitForSelector('.mode')
  await page.addStyleTag({
    content: `
html body{background:#faf8ef; font-family:"PingFang SC",sans-serif;}
#app .playback{display:block}
#app .playback>header,#app .playback>footer,#app .playback>nav{display:none}
#app .playback>main{position:absolute;inset:106px 554px 0 0;margin:0;width:auto;height:auto;}
#ribbon{background:#143c33;height:106px;display:flex;justify-content:space-between;align-items:center;color:white;padding:0 46px;font-weight:600;font-size:35px;position:absolute;inset:0 0 auto 0}
#ribbon span{font-size:26px;font-weight:500;color:#d5e6da}
#summary{box-sizing:border-box;position:absolute;right:0;top:106px;height:974px;width:554px;background:#fdfbf5;padding:35px 32px;color:#153c32;border-left:1px solid #c9d5c7}
#summary h2{font:600 29px "PingFang SC";margin:0 0 24px}
#summary .group{display:flex;align-items:center;gap:16px;font-size:26px;line-height:1.3;padding:16px 0;border-bottom:1px solid #e7e4d7}
#summary b{font-weight:580;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#summary small{font-size:23px;font-weight:400;color:#53675e}
#summary em{font-size:20px;font-weight:600;font-style:normal;padding:5px 10px;background:#ebece4;color:#51695e;border-radius:7px}
#summary .core em{background:#166049;color:#fff}
#summary article{position:absolute;bottom:48px;left:32px;right:32px;background:#f2efe1;padding:24px;border-radius:12px}
#summary h3{font-weight:600;margin:0 0 12px;font-size:23px;color:#95502d;letter-spacing:1px}
#summary p{margin:0;font-size:28px;font-weight:560;line-height:1.5;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
`,
  })
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="ribbon">织语　<span>全图回放　／　按当时公开的画布还原</span><div></div></div><div id="summary"></div>',
    )
  })
  for (const [i, { at, graph: g }] of frames.entries()) {
    const groups = g.branches.map((b) => ({
      label: b.label,
      core: !!b.core,
      count: b.groups.flatMap((e) => e.items).length,
    }))
    const cores = groups.filter((b) => b.core).length
    const points = g.branches.flatMap((b) =>
      b.groups.flatMap((e) => e.items.map((p) => ({ ...p, parent: b.id }))),
    )
    const added = points.filter((p) => !old.has(p.id)),
      shifted = points.filter((p) => old.has(p.id) && old.get(p.id) !== p.parent)
    const event =
      events.find((e) => e.audioMs === at) || events.find((e) => e.changed && e.revision === g.revision)
    const current = points.find((p) => p.id === g.activeId) || added.at(-1)
    const subject = g.branches.find(
      (b) =>
        b.id === g.activeId ||
        b.groups.some((s) => s.id === g.activeId || s.items.some((p) => p.id === g.activeId)),
    )
    let line = current?.text || subject?.label || '等待首条通过核验的要点'
    let label = points.length ? '当前内容' : '原声已开始'
    if (event?.kind === 'review' || shifted.length) {
      label = event?.kind === 'review' ? '全局复核' : '调整归属'
      line =
        (last != null && last !== groups.length ? last + ' 个分区 → ' + groups.length + ' 个分区。' : '') +
        (shifted.length ? shifted.length + ' 条已有要点更换所属分区。' : '已有要点保留原归属。')
    } else if (added.length) label = '新增 ' + added.length + ' 条　／　' + (subject?.label || '最新要点')
    old.clear()
    for (const p of points) old.set(p.id, p.parent)
    last = groups.length
    await page.evaluate((ms) => {
      const voice = document.querySelector('#voice')
      voice.currentTime = (ms + 0.5) / 1000
      voice.dispatchEvent(new Event('pause'))
    }, at)
    await page.waitForFunction(
      (s) => document.querySelector('.mode').textContent.includes(s),
      groups.length + ' 个分区　·　' + cores + ' 个核心',
      { timeout: 3000 },
    )
    await page.evaluate(
      async ({ groups, cores, points, label, line, at }) => {
        const atText = new Date(at).toISOString().slice(14, 19)
        document.querySelector('#ribbon div').textContent =
          groups.length + ' 分区　' + cores + ' 核心　' + points + ' 要点'
        const panel = document.querySelector('#summary')
        panel.replaceChildren()
        const el = (p, t, s, active = '') => {
          const c = document.createElement(t)
          c.className = active
          c.textContent = s
          p.append(c)
          return c
        }
        el(panel, 'h2', '分区与要点数')
        for (const g of groups.slice(0, 9)) {
          const row = el(panel, 'div', '', g.core ? 'group core' : 'group')
          el(row, 'em', g.core ? '核心' : '分区')
          el(row, 'b', g.label)
          el(row, 'small', String(g.count))
        }
        if (groups.length > 9) el(panel, 'small', '另有 ' + (groups.length - 9) + ' 区')
        const caption = el(panel, 'article', '')
        el(caption, 'h3', atText + ' 更新　' + label)
        el(caption, 'p', line)
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
        const end = panel.querySelector('.group:last-of-type')
        if (end && end.getBoundingClientRect().bottom > caption.getBoundingClientRect().top - 6)
          throw Error('分区列表与变化说明发生重叠')
      },
      { groups, cores, points: points.length, label, line, at },
    )
    await page.screenshot({ path: join(tmp, i + '.png') })
    lines.push(image(i), 'duration ' + (((frames[i + 1]?.at ?? duration * 1000) - at) / 1000).toFixed(3))
  }
  assert.deepEqual(errors, [])
  console.log(frames.length, '个全图状态')
} finally {
  await browser.close()
}
lines.push(image(frames.length - 1))
writeFileSync(join(tmp, 'all.txt'), lines.join('\n') + '\n')
execFileSync('ffmpeg', [
  '-y',
  '-v',
  'error',
  '-nostdin',
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  join(tmp, 'all.txt'),
  '-i',
  audio,
  '-t',
  String(duration),
  '-vf',
  'fps=4:round=up,format=yuv420p',
  '-c:v',
  'libx264',
  '-threads',
  '4',
  '-preset',
  'veryfast',
  '-crf',
  '15',
  '-g',
  '12',
  '-c:a',
  'aac',
  '-b:a',
  '160k',
  '-movflags',
  '+faststart',
  join(output, '全图演变回放.mp4'),
])
