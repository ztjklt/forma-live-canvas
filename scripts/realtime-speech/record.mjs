import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { execFileSync } from 'node:child_process'
import { encodeRecording } from './encode.mjs'
import {
  readFileSync,
  writeFileSync,
  openSync,
  readSync,
  closeSync,
  mkdirSync,
  appendFileSync,
  statSync,
  mkdtempSync,
} from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { makeMeter } from '../../server/usage.js'
import { jsonResponse, cover } from '../../server/providers.js'
import { privateTurn } from '../../server/topicEvents.js'
import { isPrivate } from '../../src/meetingGraph.js'
import { createWorker, localSupport } from '../../server/local.js'
import { artCandidates } from '../../src/editorial.js'
import { denied } from '../../src/artPlan.js'
import { emptySynthesis, synthesisGraph, findPoint } from '../../src/liveSynthesis.js'
import { mapRequest, reviseMap } from '../../src/rollingMap.js'
import { createShadow } from '../../src/engine/adapters.js'
import { openSurface } from './screen.mjs'
import { fieldFrame } from './field.mjs'
import { confirmedBrief } from '../../src/engine/brief.js'
import { performance } from 'node:perf_hooks'

const digest = (x) => createHash('sha256').update(x).digest('hex')
const sec = (s) => +s.toFixed(3)
let started = 0
const elapsed = () => (started ? sec((performance.now() - started) / 1000) : 0)
const log = (event, data = {}) => {
  const note = { at: elapsed(), event, ...data }
  appendFileSync('records.ndjson', JSON.stringify(note) + '\n', { mode: 0o600 })
}
const { values } = parseArgs({
  options: {
    audio: { type: 'string' },
    out: { type: 'string' },
    perform: { type: 'boolean' },
    shadow: { type: 'boolean' },
    field: { type: 'boolean' },
    requests: { type: 'string', default: '120' },
    images: { type: 'string', default: '3' },
    library: { type: 'string' },
  },
})
const maxImages = Number(values.images)
const shadow = values.shadow || values.field ? createShadow('recording', () => elapsed() * 1000) : null
let field,
  attempts = 0
const limit = Number(values.requests)
if (
  !values.perform ||
  !Number.isSafeInteger(limit) ||
  limit < 1 ||
  limit > 500 ||
  !values.audio ||
  !values.out ||
  !Number.isSafeInteger(maxImages) ||
  maxImages < 0 ||
  maxImages > 5
) {
  console.error(
    '用法  node scripts/realtime-speech/record.mjs --audio 演讲录音.m4a --out 输出路径 --images 3 --perform',
  )
  console.error('录音在本机听写，文字由 DeepSeek 整理。缺图时允许调用 GPT 生图，--images 0 关闭生图。')
  process.exit(2)
}
const audio = resolve(values.audio)
if (!statSync(audio).isFile() || !localSupport().whisper)
  throw Error('需要本地音频及已安装的织语本地听写模型')
const assets = values.library ? JSON.parse(readFileSync(resolve(values.library), 'utf8')) : []
if (
  !Array.isArray(assets) ||
  assets.some((a) => !a || !Array.isArray(a.tags) || !/^data:image\/(webp|jpeg|png);base64,/.test(a.src))
)
  throw Error('素材包需为带 tags 和内嵌图片 src 的 JSON 数组')
const checkout = fileURLToPath(new URL('../../', import.meta.url))
process.umask(0o077)
mkdirSync(values.out, { recursive: true })
const output = mkdtempSync(join(resolve(values.out), 'session-'))
process.chdir(output)
console.log('保存到', output)
const ff = (args) =>
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { stdio: ['ignore', 'inherit', 'inherit'] })
const codec = execFileSync(
  'ffprobe',
  ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', audio],
  { encoding: 'utf8' },
).trim()
ff(['-i', audio, '-map', '0:a:0', '-vn', '-c:a', codec === 'aac' ? 'copy' : 'aac', 'voice.m4a'])
ff(['-i', 'voice.m4a', '-ar', '24000', '-ac', '1', '-f', 's16le', 'speech.pcm'])
const duration = statSync('speech.pcm').size / 48000
if (duration < 1) throw Error('录音过短')
const store = keyStore({}, await macEntries())
await store.load(savedProviders())
await store.unlock('deepseek')
if (!store.status().deepseek.enabled) throw Error('writer unavailable')
const meter = makeMeter(),
  own = makeMeter(null)
