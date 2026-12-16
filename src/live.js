import { reportSource, reportMarkdown } from './ai.js'
import { branches, createMap, coverFor } from './model.js'
import { seriesFor } from './series.js'
import { symbolFor } from './visuals.js'
import { overviewNodes } from './overview.js'

// Persistent slot IDs let a speaker keep a branch in focus during a rewrite.
const slideTextLimits = { heading: 6, point: 20 }
export const fieldTextLimits = Object.freeze({ heading: 12, point: 40 })
export function normalizeOutline(raw, limit = 4, maxPoints = 2, headings = false, limits = slideTextLimits) {
  const short = (text, n) =>
    typeof text === 'string' ? Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, n).join('') : ''
  if (!Array.isArray(raw)) return []
  return raw
    .map((b) => ({
      label: short(b?.label, limits.heading),
      points: Array.isArray(b?.points)
        ? [...new Set(b.points.map((p) => short(p, limits.point)).filter(Boolean))].slice(0, maxPoints)
        : [],
    }))
    .filter((b) => b.label && (headings || b.points.length))
    .slice(0, limit)
}

export function parseNotes(text, previous = [], headings = false, limits = slideTextLimits) {
  const entries = previous.map((b) => ({ ...b, points: [...b.points] }))
  for (const row of text
    .split(/\n/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    const parts = row.match(/^([^：:]+)[：:](.*)$/u)
    if (!parts || Array.from(parts[1].trim()).length > limits.heading)
      throw Error('每行写一个话题，标题最多 ' + limits.heading + ' 字，例如「现场体验：先看全景；再聚焦分支」')
    const label = parts[1].trim()
    const value = parts[2]
      .split(/[；;]/)
      .map((t) => t.trim())
      .filter(Boolean)
    const same = entries.find((e) => e.label === label)
    const points = [...new Set([...(same?.points || []), ...value])]
    if (
      !label ||
      (!headings && !points.length) ||
      points.length > 6 ||
      points.some((p) => Array.from(p).length > limits.point)
    )
      throw Error('每个话题放 1–6 个要点，每个要点最多 ' + limits.point + ' 字')
    if (same) same.points = points
    else entries.push({ label, points })
  }
  if (entries.length > 80) throw Error('本场最多 80 个话题，请另存后继续')
  return normalizeOutline(entries, 80, 6, headings, limits)
}
export const asNotes = (outline) => outline.map((b) => b.label + '：' + b.points.join('；')).join('\n')

// A duration can be drawn in a common scale while keeping the original words on screen.
const durations = { 小时: 3600, 分钟: 60, 秒: 1 }
function numeral(raw) {
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw)
  const digit = (s) => '零一二三四五六七八九'.indexOf(s.replace('两', '二'))
  const m = raw.match(/^([一二两三四五六七八九]?)十([一二三四五六七八九]?)$/)
  if (m) return 10 * (m[1] ? digit(m[1]) : 1) + (m[2] ? digit(m[2]) : 0)
  return raw.length === 1 ? digit(raw) : -1
}

// Convert only explicit durations, using the smaller of the two original
// units as the common bar scale. Keep the spoken amounts for the caption.
export function durationPair(first, second) {
  const factorA = durations[first.unit],
    factorB = durations[second.unit]
  if (!factorA || !factorB) return null
  const unit = factorA < factorB ? first.unit : second.unit
  const a = (numeral(String(first.count)) * factorA) / durations[unit]
  const b = (numeral(String(second.count)) * factorB) / durations[unit]
  if (!Number.isFinite(a + b) || Math.min(a, b) < 0) return null
  return { a: Math.round(a * 100) / 100, b: Math.round(b * 100) / 100, unit }
}

