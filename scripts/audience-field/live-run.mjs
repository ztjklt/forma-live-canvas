// The microphone substitute is a separate clocked worker. Only public speech
// enters this opt-in harness. Never inject a transcript or a target graph.
import { createHash } from 'node:crypto'
import { fork, execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { makeMeter } from '../../server/usage.js'
import { liveDeepOutline } from '../../server/providers.js'
import { reviewArchitecture } from '../../server/architecture.js'
import { reviewRelations } from '../../server/relationReview.js'
import { relationSchedule } from '../../src/engine/relationWindows.js'
import { reviewSchedule, threadRequest } from '../../src/engine/threads.js'
import { privateTurn } from '../../server/topicEvents.js'
import { analysisInput, isPrivate } from '../../src/meetingGraph.js'
import { writerContext, literalTurn } from '../../src/topicFlow.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
import { prepareFocus, focusForScreen } from '../../src/engine/shortFocus.js'
import { judgeTurn, liveWait, repairPool } from '../../src/engine/liveTurns.js'
import { enrichGraph } from '../../src/engine/enrichment.js'
import { planField } from '../../src/engine/plan.js'
import { stabilizeField } from '../../src/fieldLayout.js'
import { audienceMap } from '../../src/engine/audienceMap.js'
import { isPublicMap } from '../../server/mapRoom.js'
import { openSurface } from '../realtime-speech/screen.mjs'

const [mode, source, out, folder, title, photo] = process.argv.slice(2)
const follow = mode === '--repeat-events'
const actual = mode === '--perform' || follow
if ((!actual && mode !== '--check') || !title || title.length > 40 || existsSync(out) || existsSync(folder))
  throw Error(
    '需要 --perform 公开录音、--repeat-events 百炼记录目录或 --check 旧记录目录，后接 新日志目录 新帧目录 主题 [核验图片]',
  )
process.umask(0o077)
const read = (name) => JSON.parse(readFileSync(name, 'utf8'))
const write = (name, data) => writeFileSync(join(out, name + '.json'), JSON.stringify(data, null, 2))
const log = (name, data) => appendFileSync(join(out, name + '.ndjson'), JSON.stringify(data) + '\n')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const duration =
  actual && !follow
    ? Number(
        execFileSync('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'csv=p=0',
          source,
        ]),
      )
    : read(join(source, 'input.json')).duration
if (!(duration > 0 && duration <= 1800)) throw Error('限半小时以内的授权音频')
const images = {}
if (photo) {
  const pic = read(photo)
  if (pic.status !== 'ok' || pic.mode !== 'image' || !pic.id || !pic.image?.src)
    throw Error('只接收已核验图片')
  images[pic.id] = pic.image
}
const store = actual ? keyStore({}, await macEntries()) : null
const used = makeMeter(null)
const byModel = new Map()
if (actual) {
  await store.load(savedProviders())
  await store.unlock('deepseek')
  if (!store.status().deepseek.enabled) throw Error('未启用 DeepSeek')
  const main = makeMeter()
  store.env.meter = {
    add(e) {
      main.add(e)
      used.add(e)
      if (!byModel.has(e.model)) byModel.set(e.model, makeMeter(null))
      byModel.get(e.model).add(e)
    },
  }
}
const live = {
  id: 'live-run',
  theme: 'ink',
  writer: 'deepseek',
  title,
  records: [],
  outline: [],
  sources: {},
  autoArt: false,
  threadMode: actual,
}
const surface = await openSurface(folder)
// A separate live audience window locked to fit. It receives each public
// state on the same clock, without seeking, playback or a look-ahead.
const atlas = process.env.ZHIYU_ATLAS_FRAMES ? await openSurface(process.env.ZHIYU_ATLAS_FRAMES) : null
let lastWide = -Infinity
async function display(frame) {
  const [painted] = await Promise.all([surface.event(frame), atlas?.event({ ...frame, view: { fit: true } })])
  return painted
}
const pool = repairPool(),
  schedule = reviewSchedule(),
  relationLane = relationSchedule(),
  shadow = createShadow(live.id),
  frames = [],
  history = [],
  markers = [],
  samples = []
