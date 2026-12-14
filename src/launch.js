import { collect, parseNotes } from './live.js'
import { interviewRows } from './interview.js'
import { isPrivate, forecast } from './meetingGraph.js'
import { agendaTopics, literalTurn } from './topicFlow.js'
import { api, isCloud, routeDefaults, usable } from './ai.js'

export function routesFor(status, mode, preferred = {}) {
  const defaults = routeDefaults(status)
  const voice = preferred.speech || defaults.speech
  const file = preferred.fileSpeech
  const offline = status.whisper ? (status.speakers ? 'whisper-speakers' : 'whisper') : ''
  const speech =
    mode === 'text'
      ? 'local'
      : mode === 'file'
        ? file?.startsWith('whisper') && usable(status, file)
          ? file
          : offline
        : voice !== 'local' && usable(status, voice)
          ? voice
          : offline || ['aliyun', 'openai', 'gemini'].find((id) => status[id]) || ''
  const writer = preferred.writer && usable(status, preferred.writer) ? preferred.writer : defaults.writer
  return { speech, writer }
}

// Only link a topic if every point can be traced to one unambiguous
// paragraph. A paraphrase may have no exact source. Never assign the
// whole document to every topic or send it back for a single-topic retry.
export function sourceRows(outline, records) {
  const lines = records.map((r) => r.text.replace(/\s+/gu, ''))
  return Object.fromEntries(
    outline.flatMap(({ label, points }) => {
      const ids = new Set()
      for (const value of points) {
        const point = value.replace(/\s+/gu, '').replace(/…$/u, '')
        if (!point || point.length < 3) return []
        const match = lines.findIndex((t) => t.includes(point))
        if (match === -1 || lines.some((t, i) => i !== match && t.includes(point))) return []
        ids.add(match)
      }
      return ids.size ? [[label, [...ids].sort((a, b) => a - b)]] : []
    }),
  )
}
// A clock prefix such as 50:15 must not become the title "50". Speaker
// metadata belongs in the original record, outside of summary point text.
export function pastedExcerpts(records) {
  // Keep source indices on the private transcript. Excluded turns must not
  // come back as a fallback excerpt or an accidental agenda heading.
  const visible = records.flatMap((r, i) =>
    !isPrivate(r.text) && !r.partial && r.final !== false ? [i] : [],
  )
  if (visible.length !== records.length) {
    if (!visible.length) return { outline: [], sources: {} }
    const { outline, sources } = pastedExcerpts(visible.map((i) => records[i]))
    return {
      outline,
      sources: Object.fromEntries(
        Object.entries(sources).map(([name, ids]) => [name, ids.map((i) => visible[i])]),
      ),
    }
  }
  const planned = records.some(forecast)
  const enumerated = records[0] && agendaTopics(records[0].text)
  if (planned || enumerated || !records.some((r) => r.speaker || r.at)) {
    try {
      const outline = parseNotes(records.map((r) => r.text).join('\n'))
      const sources = Object.fromEntries(
        outline.map(({ label }) => [
          label,
          records.flatMap((r, i) => (r.text.split(/[：:]/u, 1)[0].trim() === label ? [i] : [])),
        ]),
      )
      return { outline, sources }
    } catch {
      /* Free-form prose has no required outline syntax. */
    }
    // A structured agenda may be followed by returns and regrouping speech.
    // Preserve the individual heading sources when rebuilding after edits.
    if (planned || enumerated || (records.length > 1 && /^.{1,6}[：:]/u.test(records[0]?.text))) {
      let state = { writer: 'excerpt', outline: [], sources: {}, records }
      for (const [index, record] of records.entries()) {
        const next = literalTurn(state, record, index)
        if (next) state = { ...state, outline: next.outline, sources: next.sources }
        else {
          const outline = collect(state.outline, record)
          const label = outline.at(-1)?.label
          if (label && outline.at(-1).from) {
            state.sources[label] = [...(state.sources[label] || []), index]
          }
          state.outline = outline
        }
      }
      if (planned || state.outline.some((b) => !b.from))
        return { outline: state.outline, sources: state.sources }
    }
  }
  const outline = records
    .flatMap(({ text }) => text.split(/(?<=[。！？；!?;])/u))
    .reduce((acc, text) => collect(acc, { text }), [])
  return { outline, sources: sourceRows(outline, records) }
}
export const textLimit = 12000
export async function textCanvas({ text, title, writer, sceneMode }, call = api) {
  const input = text.trim()
  if (!input || input.length > textLimit) throw Error(`请输入 1 至 ${textLimit} 字的原文`)
  const lines = input
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
  const records = interviewRows(lines.map((text) => ({ text }))).map(({ text, speaker, at }) => ({
    text,
    speaker,
    at,
  }))
  let outline, sources, summaryReview
  const publicLines = lines.filter((_, i) => !isPrivate(records[i].text))
  const material = publicLines.length === lines.length ? input : publicLines.join('\n')
  if (!material) throw Error('这段内容标记为不公开，请补充可展示的发言')
  if (records.filter((r) => !isPrivate(r.text)).every(forecast)) {
    outline = []
    sources = {}
  } else if (isCloud(writer)) {
    const result = await call('transcript', {
      provider: writer,
      text: material,
      title,
      ...(sceneMode ? { sceneMode } : {}),
    })
    summaryReview = result.summaryReview
    outline = result.outline
    title = title || result.title
  } else if (writer === 'qwen') {
    outline = (
      await call('outline', { provider: writer, text: material, title: title || '文字画布', previous: [] })
    ).outline
  } else {
    ;({ outline, sources } = pastedExcerpts(records))
  }
  if (!outline?.length && !records.some(forecast)) throw Error('请补充一些发言内容，或换一种整理方式')
  sources ??= sourceRows(outline, records)
  return {
    outline,
    records,
    title: title || '文字画布',
    sources,
    ...(summaryReview ? { summaryReview } : {}),
  }
}

// Local read-only handoff from a comparison report. Copy bounded text only.
// Wire data cannot select a service, attach files, start listening or enable persistence.
export function audition(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#outline=') || hash.length > 8192) return
  try {
    const { title, outline } = JSON.parse(decodeURIComponent(hash.slice(9)))
    const valid = (s, n) =>
      typeof s === 'string' && s.trim() && !/[\p{Cc}\p{Cf}]/u.test(s) && Array.from(s).length <= n
    if (!valid(title, 11) || !Array.isArray(outline) || outline.length < 1 || outline.length > 4) return
    const labels = new Set()
    const rows = []
    for (const { label, points } of outline) {
      if (
        !valid(label, 6) ||
        labels.has(label.trim()) ||
        !Array.isArray(points) ||
        !points.length ||
        points.length > 3 ||
        !points.every((p) => valid(p, 20))
      )
        return
      labels.add(label.trim())
      rows.push({ label: label.trim(), points: points.map((p) => p.trim()) })
    }
    return {
      title: title.trim(),
      subtitle: 'AI 摘要 · 待核对',
      outline: rows,
      records: [],
      saving: false,
      showcase: true,
      speech: 'local',
      writer: 'local',
      autoArt: false,
    }
  } catch {
    return
  }
}
