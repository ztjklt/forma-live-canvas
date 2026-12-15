// Build the offline comparison from two *recorded* public versions of the same
// audio. No provisional captions, evidence ranges or private diagnostics leave
// the run directories. The previous film can remain in its original folder.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { reviewPanel } from './review-panel.mjs'

const [oldDir, newDir, root, observations, priorSite, audit, annotations, revisionFile] = process.argv.slice(2)
if (!root) throw Error('需要提供上一版日志目录、新版日志目录和新版预览目录')
const output = resolve(root)
const oldSite = priorSite
  ? resolve(priorSite)
  : fileURLToPath(new URL('../../previews/多核心实演/', import.meta.url))
const local = (...names) =>
  relative(output, join(...names))
    .split(sep)
    .map(encodeURIComponent)
    .join('/')
const short = (text) => (typeof text === 'string' ? text.trim().slice(0, 64) : '')

function recorded(dir) {
  const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
  const input = read('input')
  assert.ok(input.finished && !input.offline && input.hash && input.duration > 0, '需要已完成录音的输入记录')
  const graphs = read('timeline').filter((row) => row.graph)
  const changes = read('projection')
  assert.ok(graphs.length && changes.length, '缺少已发布的画布版本')
  const states = []
  const marks = []
  // A temporary focus hint can repaint a revision. Do not push the actual
  // arrival of the underlying facts back to the last such repaint.
  const byVersion = new Map()
  for (const row of changes) {
    if (row.changed && !byVersion.has(row.revision)) byVersion.set(row.revision, row)
  }
  const visited = new Set()
  let prior, bestReview
  for (const frame of graphs) {
    const g = frame.graph
    if (prior?.revision === g.revision) continue
    const event = byVersion.get(g.revision)
    const at = (event?.audioMs ?? frame.at) / 1000
    assert.ok(Number.isFinite(at) && at >= (prior?.at ?? 0), '画布版本时间不连续')
    const regions = g.branches
    const cores = regions.filter((b) => b.core)
    const count = regions.length
    const counts = regions.map((b) => b.groups.reduce((n, g) => n + g.items.length, 0))
    const points = counts.reduce((total, n) => total + n, 0)
    const singletons = counts.filter((n) => n === 1).length
    const sections = regions.reduce((n, b) => n + b.groups.length, 0)
    const links = g.links.filter((e) => e.kind !== 'reference').length
    const owner = new Map()
    for (const b of regions) {
      owner.set(b.id, b.id)
      for (const group of b.groups) {
        owner.set(group.id, b.id)
        for (const p of group.items) owner.set(p.id, b.id)
      }
    }
    const cross = g.links.filter(
      (e) =>
        e.kind !== 'reference' &&
        owner.has(e.from) &&
        owner.has(e.to) &&
        owner.get(e.from) !== owner.get(e.to),
    ).length
    const names = cores.map((b) => short(b.label))
    if (event) {
      assert.equal(event.branches, count, '投影与公开快照的分区计数不同')
      assert.equal(event.semantic, links, '投影与公开快照的关系计数不同')
      assert.equal(event.cores.length, names.length, '投影与公开快照的核心计数不同')
    }
    const current = regions.find(
      (b) =>
        b.id === g.activeId ||
        b.groups.some((group) => group.id === g.activeId || group.items.some((p) => p.id === g.activeId)),
    )
    const active = short(current?.label)
    const row = { at, values: [count, names.length, links, points, singletons, cross], cores: names, active }
    if (
      !states.length ||
      JSON.stringify(states.at(-1).values) !== JSON.stringify(row.values) ||
      states.at(-1).active !== active ||
      states.at(-1).cores.join('|') !== names.join('|')
    )
      states.push(row)
    const bookmark = (type, title, detail, weight) => {
      if (!type || visited.has(type)) return
      visited.add(type)
      marks.push({ type, at, title, detail: short(detail), weight })
    }
    if (points) bookmark('opening', '第一组要点', active, 40)
    const grouped = regions.find((b) => (b.collection || b.arc) && b.groups.length > 1)
    if (grouped) bookmark('group', '同一话题归组', grouped.label, 75)
    if (names.length) bookmark('one', '首个核心', names[0], 95)
    if (names.length >= 2) bookmark('many', '多个核心并存', names.join(' · '), 110)
    if (names.length >= 3) bookmark('three', names.length + ' 个核心并存', names.join(' · '), 68)
    const bridge = g.bridge
    if (bridge && bridge.from !== bridge.to) {
      const ends = [bridge.from, bridge.to]
        .map((id) => regions.find((b) => b.id === id)?.label)
        .filter(Boolean)
      if (ends.length === 2)
        bookmark('bridge', '跨区' + (short(bridge.label) || '联系'), ends.join(' · '), 102)
    }
    if (prior && count < prior.regions && points >= prior.points)
      bookmark('regroup', '重整原有分区', prior.regions + ' 区 → ' + count + ' 区', 85)
    if (
      prior &&
      prior.active !== g.activeId &&
      current &&
      (current.revisit || (current.collection && current.id === g.activeId && prior.ids.has(current.id)))
    )
      bookmark('back', '回到已有话题', active, 72)
    if (event?.kind === 'review' && prior && event.arrangement) {
      const change = prior.regions - count
      if (!bestReview || change > bestReview.change) {
        bestReview = {
          change,
          mark: {
            at,
            title: '全局复核与重组',
            type: 'review',
            weight: 92,
            detail: change
              ? prior.regions + ' 区 → ' + count + ' 区'
              : sections + ' 个小节归入 ' + count + ' 区',
          },
        }
      }
    }
    if (event?.cards?.length) bookmark('resource', '补充资料', event.cards[0].name, 53)
    if (event?.fresh?.length)
      bookmark('relation', '首次标明' + short(event.fresh[0].label) + '关系', active, 37)
    prior = {
      revision: g.revision,
      at,
      regions: count,
      points,
      names,
      active: g.activeId,
      ids: new Set(regions.map((r) => r.id)),
    }
  }
  if (bestReview) marks.push(bestReview.mark)
  assert.ok(states.length, '无公开分区数据')
  return {
    hash: input.hash,
    title: short(graphs[0].graph.title),
    duration: input.duration,
    repeated: !!input.repeatedSpeechEvents,
    states,
    marks,
    firstMany: states.find((s) => s.cores.length >= 2)?.at ?? null,
  }
}