const env = () => ({
  ...store.env,
  meter: {
    add(e) {
      meter.add(e)
      own.add(e)
      log('usage', {
        provider: e.provider,
        model: e.model,
        tokens: e.usage?.total_tokens,
        images: e.images,
        failed: e.failed,
      })
      writeFileSync('own.json', JSON.stringify(own.report()))
    },
  },
})
const worker = await new Promise((resolve, reject) => {
  const w = createWorker(
    '',
    false,
    () => resolve(w),
    (e) => reject(Error('ASR failed')),
  )
})
const screen = await openSurface('frames').catch((error) => {
  worker.stop()
  throw error
})
const source = openSync('speech.pcm', 'r')
mkdirSync('photos', { recursive: true })
let state = emptySynthesis(),
  prev = '',
  sentence = 0,
  asrQueue = Promise.resolve(),
  editorQueue = Promise.resolve(),
  holdPhoto = '',
  generations = 0
const pending = new Set(),
  used = new Set()

const fmt = (t) =>
  String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const send = async (info = {}, refresh = false, photo) => {
  if (refresh && values.field) {
    field = fieldFrame(state, shadow, field, elapsed() * 1000)
    const { knowledge, graph } = field
    log('knowledge', {
      revision: graph.revision,
      active: graph.activeId,
      changed: knowledge.changed,
      edges: knowledge.edges.length,
      pending: knowledge.pending.length,
      held: knowledge.nodes.filter((n) => n.status === 'pending').length,
      topics: graph.branches.length,
      points: graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).length,
    })
  }
  const data = { info, graph: refresh ? (field?.graph ?? synthesisGraph(state)) : undefined, photo }
  const screenState = await screen.event(data)
  log('paint', { info, graph: data.graph, photo: photo?.key, screenState })
}
const describe = (list) => {
  const structural = list.find((x) => x.op === '重新归组') || list.find((x) => x.op === '更新主题') || list[0]
  const brief = [...new Set([structural, list.at(-1)])]
  return brief
    .map((x) => {
      if (x.op === '重新归组') return x.item + ' 从「' + x.from + '」移至「' + x.to + '」'
      if (x.from) return x.op + '   ' + x.from + '  →  ' + x.to
      return x.op + '   ' + x.to
    })
    .join('     ·     ')
}
async function art(pic, row) {
  const displayed = async () => {
    if (!values.field) return true
    const { visible } = await screen.fieldStatus()
    const id = field.publicIds.get(pic.point)
    return (
      !!id &&
      visible?.graphRevision === field.graph.revision &&
      visible.focusId === id &&
      visible.visibleIds.includes(id)
    )
  }
  if (values.field) {
    for (let i = 0; i < 36 && !(await displayed()); i++) await wait(180)
    if (!(await displayed())) {
      log('offscreen', { row: row.id })
      return
    }
  }
  const target = findPoint(state, pic.point)
  if (!target || holdPhoto || used.has(pic.word) || privateTurn(pic.subject) || denied.test(pic.subject))
    return
  const choices = artCandidates({
    theme: 'iris',
    library: assets,
    label: pic.word,
    points: [pic.subject, target.p.text],
    records: [row],
    topicId: target.b.id,
  })
  const asset = choices.find(
    (c) =>
      !c.asset.celebration &&
      c.asset.tags.some((t) => t.length >= 2 && (pic.word.includes(t) || t.includes(pic.word))) &&
      !used.has(c.asset.src),
  )?.asset
  log('library', {
    ...pic,
    row: row.id,
    match: asset?.caption || null,
    considered: choices.slice(0, 3).map((v) => [v.asset.caption, v.score]),
  })
  let url, kind
  holdPhoto = pic.word
  try {
    if (asset) {
      kind = asset.generatedTheme ? '图库复用' : '素材库'
      url = asset.src
      if (/^\/art\/[a-zA-Z0-9_-]+\.(webp|png)$/.test(url)) {
        const type = url.endsWith('.png') ? 'png' : 'webp'
        url =
          'data:image/' + type + ';base64,' + readFileSync(join(checkout, 'public', url)).toString('base64')
      }
      used.add(asset.src)
    } else {
      const brief = values.field
        ? confirmedBrief(
            pic.word,
            pic.subject,
            shadow.current('r' + row.id),
            shadow.rows.filter((r) => Number(r.sourceId.slice(1)) < row.id),
          )
        : pic.subject
      if (!brief) {
        log('wait-for-subject', { row: row.id })
        return
      }
      if (
        generations >= maxImages ||
        !store.status().openai.enabled ||
        /[血病暴死伤药裸枪]|品牌|公司|游戏角色|动漫|总统|著名|名人|明星|导演|商标|姓名|身份证|账号|口令|隐私/.test(
          pic.subject,
        )
      )
        return
      await store.unlock('openai')
      generations++
      kind = 'GPT 生图'
      log('generate', { ...pic, subject: brief, row: row.id })
      await send({ art: '图库未匹配，GPT 正在画「' + pic.word + '」' })
      url = await cover(env(), 'openai', {
        automatic: true,
        placement: 'point',
        theme: 'iris',
        title: brief,
      })
    }
    if (!/^data:image\//.test(url)) throw Error('bad photo')
    const key = digest(url).slice(0, 15)
    writeFileSync('photos/' + key + '.txt', url, { mode: 0o600 })
    const now = findPoint(state, pic.point)
    if (
      !now ||
      now.p.image ||
      !(await displayed()) ||
      (now.p.text !== target.p.text && !now.p.text.includes(pic.word))
    ) {
      log('stale-image', { kind, key, point: pic.point })
      await send({ art: '原要点已改变，跳过配图' })
      return
    }
    used.add(pic.word)
    now.p.image = key
    if (values.field) now.p.generated = kind === 'GPT 生图'
    now.p.imageWord = pic.word
    log('image', { key, kind, word: pic.word, point: pic.point, row: row.id })
    await send({ art: kind + '   ·   ' + pic.word }, true, { key, url })
    console.log(fmt(elapsed()), kind)
  } catch (e) {
    if (values.field && kind === 'GPT 生图') generations = maxImages
    log('art-error', { kind, error: e.name })
    await send({ art: '图片未就绪，保留文字' })
  } finally {
    holdPhoto = ''
  }
}
async function processLine(row) {
  const req = mapRequest(state, prev, row.text, row.id)
  if (!req) return
  if (values.field) {
    if (attempts >= limit) {
      log('limit', { id: row.id })
      return
    }
    req.prompt +=
      '\n画布可有多个独立核心。先后出现不等于递进。回到旧问题后出现的故事，与上一问题分开，等总结再确定它解释什么。每个事实只保留一个编号，明确的跨核心关系在 links 提供连续原话。'
    attempts++
  }
  const ticket = shadow?.ticket(['r' + row.id])
  const start = elapsed()
  row.last = prev
  prev = (prev + ' ' + row.text).slice(-224)
  log('request', {
    id: row.id,
    digest: digest(JSON.stringify(req)),
    through: row.end,
    active: state.activeId,
  })
  await send({ status: '正在整理', text: row.text })
  try {
    shadow?.mark('request', ticket)
    let result
    try {
      result = await jsonResponse(env(), 'deepseek', req)
    } catch (err) {
      if (values.field || req.model !== 'deepseek-v4-pro') throw err
      log('fallback', { id: row.id })
      result = await jsonResponse(env(), 'deepseek', { ...req, model: 'deepseek-flash' })
    }
    let change = reviseMap(state, result, row)
    if (!values.field && change.reason && result.map?.length) {
      log('blocked', { id: row.id, result, why: change.reason })
      const corrected = await jsonResponse(env(), 'deepseek', {
        ...req,
        data: {
          ...req.data,
          重写说明:
            change.reason +
            '。冲突的事实请改为原话可证的中性说法。不要增加或转换数字，保留原单位，保留旧主线和要点的有效编号，若无新信息沿用完整旧图。',
        },
      })
      result = corrected
      change = reviseMap(state, corrected, row)
    }
    shadow?.mark('decision', ticket)
    state = change.state
    if (shadow) {
      const owner = state.branches.find((b) => b.points.some((p) => p.refs.includes(row.id)))
      shadow.mark('commit', ticket, undefined, [owner?.label])
    }
    const action = change.changes.length ? describe(change.changes) : change.reason
    log('decision', {
      id: row.id,
      result,
      changes: change.changes,
      retired: change.retired,
      reason: change.reason,
      ms: Math.round((elapsed() - start) * 1000),
      point: state.activeId,
    })
    const mounted = state.branches.some((b) => b.points.some((p) => p.image))
    await send(
      { status: '已听到', text: row.text, action, ...(!mounted && !holdPhoto ? { art: '' } : {}) },
      change.changes.length > 0,
    )
    if (change.changes.length) shadow?.mark('wallReady', ticket)
    console.log(fmt(elapsed()), row.id, change.changes.map((c) => c.op).join(' · '))
    if (change.picture) {
      const task = art(change.picture, row).catch(() => log('photo-skip', { id: row.id }))
      pending.add(task)
      task.finally(() => pending.delete(task))
    }
  } catch (e) {
    log('failure', { id: row.id, error: e.name, invalid: !!e.invalidOutput })
    await send({ status: '已听到', action: '本句整理未完成，保留原图' })
    console.log(fmt(elapsed()), row.id, 'writer error', e.name)
  }
}
let frames = [],
  silence = 0,
  segmentStart = 0,
  processed = 0,
  nextDraft = 3.1
let levels = new Array(21).fill(0)
function hear(cut, final) {
  const begin = segmentStart
  const pcm = Buffer.concat(frames)
  const identifier = final ? ++sentence : sentence + 1
  if (final) {
    frames = []
    segmentStart = cut
    silence = 0
    nextDraft = cut + 3.35
  } else nextDraft = cut + 3.65
  asrQueue = asrQueue
    .then(async () => {
      if (!final && elapsed() - cut > 1.4) return
      const start = elapsed(),
        mode = final ? 'final' : 'draft'
      const out = await worker.run(pcm, mode)
      const text = out.text.trim()
      if (!text || isPrivate(text) || privateTurn(text)) {
        log('skip', { id: identifier, mode, begin, end: cut, empty: !text })
        return
      }
      const row = { id: identifier, begin, end: cut, text }
      log(mode, { ...row, ms: Math.round((elapsed() - start) * 1000) })
      shadow?.record({ ...row, event: mode }, state.branches, Math.round(elapsed() * 1000))
      if (!final) {
        await send({ status: '听写中', text })
        return
      }
      if (values.field) await send({ status: '已定稿', text, action: '正在核对原话与当前画布' }, true)
      if (/^[（(]?(?:掌声|鼓掌|音乐|笑声|欢呼|谢谢大家|谢谢)[）)。.!！\s]*$/u.test(text)) return
      shadow?.mark('queued', shadow.ticket(['r' + identifier]))
      editorQueue = editorQueue.then(() => processLine(row))
    })
    .catch((e) => {
      log('asr-error', { error: e.name })
    })
}
function readAudio() {
  const bytes = Buffer.allocUnsafe(4800)
  const n = readSync(source, bytes, 0, bytes.length, null)
  if (!n) return false
  const block = bytes.subarray(0, n)
  processed += n
  const end = sec(processed / 48000)
  const nsec = end - segmentStart
  frames.push(block)
  let rms = 0
  for (let i = 0; i < n; i += 2) rms += block.readInt16LE(i) ** 2
  rms = Math.sqrt(rms / (n / 2))
  levels.shift()
  levels.push(Math.min(1, Math.sqrt(rms / 5300)))
  if (rms < 430) silence++
  else silence = 0
  const first = segmentStart === 0
  if ((nsec >= (first ? 5.2 : 8.3) && silence >= 2) || (nsec >= 11.8 && silence >= 1) || nsec >= 15)
    hear(end, true)
  else if (end >= nextDraft && nsec < 12) hear(end, false)
  return true
}
await send({ text: '', action: '等待第一句完整的话', status: '听写中' }, true)
await screen.grab(0, levels, true)
started = performance.now()
log('start', { when: new Date().toISOString(), device: 'local whisper', source: '24 kHz mono PCM' })
let halted = false
const collect = setInterval(() => {
  screen.grab(elapsed(), levels).catch((e) => {
    if (!halted) log('grab-error', { error: e.name })
  })
}, 21)
console.log('CAPTURE STARTED', new Date().toISOString())
try {
  for (;;) {
    const remaining = Math.min(duration * 1000, (processed + 4800) / 48) - (performance.now() - started)
    if (remaining > 0) await wait(remaining)
    while (performance.now() - started < Math.min(duration * 1000, (processed + 4800) / 48)) await wait(1)
    if (!readAudio()) break
    if (processed % 480000 === 0) log('pace', { through: processed / 48000, stats: screen.stats() })
  }
  log('eof', { duration: processed / 48000 })
  if (frames.length >= 18) hear(sec(processed / 48000), true)
  await asrQueue
  await editorQueue
  await Promise.allSettled([...pending])
  await wait(1500)
  await send({
    status: '听写结束',
    art: '',
    action:
      '本场共 ' +
      state.branches.length +
      ' 条主线，' +
      state.branches.reduce((n, b) => n + b.points.length, 0) +
      ' 个要点',
  })
  await wait(1800)
  await screen.grab(elapsed(), levels, true)
  log('complete', { stats: screen.stats(), n: sentence, elapsed: elapsed() })
  writeFileSync('final.json', JSON.stringify(state))
  if (shadow) writeFileSync('shadow.json', JSON.stringify(shadow.report()), { mode: 0o600 })
} finally {
  halted = true
  clearInterval(collect)
  worker.stop()
  closeSync(source)
  await screen.close()
}
console.log('CAPTURE COMPLETE', fmt(elapsed()), screen.stats())

// The last inference may return after the speaker has stopped. Preserve that
// wait, with the source audio at its original speed and length.
const lastCapture = Number(readFileSync('frames/clock.tsv', 'utf8').trim().split('\n').at(-1).split('\t')[0])
encodeRecording({
  folder: 'frames',
  voice: 'voice.m4a',
  dest: '实时整理实录.mp4',
  ...(values.field ? { rateArg: 24, title: '织语 · 多核心画布现场实录' } : {}),
  until: lastCapture,
  cleanDest: '纯画布投影.mp4',
})