const health = {
  actual,
  repeatedSpeechEvents: follow,
  duration,
  finals: 0,
  attempts: 0,
  verified: 0,
  closed: 0,
  withheld: 0,
  published: 0,
  newPoints: 0,
  repairs: 0,
  addedRepairs: 0,
  failures: 0,
  reviews: 0,
  acceptedReviews: 0,
  reviewErrors: 0,
  relationCalls: 0,
  relationErrors: 0,
  proposed: 0,
  errors: [],
  maps: 0,
  invalidMaps: 0,
}
let earlier,
  graph,
  quick,
  prepared,
  stable,
  pending = Promise.resolve(),
  showing = Promise.resolve()
let tick,
  start,
  redraw = 0,
  quickTimer,
  currentDelay = 0,
  busy = false,
  grabbing = false,
  previousCores = [],
  lastLinks = []
let pendingReview = Promise.resolve()
let pendingRelations = Promise.resolve()
const now = () => (actual ? (start == null ? 0 : Math.max(0, Date.now() - start)) : currentDelay)
let info = {
  locator: true,
  live: actual,
  repeated: follow,
  replay: !actual,
  text: title,
  status: '原声开始',
  action: '等待第一段定稿，临时听写不进入公开画布',
}
const safeError = (e) => {
  const msg = String(e?.name || 'Error') + ' @ ' + now()
  health.errors.push(msg)
  console.error(msg, e.stack?.split('\n').slice(1, 3))
}
function frame(change = false, extra = {}) {
  const at = now()
  const f = {
    at,
    info: { ...info, ...extra },
    ...(change
      ? {
          graph: quick ? { ...graph, shortFocus: quick.node, shortLabel: quick.term } : graph,
        }
      : {}),
  }
  frames.push(f)
  if (change) redraw = at + 2450
  if (!actual && !change) return
  showing = showing
    .then(async () => {
      const painted = await display(f)
      if (change) log('render', { submitted: at, received: now(), ...painted })
    })
    .catch(safeError)
}
function project(kind, ref, details = {}) {
  const previous = graph
  earlier = projectStage(stageView(live), shadow, { proposals: live.suggestions || [] }, earlier)
  const audience = enrichGraph(earlier.graph, earlier, shadow.rows, {
    sessionId: live.id,
    role: 'presenter',
    images,
  })
  graph = audience.graph
  const changed = previous?.revision !== graph.revision || !!quick
  quick = null
  const cores = graph.branches.filter((b) => b.core).map((b) => b.label)
  const raised = cores.filter((label) => !previousCores.includes(label))
  const retired = previousCores.filter((label) => !cores.includes(label))
  const links = graph.links.filter((e) => e.kind !== 'reference')
  const fresh = links.filter(
    (e) => !lastLinks.some((p) => p.from === e.from && p.to === e.to && p.kind === e.kind),
  )
  const cards = Object.entries(graph.resources || {}).flatMap(([node, list]) =>
    list.map((c) => ({ node, name: c.name, image: !!c.image })),
  )
  const sections = graph.branches.reduce((n, b) => n + b.groups.length, 0)
  const grouped = sections - graph.branches.length
  const active = graph.branches.find(
    (b) =>
      b.id === graph.activeId ||
      b.groups.some((g) => g.id === graph.activeId || g.items.some((n) => n.id === graph.activeId)),
  )
  const mark = (type, label) => markers.push({ at: now(), type, label, ref })
  const structure = graph.branches.map((b) => [b.id, b.groups.map((g) => g.id)])
  const arrangement =
    JSON.stringify(structure) !==
    JSON.stringify(previous?.branches.map((b) => [b.id, b.groups.map((g) => g.id)]))
  if (kind === 'relations') {
    const passed = earlier.relationAudit.filter((a) => a.status === 'cross' || a.status === 'internal')
    if (passed.length) info.action = '原句核验 · 新增 ' + passed.length + ' 条关系'
  } else if (kind === 'review' && arrangement) {
    info.action = '全局复核 · ' + sections + ' 个小节归入 ' + graph.branches.length + ' 个区域'
    mark('重组', info.action)
  } else if (kind === 'answer' && details.added && active?.arc && active.groups.length > 1) {
    info.action = '归入「' + active.label + '」 · ' + active.groups.length + ' 个小节'
  }
  if (raised.length) {
    info.action = '新增核心 · ' + raised.join('、') + '    当前 ' + cores.length + ' 个核心'
    mark('升为核心', raised.join('、'))
  } else if (retired.length) {
    info.action = '调整重心 · ' + retired.join('、') + ' 保留在原画布'
    mark('调整核心', retired.join('、'))
  } else if (fresh.length) {
    info.action =
      '识别关系 · ' + [...new Set(fresh.map((e) => e.label))].join('、') + '    ' + (active?.label || '')
    mark('关系', info.action)
  } else if (
    active &&
    (active.collection || active.revisit) &&
    active.id === graph.activeId &&
    previous?.activeId !== active.id
  ) {
    info.action = '回到「' + active.label + '」 · 沿用已有讨论'
    mark('回访', active.label)
  } else if (kind === 'answer' && details.added)
    info.action =
      '新增 ' +
      details.added +
      ' 条 · ' +
      (active?.label || '整理本段') +
      (cores.length ? '    ' + cores.length + ' 个核心' : '')
  for (const c of cards)
    if (!history.at(-1)?.cards.some((b) => b.name === c.name)) {
      info.action = '资料已挂接 · ' + c.name + (c.image ? ' · 已核验图片' : '')
      mark('资料', c.name)
    }
  if (graph.bridge && graph.bridge.focus !== previous?.bridge?.focus) {
    const pair = [graph.bridge.from, graph.bridge.to].map(
      (id) => graph.branches.find((b) => b.id === id)?.label,
    )
    info.action = graph.bridge.label + ' · ' + pair.join(' 和 ')
    mark('跨区', info.action)
  }
  if (changed && graph.branches.length) {
    stable = stabilizeField(planField(graph).graph, stable)
    const mobile = audienceMap({ infinite: { graph: stable } })
    health.maps++
    if (!isPublicMap(mobile)) health.invalidMaps++
  }
  const row = {
    audioMs: now(),
    kind,
    ref,
    revision: graph.revision,
    changed,
    active: active?.label,
    branches: graph.branches.length,
    grouped,
    sections,
    arrangement,
    bridge: graph.bridge,
    connections: graph.connections || [],
    evidenceLinks: earlier.bonds?.length || 0,
    cores,
    raised,
    retired,
    semantic: links.length,
    links: graph.links.length,
    fresh,
    cards,
    ...details,
  }
  history.push(row)
  log('projection', row)
  if (changed && earlier.diagnostics)
    log('diagnostics', {
      at: row.audioMs,
      ref,
      revision: graph.revision,
      data: earlier.diagnostics,
    })
  previousCores = cores
  lastLinks = links
  if (graph.branches.length && actual) {
    const tally = graph.branches.length + ' 区 · ' + cores.length + ' 核心'
    info.action = tally + '　' + info.action.replace(/^\d+ 区 · \d+ 核心　/u, '')
  }
  frame(changed)
}
function scheduleReview(ref) {
  if (!actual || !earlier?.architecture) return
  const task = schedule.take(earlier, now(), true)
  if (!task) return
  const began = now()
  health.reviews++
  pendingReview = (async () => {
    let result, error
    try {
      result = await reviewArchitecture(store.env, task.input)
    } catch (e) {
      error = e.name
      health.reviewErrors++
    }
    const accepted = task.finish(result, earlier)
    log('reviews', {
      ref,
      began,
      at: now(),
      ms: now() - began,
      error,
      topics: task.input.topics.length,
      result,
      accepted: !!accepted,
    })
    if (!accepted) return
    health.acceptedReviews++
    live.structureReview = accepted
    project('review', ref, { ms: now() - began })
  })().catch(safeError)
}
function scheduleRelations(ref) {
  if (!actual || !earlier?.architecture) return
  const task = relationLane.take(earlier, live.records, now(), true)
  if (!task) return
  const began = now()
  health.relationCalls++
  pendingRelations = (async () => {
    let result, error
    try {
      result = await reviewRelations(store.env, task.input, (receipt) =>
        log('rejected-pairs', { serial: task.serial, ...receipt }),
      )
    } catch (e) {
      error = e.name
    }
    const checked = task.finish(result, earlier)
    if (!checked) health.relationErrors++
    health.proposed += result?.proposed || 0
    const at = now()
    if (checked) {
      live.relationReview = checked
      project('relations', ref, { serial: task.serial, ms: at - began })
    }
    const audit = checked ? earlier.relationAudit || [] : []
    // Keep the review input on the private run log only. The screen
    // and downloadable replay receive just the public graph.
    log('relations', {
      ref,
      serial: task.serial,
      began,
      at,
      ms: at - began,
      input: task.input,
      result,
      checked,
      accepted: !!checked,
      audit,
      error,
    })
    console.log('关系核验', task.serial, at, result?.proposed, error || audit.map((d) => d.status).join(' '))
  })().catch(safeError)
}
async function request(ref, queued, cache) {
  if (privateTurn(live.records[ref].text) || isPrivate(live.records[ref].text)) return
  const refs = [ref],
    record = live.records[ref],
    text = record.text
  const direct = literalTurn(live, record, ref)
  if (direct) {
    Object.assign(live, direct)
    project('local', ref)
    return
  }
  const previous = writerContext(live.outline, text)
  const ticket = shadow.batch(refs),
    context = analysisInput(live, refs)
  if (!context.turns.length) return
  if (ref >= 180) throw Error('超出请求预算')
  const input = {
    ...context,
    engineVersion: 2,
    previous,
    title,
    text,
    threads: threadRequest(earlier),
  }
  const call = async (args, pass) => {
    const began = now()
    let result
    try {
      result = actual
        ? await liveDeepOutline(store.env, args)
        : (pass === 'first' ? cache : cache?.extra)?.result
    } catch (e) {
      console.warn('服务未返回', ref, e.name)
    }
    if (!result || (result.warning && !result.audit)) health.failures++
    const saved = pass === 'first' ? cache : cache?.extra
    const ms = actual ? now() - began : saved?.ms || 0
    if (!actual) currentDelay = Math.max(currentDelay, saved?.queued == null ? currentDelay + ms : saved.at)
    const data = {
      ref,
      sha256: digest(text),
      title,
      previous,
      at: now(),
      began,
      queued,
      ms,
      pass,
      result,
      usage: used.report().providers.deepseek,
    }
    log(pass === 'first' ? 'decisions' : 'additional', data)
    return data
  }
  const first = await call(input, 'first')
  pool.count()
  const turn = judgeTurn({
    live,
    refs,
    context,
    previous,
    result: first.result,
    shadow,
    ticket,
  })
  if (turn.stale) {
    health.withheld++
    info.action = '本次整理无可用回答 · 保留原文'
    frame()
    return
  }
  Object.assign(live, turn.extras, turn.change)
  const added = turn.outline.reduce((n, b) => n + b.points.length, 0)
  health.newPoints += added
  if (turn.change) health.published++
  else health.withheld++
  info.action = turn.change ? '按原文更新画布' : turn.relationOnly ? '沿用已公开的内容' : '本段未新增观点'
  project('answer', ref, {
    ms: first.ms,
    queued,
    started: first.began,
    added,
    reason: turn.reason,
    coverage: turn.coverage,
  })
  const gap = (actual || cache?.extra) && ref === live.records.length - 1 && pool.take(turn, live, shadow)
  if (gap) {
    health.repairs++
    const after = await call(gap.input, 'repair')
    const extra = judgeTurn({ ...gap, live, result: after.result, shadow })
    if (extra.change && ref === live.records.length - 1) {
      Object.assign(live, extra.extras, extra.change)
      health.addedRepairs++
      info.action = '补回遗漏 · ' + extra.outline[0].points[0]
      project('repair', ref, { ms: after.ms })
    }
  }
  if (turn.change) {
    scheduleReview(ref)
    scheduleRelations(ref)
  }
  console.log(
    '整理',
    ref + 1,
    now(),
    'ms',
    added,
    '条',
    previousCores,
    used.report().providers.deepseek?.tokens,
  )
  write('progress', {
    ...health,
    at: now(),
    calls: pool.report(),
    stats: surface.stats(),
  })
}
const unhint = () => {
  if (quick) {
    quick = null
    frame(true, { action: '回到当前讨论' })
  }
}
function packet({ event: e, clock, at }, cache) {
  if (!actual) currentDelay = at
  if (e.ready && start == null) start = clock || Date.now()
  if (e.ready || e.restart || e.end) {
    unhint()
    prepared = null
  }
  if (e.partial) {
    info.text = e.partial
    info.status = '临时听写'
    frame()
  }
  if (e.phrase) {
    const p = e.phrase
    if (p.action === 'prepare') {
      health.attempts++
      unhint()
      prepared = prepareFocus(graph, live, p)
    } else if (p.action === 'cancel' && p.key === prepared?.key) {
      prepared = null
      unhint()
    } else if (p.action === 'verified') {
      health.verified++
      if (p.scope === 'closed') health.closed++
      const node = focusForScreen(prepared, p, graph)
      if (node) {
        quick = { node, term: prepared.term }
        clearTimeout(quickTimer)
        if (actual) quickTimer = setTimeout(unhint, 4200)
        frame(true, { action: '再次提到 · ' + prepared.term })
      }
    }
  }
  if (e.final) {
    prepared = null
    const ref = live.records.length
    health.finals++
    const row = { text: e.final, begin: e.at, end: e.to, recorded: true }
    live.records.push(row)
    shadow.sync(
      live.records,
      live.outline.map((b) => ({ id: b.topicId, label: b.label })),
    )
    const queued = now(),
      delay = liveWait(row.text, busy)
    info = {
      ...info,
      text: row.text,
      status: '百炼定稿',
      action: '第 ' + (ref + 1) + ' 段 · 正在核对发言',
    }
    project('final', ref, {
      endpoint: Math.round(1000 * row.end),
      received: queued,
      delay,
    })
    pending = pending
      .then(async () => {
        if (actual) await sleep(Math.max(0, queued + delay - now()))
        else currentDelay = queued + delay
        busy = true
        try {
          await request(ref, queued, cache)
        } finally {
          busy = false
        }
      })
      .catch(safeError)
    return pending
  }
}
async function sample(force = false, at = now()) {
  if (grabbing) return
  grabbing = true
  try {
    const wide = atlas && (force || at - lastWide >= (at < redraw ? 160 : 700))
    if (wide) lastWide = at
    await Promise.all([surface.grab(at / 1000, [0], force), wide && atlas.grab(at / 1000, [0], force)])
    if (force || now() - (samples.at(-1)?.t || 0) > (now() < redraw ? 155 : 675)) {
      const status = await surface.fieldStatus()
      const s = {
        t: now(),
        ...status.latestPlan,
        settledFocus: status.visible?.focusId,
        visible: status.visible?.visibleIds,
      }
      samples.push(s)
      if (existsSync(out)) log('samples', s)
    }
  } finally {
    grabbing = false
  }
}
try {
  if (!actual || follow) mkdirSync(out)
  earlier = projectStage(stageView(live), shadow)
  graph = earlier.graph
  frames.push({ at: 0, graph, info: { ...info } })
  await display(frames[0])
  await sample(true, 0)
  if (follow) {
    // Repeat the timestamped audio recognizer packets only. No prior writer
    // answers, graph or cached summaries are inputs to this second run.
    const origin = Date.now()
    let offset = 0,
      base = null,
      ended = false
    const meta = () => read(join(source, 'input.json'))
    write('input', {
      ...meta(),
      finished: false,
      repeatedSpeechEvents: true,
      submitted: 0,
    })
    while (!ended && Date.now() - origin < duration * 1000 + 85000) {
      const buffer = readFileSync(join(source, 'events.ndjson'), 'utf8')
      const stop = buffer.lastIndexOf('\n') + 1
      if (stop === offset) {
        await sleep(100)
        continue
      }
      const chunk = buffer.slice(offset, stop)
      offset = stop
      for (const str of chunk.trimEnd().split('\n')) {
        const line = JSON.parse(str)
        if (base == null) base = line.wall
        const ms = origin + line.wall - base - Date.now()
        if (ms > 0) await sleep(ms)
        appendFileSync(join(out, 'events.ndjson'), str + '\n')
        packet({ ...line, clock: Date.now() })
        if (line.event.ready && !tick)
          tick = setInterval(() => {
            if (now() > 20) void sample().catch(safeError)
          }, 80)
        if (line.event.end) ended = true
      }
    }
    if (!ended || !meta().finished) throw Error('第一轮听写未完整结束')
    write('input', { ...meta(), repeatedSpeechEvents: true, submitted: 0 })
    await pending
  } else if (actual) {
    const worker = fork(new URL('listen.mjs', import.meta.url), ['--perform', source, out], { silent: false })
    await new Promise((resolve, reject) => {
      worker.on('error', reject)
      worker.on('message', (data) => {
        try {
          packet(data)
          if (data.event.ready && !tick)
            tick = setInterval(() => {
              if (now() > 20) void sample().catch(safeError)
            }, 80)
        } catch (e) {
          safeError(e)
        }
      })
      worker.on('exit', (code) => (code === 0 ? resolve() : reject(Error('听写进程未完成 ' + code))))
    })
    await pending
  } else {
    const lines = (name) =>
      readFileSync(join(source, name + '.ndjson'), 'utf8')
        .trim()
        .split('\n')
        .map(JSON.parse)
    const answers = lines('decisions')
    const extra = existsSync(join(source, 'additional.ndjson')) ? lines('additional') : []
    for (const data of lines('events')) {
      if (!data.event.final) continue
      const original = answers.find((a) => a.ref === live.records.length)
      if (original) original.extra = extra.find((x) => x.ref === original.ref && x.sha256 === original.sha256)
      if (original && original.sha256 !== digest(data.event.final)) throw Error('听写不匹配')
      await packet(data, original)
      if (live.records.length % 15 === 0) {
        await showing
        await sample(true)
      }
    }
  }
  await pendingReview
  await pendingRelations
  clearInterval(tick)
  clearTimeout(quickTimer)
  await showing
  while (grabbing) await sleep(20)
  if (actual) {
    // Preserve any tail decisions made *after* the speaker finishes.
    for (let i = 0; i < 22; i++) {
      await sleep(100)
      await sample()
    }
    await sleep(80)
    await sample(true)
  } else {
    await sleep(6100)
    await sample(true)
  }
  const result = {
    ...health,
    firstPublicMs: history.find((r) => r.branches)?.audioMs,
    stats: surface.stats(),
    overviewStats: atlas?.stats(),
    heldUntil: now(),
    maxCores: Math.max(...history.map((r) => r.cores.length)),
    calls: pool.report(),
    markers,
    usage: used.report().providers.deepseek,
    byModel: Object.fromEntries([...byModel].map(([k, m]) => [k, m.report().providers.deepseek])),
    final: history.at(-1),
  }
  write('timeline', frames)
  write('projection', history)
  write('report', result)
  write('screen', samples)
  // Bind a replay export to its exact source recording. An offline check
  // reuses saved decisions and submits no audio or text to providers.
  if (!actual) {
    const input = read(join(source, 'input.json'))
    write('input', {
      hash: input.hash,
      duration,
      finals: health.finals,
      finished:
        input.finished === true &&
        input.finals === health.finals &&
        !health.invalidMaps &&
        !health.errors.length,
      offline: true,
      submitted: 0,
    })
  }
  console.log(
    '结束',
    result.stats,
    '最高同时核心数',
    result.maxCores,
    '公开投影校验失败',
    health.invalidMaps,
    '错误',
    health.errors.length,
  )
  if (health.invalidMaps || health.errors.length) process.exitCode = 1
} finally {
  clearInterval(tick)
  clearTimeout(quickTimer)
  await Promise.all([surface.close(), atlas?.close()])
}