const before = recorded(oldDir)
const after = recorded(newDir)
assert.equal(before.hash, after.hash, '两轮录音指纹不同，无法同刻对照')
assert.ok(Math.abs(before.duration - after.duration) < 0.25, '两轮原声长度不符')
const duration = after.duration
const end = Math.max(duration, after.states.at(-1).at, before.states.at(-1).at)
// Prefer actual structural changes. Keep the previous version's first
// multi-core event available even if the two versions evolved out of sync.
const candidates = [...after.marks]
// Optional human observations belong only to the exported player. They
// cannot affect the recordings, model prompts, measured states or layout.
const notes = observations ? JSON.parse(readFileSync(observations, 'utf8')) : []
for (const [i, note] of notes.entries()) {
  assert(
    Number.isFinite(note.at) &&
      Number.isFinite(note.until) &&
      note.at >= 0 &&
      note.at < note.until &&
      note.until <= end,
  )
  assert(short(note.title) && short(note.text))
  const adjacent = candidates.find((c) => Math.abs(c.at - note.at) <= 1.5)
  if (adjacent) {
    adjacent.detail = '复盘 · ' + short(note.title)
    adjacent.weight = Math.max(91, adjacent.weight)
  } else
    candidates.push({
      type: 'note-' + i,
      title: '复盘 · ' + short(note.title),
      detail: short(note.text),
      weight: 88,
      at: note.at,
    })
}
if (before.firstMany != null && Math.abs((after.firstMany ?? -20) - before.firstMany) > 2)
  candidates.push({
    type: 'previous',
    at: before.firstMany,
    title: '上一版首次多核心',
    detail: before.states.find((s) => s.at === before.firstMany).cores.join(' · '),
    weight: 86,
  })