export function timeComparison(text) {
  const paired = text.replace(/(小时|分钟|秒)[。；;]\s*(?=这次|现在|如今|后来|目前)/gu, '$1，')
  for (const line of paired.split(/[。！？!?；;\n]/u)) {
    // Keep only explicit before/after pairs. Ranges, estimates and corrections need human review.
    if (
      /不|没|大约|可能|差不多|至少|左右|超过|假如|如果|预计|大概|将近|不到|约|将来|多于|少于|最多|至多|并非|无法|得要|[~～—-]|[到至]\d/.test(
        line,
      )
    )
      continue
    const amounts = [...line.matchAll(/([\d.零一二两三四五六七八九十百千万几多半]+)\s*(小时|分钟|秒)/gu)]
    if (amounts.length !== 2 || amounts.some((m) => numeral(m[1]) <= 0 || m[1].length > 6)) continue
    const [a, b] = amounts
    const first = line.slice(0, a.index).match(/(以前|原来|过去|之前|上次|原先|最初)[^\n]{0,18}$/)
    const last = line.slice(a.index + a[0].length, b.index).match(/(现在|这次|如今|后来|目前)[^\n]{0,12}$/)
    if (!first || !last || /半|多|几|[到至][零一二两三四五六七八九十]/.test(line)) continue
    return [first[1] + ' ' + a[1] + a[2], last[1] + ' ' + b[1] + b[2]]
  }
  return null
}

// For imported audio keep the question and its answer together when a new turn begins.
export function startsTurn(records, incoming) {
  const n = records.reduce((sum, r) => sum + r.text.length, 0)
  const lead = records[0]?.speaker
  return (
    n >= 145 ||
    records.length >= 9 ||
    (n >= 68 && !!lead && incoming.speaker === lead && records.at(-1).speaker !== lead)
  )
}

export function metricsFor(points) {
  if (points.length !== 2) return null
  if (
    points.some((t) =>
      /约|可能|至少|至多|最多|估计|大概|预计|将近|超过|不足|多于|少于|高于|低于|不|没|更正|左右|[~～]/.test(
        t,
      ),
    )
  )
    return null
  const metrics = points.map((t) =>
    t.match(
      /^([^0-9+-]{1,6}?)\s*(\d{1,6}(?:\.\d{1,2})?|[零一二两三四五六七八九十]{1,3})\s*(分钟|小时|秒|天|%|％|元|万元|美元|人|公里|千米|米|次|个|件)$/u,
    ),
  )
  if (metrics.some((m) => !m || !m[1].trim() || m[1].trim().length > 5 || numeral(m[2]) < 0)) return null
  if (
    metrics[0][1].trim() === metrics[1][1].trim() ||
    (metrics[0][3] !== metrics[1][3] && !metrics.every((m) => durations[m[3]]))
  )
    return null
  const values = metrics.map((m) => numeral(m[2]) * (durations[m[3]] || 1))
  const max = Math.max(...values)
  if (!max || metrics.some((m, i) => /[%％]/.test(m[3]) && values[i] > 100)) return null
  return metrics.map((m, i) => ({
    label: m[1].trim(),
    count: m[2],
    unit: m[3],
    width: (100 * values[i]) / max,
  }))
}

// A single chart decision for the map, artwork picker and speaker's desk.
// A pair may have a trailing note on a map, but the note must remain visible.
export function chartFor(points, label = '') {
  if (
    !points?.length ||
    /[?？]|暂定|假设|计划|目标|更正|纠正|说错|改口|并未|错误|未定|待定|保密|不要上屏|不公开|别上屏|不对|口误|如果|可能|将来|预计|约|至少|至多|估计|待核|有误|其实|并非|没到|取消|下降了|上升了/.test(
      [label, ...points].join('\n'),
    )
  )
    return null
  const series = seriesFor(points, label)
  if (series) return { series, metrics: null }
  if (
    points
      .slice(2)
      .some((p) => /\d|[%％]|[零一二两三四五六七八九十百千万](?:人|元|次|分钟|秒|小时|天|件|个)/u.test(p))
  )
    return null
  const pair =
    points.length === 1
      ? points[0]
          .replace(/[。；;]$/u, '')
          .split(/[，,、；;。\n]/u)
          .map((p) => p.trim())
      : points.slice(0, 2)
  const metrics = metricsFor(pair)
  return metrics ? { series: null, metrics } : null
}

// A complete, explicitly titled list of observations can go straight to a chart.
// Never extract a subset of a turn containing corrections, conditions or other comments.
export function chartTurn(text) {
  const parts = text.trim().match(/^([\p{Script=Han}]{2,6})[，,:：]\s*(.+)$/su)
  if (!parts) return null
  const [, label, list] = parts
  const points = list
    .replace(/[。；;]$/u, '')
    .split(/[，,、；;。\n]+/u)
    .map((s) => s.trim())
  if (points.length < 3 || points.some((p) => p.length > 20) || !seriesFor(points, label)) return null
  return { label, points }
}

