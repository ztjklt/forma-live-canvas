import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { talk, validate } from './talk.mjs'
import { mark, clock, thoughts, phone, challenge, scene, shares } from './art.mjs'

validate(talk)
const here = fileURLToPath(new URL('.', import.meta.url))
const root = resolve(here, '../..')
const out = resolve(root, 'previews/多核心与单页')
mkdirSync(join(out, '单页'), { recursive: true })
const input = resolve(root, 'previews/实时整理实录/纯画布投影.mp4')
const style = readFileSync(join(here, 'paper.css'), 'utf8')
const actions = readFileSync(join(here, 'viewer.js'), 'utf8')
const pages = talk.pages,
  byId = (id) => pages.find((p) => p.id === id)
const relation = (kind) => talk.relations.find((r) => r.kind === kind)
const pad = (v) => String(Math.floor(v)).padStart(2, '0')
const time = (sec) => pad(sec / 60) + ':' + pad(sec % 60)
const span = (c, s) => '<span class="' + c + '">' + s + '</span>'
const escapeText = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const jump = (id, c, content) =>
  '<button class="portal ' +
  c +
  '" data-open="' +
  id +
  '" aria-label="展开' +
  byId(id).label +
  '">' +
  content +
  '<span class="jump" aria-hidden="true">↗</span></button>'
function header(p) {
  const stamp = p
    ? '<b>' + p.section + '</b><i></i>' + p.clips.map(([a]) => time(a)).join(' / ')
    : 'Manoush Zomorodi<i></i>TED 中文配音'
  return (
    '<header><div class="name">' +
    mark +
    '<b>织语</b><i></i>' +
    talk.title +
    '</div><div class="stamp">' +
    stamp +
    '</div></header>'
  )
}
function source(p) {
  return '<footer><span>' + talk.by + ' <i></i> TED 中文配音</span><span>' + p.label + '</span></footer>'
}
function audio(p) {
  // Keep only the excerpt corresponding to this page. Never include the rest
  // of the session in an exported slice.
  const bits = p.clips.map(([a, b]) =>
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-nostdin',
        '-ss',
        String(a),
        '-i',
        input,
        '-t',
        String(b - a),
        '-vn',
        '-map',
        '0:a:0',
        '-ac',
        '1',
        '-ar',
        '24000',
        '-f',
        's16le',
        '-',
      ],
      { maxBuffer: 8e6 },
    ),
  )
  const pcm = Buffer.concat(bits.flatMap((b, i) => (i ? [Buffer.alloc(24000), b] : [b])))
  const mp3 = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      's16le',
      '-ar',
      '24000',
      '-ac',
      '1',
      '-i',
      'pipe:0',
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '72k',
      '-f',
      'mp3',
      'pipe:1',
    ],
    { input: pcm, maxBuffer: 5e6 },
  )
  return '<audio preload="none" src="data:audio/mpeg;base64,' + mp3.toString('base64') + '"></audio>'
}
function panorama() {
  const [first, second, experiment] = talk.cores
  const question = relation('question')
  const [measurement, report] = talk.relations
    .find((r) => r.kind === 'parallel' && r.ids.includes('minutes'))
    .ids.map(byId)
  return (
    '<article data-id="home" class="home" aria-label="无聊与灵感，多核心全景">' +
    header() +
    scene(1600, 496, 8, {
      mountains: 0.282,
      sy: 0.41,
      sx: 0.5,
      sr: 0.041,
      horizon: 0.738,
      boatY: 0.9,
      boatScale: 0.8,
      sky: false,
      birdX: 0.4,
      birdY: 0.4,
      birdScale: 0.58,
    }) +
    '<div class="duo" role="group" aria-label="' +
    relation('parallel').label +
    '">' +
    jump(first, 'node', '<strong>被手机填满的空闲</strong><small>等一杯咖啡的时间，也在看新闻</small>') +
    jump(second, 'node', '<strong>自由游走的思绪</strong><small>发一会儿呆，想法之间有了新联系</small>') +
    '</div><section class="basin" aria-label="听众挑战周">' +
    '<div class="prompt"><strong>听众挑战周</strong><i></i><span>' +
    question.label +
    '</span></div>' +
    '<div class="three">' +
    jump(experiment, 'port', '<small>两项任务</small><b>收起手机，删掉应用</b>') +
    jump(
      measurement.id,
      'port',
      '<small>手机使用时间</small><b>每天少用 <em>' +
        (measurement.before - measurement.after) +
        '</em> 分钟</b>',
    ) +
    jump(
      report.id,
      'port',
      '<small>参与者反馈</small><b><em>' + report.percent + '%</em> 有更多时间思考</b>',
    ) +
    '</div></section>' +
    jump('outro', 'end', '尾声　看看窗外') +
    '</article>'
  )
}
const views = {
  vignette: (p) =>
    '<div class="vignette-art">' +
    phone() +
    '</div><div class="vignette-text"><h1>' +
    p.headline.join('<br>') +
    '</h1><p>' +
    p.body.join('<br>') +
    '</p></div>',
  idea: (p) =>
    '<div class="think-art">' +
    thoughts() +
    '</div>' +
    '<div class="idea-text"><h1>' +
    p.headline.join('<br>') +
    '</h1><ol>' +
    p.steps.map((s) => '<li>' + s + '</li>').join('') +
    '</ol></div>',
  pair: (p) =>
    '<h1>' +
    p.headline +
    '</h1><div class="tests">' +
    p.tasks
      .map(
        (t) =>
          '<section data-part="' +
          t.id +
          '">' +
          challenge(t.id) +
          '<small>' +
          t.day +
          '</small><h2>' +
          t.title +
          '</h2><p>' +
          t.body +
          '</p></section>',
      )
      .join('') +
    '</div>',
  duration: (p) =>
    '<div class="clock" role="img" aria-label="共 ' +
    p.before +
    ' 道刻度，橙色标出少用的 ' +
    (p.before - p.after) +
    ' 分钟">' +
    clock(p.before, p.after) +
    '<small>一格代表一分钟</small></div>' +
    '<div class="numbers"><h1>' +
    p.headline +
    '</h1><div class="difference"><em>' +
    (p.before - p.after) +
    '</em>' +
    p.unit +
    '</div>' +
    '<div class="compare"><span><small>挑战前</small><b>' +
    p.before +
    '</b> ' +
    p.unit +
    '</span><i aria-hidden="true"></i><span><small>挑战后</small><b>' +
    p.after +
    '</b> ' +
    p.unit +
    '</span></div></div>',
  share: (p) =>
    '<div class="survey"><h1><span><em>' +
    p.percent +
    '</em><b>%</b></span>' +
    p.headline.join('<br>') +
    '</h1><p>同一周，' +
    p.less +
    '% 的参与者减少了手机使用时间。</p></div>' +
    '<div class="birds" role="img" aria-label="一百只鸟中有七十只为金色，对应百分之七十">' +
    shares(p.percent) +
    '</div>',
  quote: (p) =>
    scene(1600, 900, 45, {
      mountains: 0.55,
      sy: 0.486,
      sx: 0.5,
      sr: 0.073,
      horizon: 0.748,
      boatScale: 1.32,
      boatX: 0.439,
      boatY: 0.91,
      birdX: 0.635,
      birdY: 0.396,
      birdScale: 0.96,
      sky: false,
    }) +
    '<h1>' +
    p.headline +
    '</h1>',
}
const sections = pages.map(
  (p) =>
    '<article data-id="' +
    p.id +
    '" data-label="' +
    p.label +
    '" aria-label="' +
    p.label +
    '" class="' +
    p.kind +
    '" hidden>' +
    header(p) +
    views[p.kind](p) +
    source(p) +
    audio(p) +
    '</article>',
)
const icons = {
  home: '<path d="M3 19V5h18v14H3Z M3 10h18 M12 5v5 M9 10v9"/>',
  prev: '<path d="m15 5-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  play: '<path d="M6 4v16l13-8Z" fill="currentColor" stroke-width="1"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  full: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  exit: '<path d="M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5"/>',
}
const icon = (k) =>
  '<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true" data-icon="' +
  k +
  '">' +
  icons[k] +
  '</svg>'