const chapters = [{ at: 0, title: '原声开始', detail: '从头播放', type: 'start' }]
for (const mark of candidates.sort((a, b) => b.weight - a.weight)) {
  if (chapters.length >= 8) break
  if (chapters.every((m) => Math.abs(m.at - mark.at) > (mark.weight >= 85 ? 1.5 : 12))) chapters.push(mark)
}
// Cover long stretches that have no promotions by including the actual focus
// change nearest the centre of the largest uncovered gap.
while (chapters.length < 8) {
  const anchors = chapters
    .map((s) => s.at)
    .concat(end)
    .sort((a, b) => a - b)
  const gaps = anchors
    .slice(1)
    .map((at, i) => [at - anchors[i], (at + anchors[i]) / 2])
    .sort((a, b) => b[0] - a[0])
  const row = gaps
    .filter(([gap]) => gap > 50)
    .map(
      ([gap, mid]) =>
        after.states
          .filter((r) => r.active && Math.abs(r.at - mid) < gap / 3)
          .sort((a, b) => Math.abs(a.at - mid) - Math.abs(b.at - mid))[0],
    )
    .find(Boolean)
  if (!row) break
  chapters.push({ at: row.at, title: '话题展开', detail: row.active, type: 'focus' })
}
chapters.sort((a, b) => a.at - b.at)
if (end - chapters.at(-1).at > 20) {
  const last = Math.max(after.states.at(-1).at, before.states.at(-1).at)
  chapters.push({
    at: Math.max(last, end - 6),
    title: '片尾对照',
    type: 'ending',
    detail:
      '新版 ' + after.states.at(-1).values[0] + ' 区 · 上一版 ' + before.states.at(-1).values[0] + ' 区',
  })
}
const stripped = (run) => ({ states: run.states, firstMany: run.firstMany, repeated: run.repeated })
const film = '画布与听写实录.mp4'
const paths = [
  local(output, film),
  local(output, '纯大屏实录.mp4'),
  local(output, '并排对照.mp4'),
  priorSite ? local(oldSite, film) : local(oldSite, '调整后', film),
]
const maps = [local(output, '可交互画布.html'), local(oldSite, '可交互画布.html')]
if (revisionFile) {
  assert.ok(existsSync(join(output, '修订版离线复算.html')))
  maps.push(local(output, '修订版离线复算.html'))
}
const atlasRecorded = existsSync(join(output, '全图现场实录.mp4'))
if (atlasRecorded) {
  paths.push(local(output, '全图现场实录.mp4'))
  if (existsSync(join(output, '全图并排对照.mp4'))) paths.push(local(output, '全图并排对照.mp4'))
} else if (existsSync(join(output, '全图演变回放.mp4'))) paths.push(local(output, '全图演变回放.mp4'))
const data = {
  proposals: reviewPanel(newDir, audit, annotations, revisionFile),
  atlasRecorded,
  bothRecorded: Boolean(atlasRecorded && priorSite && existsSync(join(oldSite, '全图现场实录.mp4'))),
  title: after.title,
  duration,
  end,
  paths,
  maps,
  notes,
  chapters: chapters.map(({ weight, ...mark }) => mark),
  versions: [stripped(after), stripped(before)],
}
// Use an actual still from the selected recording, never an invented cover.
if (existsSync(join(output, film))) {
  const feature =
    (atlasRecorded && after.marks.find((m) => m.type === 'bridge')) ||
    after.marks.find((m) => m.type === 'many') ||
    after.marks.find((m) => m.type === 'bridge') ||
    after.marks.find((m) => m.type === 'group')
  const at = Math.max(0, Math.min(duration - 0.3, (feature?.at ?? duration / 2) + 4.2))
  try {
    const img = execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-ss',
      String(at),
      '-i',
      join(output, film),
      '-frames:v',
      '1',
      '-vf',
      'scale=1420:-2',
      '-q:v',
      '3',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      '-',
    ])
    if (img.length) data.poster = { at, image: 'data:image/jpeg;base64,' + img.toString('base64') }
  } catch {
    console.warn('未读取到封面，保留原片首帧')
  }
}
const template = readFileSync(new URL('./compare-film.html', import.meta.url), 'utf8')
mkdirSync(output, { recursive: true })
writeFileSync(
  join(output, '从这里看.html'),
  template.replace('<!--DATA-->', () => JSON.stringify(data).replaceAll('<', '\\u003c')),
)
console.log(
  '已生成',
  join(output, '从这里看.html'),
  chapters.length,
  '个章节，原声',
  duration.toFixed(3),
  '秒',
)
console.log('首次同时出现多个核心（秒）', { 新版: after.firstMany, 上一版: before.firstMany })