export function liveMap(session, positions = {}, layout = 'landscape') {
  const base = createMap()
  const nodes = [
    {
      ...base[0],
      label: session.title,
      desc:
        session.subtitle ||
        (session.title === '现场记录'
          ? session.outline.length
            ? '讨论全景'
            : '等待第一段发言'
          : '现场记录'),
      image: coverFor(session),
      abstract: !coverFor(session),
    },
  ]
  if (session.overview && session.outline.length)
    return overviewNodes(session, nodes[0], positions, layout === 'portrait')
  const start = (session.page || 0) * 4
  session.outline.slice(start, start + 4).forEach(({ label, points }, i) => {
    const group = branches[i],
      slot = base.find((n) => n.id === group)
    const side = Math.sign(slot.x)
    const symbol = symbolFor(label, group)
    const emphasis = Object.hasOwn(session.emphasis || {}, label) ? session.emphasis[label] : undefined
    // An excerpt placeholder can use the recurring term for display. The
    // original title stays intact as the key for edits, pictures and sources.
    const placeholder = /^(片段|原文片段|记录)\s*\d+$/.test(label) || /·\d+$/.test(label)
    const decision = (session.structure?.decisions || session.decisions)?.includes(start + i)
    const tier = decision ? 2 : emphasis?.level
    const w = tier === 2 ? 206 : tier === 1 ? 190 : Math.max(151, 62 + label.length * 19)
    nodes.push({
      ...slot,
      label,
      headline: emphasis && placeholder ? emphasis.term : label,
      ...(decision ? { note: '有会议决定', decision: true } : {}),
      symbol,
      w,
      h: tier === 2 ? 101 : tier === 1 ? 79 : slot.h,
      emphasis,
      x: side * 276,
    })
    const photo = session.photos?.[label]
    const { series, metrics } = chartFor(points, label) || {}
    const anchor = photo?.anchor && !series && !metrics ? points.indexOf(photo.anchor) : -1
    const addPicture = () =>
      nodes.push({
        id: group + '-photo',
        group,
        kind: 'photo',
        label: photo.caption || label,
        image: photo.src,
        w: 214,
        h: 136,
        x: side * 515,
        y: slot.y,
      })
    if (photo && anchor < 0) addPicture()
    if (series || metrics) {
      nodes.push({
        id: group + '-0',
        group,
        kind: 'chart',
        series,
        metrics,
        label: series || label.endsWith('对比') ? label : label + '对比',
        w: series ? 236 : 226,
        h: series ? 158 : 150,
        x: side * 515,
        y: slot.y,
      })
    }
    const cite = session.citations?.[label]
    points.forEach((p, k) => {
      if (series || (metrics && k < 2)) return
      const quote = cite?.point === k
      const reaction = session.reactions?.[label]
      const mood = reaction?.point === k ? reaction.mood : null
      nodes.push({
        id: group + '-' + k,
        group,
        kind: quote ? 'quote' : 'text',
        label: p,
        citation: quote ? cite : null,
        mood,
        w: quote || mood ? 236 : 214,
        h: quote ? 136 : mood ? (p.length > 16 ? 98 : 82) : p.length > 10 ? 72 : 54,
        x: side * 515,
        y: slot.y + (k ? 54 : -54),
      })
      if (k === anchor) addPicture()
    })
  })
  const hubs = nodes.filter((n) => n.kind === 'branch')
  for (const b of hubs) {
    const children = nodes.filter((n) => n.group === b.id && n.id !== b.id)
    const h = children.reduce((h, n) => h + n.h + 22, 0) - 22
    const dir = Math.sign(b.y)
    // Center an unpaired column so two opposing arguments sit at eye level.
    const paired = hubs.some((other) => other !== b && Math.sign(other.x) === Math.sign(b.x))
    b.y = paired ? dir * Math.max(Math.abs(b.y), h / 2 + 20) : 0
    let y = b.y - h / 2
    for (const n of children) {
      n.y = y + n.h / 2
      y += n.h + 22
    }
  }
  for (const n of nodes) if (n.group !== 'root') n.symbol = nodes.find((m) => m.id === n.group).symbol
  return nodes.map((n) => ({ ...n, ...positions[n.id] }))
}
export function liveMarkdown(session) {
  const lines = ['# ' + session.title, '']
  if (session.subtitle) lines.push(session.subtitle, '')
  if (session.aiReport) {
    const { stamp, rows } = reportSource(session)
    if (stamp === session.aiReport.stamp)
      lines.push(
        reportMarkdown(session.aiReport, rows, session.title)
          .replace(/^# [^\n]+/, '## AI 纪要')
          .replace(/^## (?!AI 纪要)/gm, '### '),
        '',
      )
  }
  const links = session.structure?.links || []
  if (links.length) {
    lines.push('## 议题关联', '')
    for (const link of links)
      lines.push(
        '- ' +
          link.concept +
          ' · ' +
          link.relation +
          ' · ' +
          link.children.map((i) => session.outline[i].label).join('、') +
          '（第 ' +
          (link.ref + 1) +
          ' 段）',
      )
    lines.push('')
  }
  const groups = session.structure?.groups || []
  if (groups.length) {
    lines.push('## 议题分组', '')
    for (const g of groups)
      lines.push('- ' + g.label + ' · ' + g.children.map((i) => session.outline[i].label).join('、'))
    lines.push('')
  }
  for (const b of session.outline) lines.push('## ' + b.label, '', ...b.points.map((p) => '- ' + p), '')
  if (session.records?.length)
    lines.push(
      '## 输入记录',
      '',
      ...session.records.map((r) => [r.at, r.speaker, r.text].filter(Boolean).join('　') + '\n'),
    )
  if (session.reviews?.length)
    lines.push(
      '## 本机长段复听稿',
      '',
      ...session.reviews.map((r) => r.at + ' – ' + r.to + '　' + r.text + '\n'),
    )
  const sources = [session.coverSource, ...Object.values(session.photos || {})].filter((m) => m?.source)
  if (sources.length)
    lines.push(
      '## 配图来源',
      '',
      ...sources.map((m) => '- ' + m.title + ' · ' + m.license + ' · ' + m.source),
    )
  return lines.join('\n')
}

// Local capture uses excerpts only. The complete original stays in the record.
export function collect(outline, record) {
  const next = outline.map((b) => ({ ...b, points: [...b.points] }))
  const part = record.text
    .split(/[。！!；;\n]|(?<!\d)[，,]|[，,](?!\d{3}(?!\d))|(?<=[？?])/u)
    .map((x) => x.trim())
    .filter(Boolean)
    .sort((a, b) => Math.min(20, b.length) - Math.min(20, a.length))[0]
  if (!part) return next
  // A spoken lead-in can push the last digits or unit past the title limit.
  // Keep the entire claim when removing just that lead-in makes it fit.
  let excerpt = part
  if (Array.from(part).length > slideTextLimits.point) {
    const direct = part.replace(/^(?:再说说|再来看看|我们来看一下|我们再看看|接下来讲讲)/u, '')
    if (Array.from(direct).length <= slideTextLimits.point) excerpt = direct
    else {
      const head = Array.from(part).slice(0, slideTextLimits.point - 1).join('')
      const rest = part.slice(head.length)
      const cut = /^\s*[\d０-９,，.．%％万亿千百元人个座席年月日天时分秒米公斤吨件台张]/u.test(rest)
        ? head.replace(/[+＋−-]?[\d０-９][\d０-９,，.．]*\s*$/u, '').trimEnd()
        : head
      if (!cut) return next
      excerpt = cut + '…'
    }
  }
  const name = record.speaker || '记录'
  let last = next.at(-1)
  if (!last || last.from !== name || last.points.length >= 3) {
    if (next.length >= 80) return next
    const serial = next.length + 1
    const label = name === '记录' ? '片段 ' + serial : name.slice(0, 4) + '·' + serial
    next.push({ label: label.slice(-6), from: name, points: [excerpt] })
  } else if (!last.points.includes(excerpt)) last.points.push(excerpt)
  return next
}