const button = (id, title, icons, label = '') =>
  '<button id="' +
  id +
  '" aria-label="' +
  title +
  '" title="' +
  title +
  '">' +
  icons.map(icon).join('') +
  (label ? '<span>' + label + '</span>' : '') +
  '</button>'
function related() {
  const captions = {
    parallel: '并列',
    question: '同一个问题',
    measure: '使用记录',
    report: '听众反馈',
    return: '呼应',
  }
  return (
    '<div id="relations" aria-label="关联内容" hidden>' +
    pages
      .map((p) => {
        const links = new Map()
        for (const r of talk.relations) {
          if (!r.ids.includes(p.id) || !captions[r.kind]) continue
          for (const id of r.ids) {
            if (id !== p.id && byId(id) && !links.has(id)) links.set(id, captions[r.kind])
          }
        }
        return (
          '<section data-from="' +
          p.id +
          '" hidden>' +
          Array.from(
            links,
            ([id, role]) =>
              '<button data-go="' +
              id +
              '"><small>' +
              role +
              '</small>' +
              byId(id).label +
              '<span aria-hidden="true">↗</span></button>',
          ).join('') +
          '</section>'
        )
      })
      .join('') +
    '</div>'
  )
}
function controls(solo) {
  return (
    '<nav aria-label="演示控制"><div class="tools">' +
    button('home', '返回全景', ['home'], '全景') +
    button('prev', '上一页', ['prev']) +
    '<label><select id="jump" aria-label="选择内容">' +
    (solo
      ? ''
      : ['选择单页', ...pages.map((p) => p.label)]
          .map((n, i) => '<option value="' + i + '">' + n + '</option>')
          .join('')) +
    '</select></label>' +
    button('next', '下一页', ['next']) +
    (solo
      ? ''
      : '<button id="related" aria-controls="relations" aria-expanded="false" hidden>关联</button>' +
        related()) +
    '</div><div class="tools">' +
    button('play', '听节目片段', ['play', 'pause'], '听片段') +
    button('save', '独立保存当前页', ['save'], '保存单页') +
    button('full', '全屏', ['full', 'exit']) +
    '</div><div id="progress" aria-hidden="true"></div></nav><aside aria-live="polite"></aside>'
  )
}
function documentFor(p, i) {
  const tags = p ? sections[i].replace(' hidden>', '>') : panorama() + sections.join('')
  return (
    '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>' +
    escapeText((p ? p.label + ' · ' : '') + talk.title + ' · 织语') +
    '</title><style>' +
    style +
    '</style></head><body' +
    (p ? ' class="solo"' : '') +
    '><main><div id="stage">' +
    tags +
    '</div></main>' +
    controls(!!p) +
    '<script>' +
    actions +
    '</script></body></html>'
  )
}
writeFileSync(join(out, '无聊与灵感.html'), documentFor())
for (const [index, page] of pages.entries()) {
  const html = documentFor(page, index)
  writeFileSync(join(out, '单页', pad(index + 1) + '-' + page.label + '.html'), html)
}
