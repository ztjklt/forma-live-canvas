// Assemble screenshots from check-ui.mjs. This is a labelled walkthrough
// of the two real interfaces, with scripted utterances and reading pauses.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir = process.argv[2] || 'output/观众探索验证/双端浏览器'
const out = process.argv[3] || 'previews/观众探索实演'
const folder = mkdtempSync(join(tmpdir(), 'zhiyu-pair-'))
const steps = [
  ['01-ASR', '点开 ASR，看全称、解释和来源'],
  ['02-讲者继续', '讲者转向延迟，观众可以接着读'],
  ['03-照片来源', '回看中山大学，点开校园实景和出处'],
  ['04-分母待核', '分母还没听全，先保留指标名'],
  ['05-确认算例', '补全分母，代入后得到 250 毫秒'],
  ['06-撤回', '讲者撤回，手机同步移除算式和结果'],
  ['07-只问讲者', '“加一”放在哪？两个候选只给讲者看'],
  ['08-作用域', '确认“加一”在分母，原位显示分式'],
]
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, offline: true })
  await p.setContent(
    '<html lang="zh"><meta charset=utf-8><body><main><header><div><span>织语　 /　 模拟发言　 ·　 双端操作截图回放</span><h1></h1></div><b>讲者工作台</b><b>观众浏览器</b></header><section><img><img></section></main></body></html>',
  )
  await p.addStyleTag({
    content:
      '*{box-sizing:border-box}body{font-family:"PingFang SC",sans-serif;background:#122f29;color:#fffdf4;margin:0}main{margin:0 20px}header,section{display:grid;grid-template-columns:1440px 416px;gap:24px}header{position:relative;padding:0 0 15px;height:145px;align-items:end;text-align:right}header div{position:absolute;text-align:left;left:6px;top:24px}header h1{font-size:44px;line-height:1.1;letter-spacing:1px;font-weight:600;margin:12px 0}header span{font-weight:500;color:#95cab9;font-size:22px;letter-spacing:1.5px}b{color:#f2d69e;font-weight:500;font-size:26px;letter-spacing:2px;padding-right:8px}img{height:900px;width:100%;object-fit:contain;border-radius:14px;display:block}',
  })
  for (const [i, [name, label]] of steps.entries()) {
    const images = ['讲者', '观众'].map(
      (v) => 'data:image/png;base64,' + readFileSync(join(dir, name + '-' + v + '.png')).toString('base64'),
    )
    await p.evaluate(
      async ({ images, title }) => {
        document.querySelector('h1').textContent = title
        await Promise.all(
          [...document.images].map((img, index) => {
            img.src = images[index]
            return img.decode()
          }),
        )
      },
      { images, title: String(i + 1).padStart(2, '0') + '　' + label },
    )
    const path = join(folder, i + '.png')
    await p.screenshot({ path })
    if (i === 4) copyFileSync(path, join(out, '确认公式.png'))
  }
} finally {
  await browser.close()
}
const concat = join(folder, 'screen.ffconcat')
writeFileSync(
  concat,
  'ffconcat version 1.0\n' +
    steps.map((_, i) => "file '" + i + ".png'\nduration 4.5\n").join('') +
    "file '7.png'\n",
)
execFileSync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  concat,
  '-vf',
  'fps=12,format=yuv420p',
  '-c:v',
  'libx264',
  '-preset',
  'fast',
  '-crf',
  '14',
  '-t',
  '36',
  '-movflags',
  '+faststart',
  join(out, '讲者与观众双端操作.mp4'),
])
