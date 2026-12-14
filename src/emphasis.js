// Candidates come from the visible outline. Neither transcript excerpts nor
// speaker identities need to travel to a projection window.
import { interviewRows } from './interview.js'
import { seriesFor } from './series.js'

const words = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null
const skip = new Set(
  (
    '这个 那个 那些 这些 这样 一下 这里 那里 一些 一个 两个 大家 你们 我们 他们 你我 觉得 然后 可能 需要 可以 应该 怎么 什么 就是 所以 因为 如果 还是 或者 一起 很多 还有 时候 现在 之前 之后 再次 今天 正在 实际 提到 一定 比如 没有 进行 真的 认为 我想 已经 问题 时间 我们的 目前 其实 希望 建议 讨论 选择 方案 相关 对于 但是 比较 更好 非常 确实 层面 方面 也是 这种 事情 内容 出现 对话 记录 重点 片段 发言 发言人 嘉宾 主持人 原文 其他 以上 第一个 第二个 首先 最后 看到 提出 知道 提高 增加 使用 ' +
    '同意 反对 支持 不同意 我不 我是 这是 感觉 谢谢 好的 行了 那么 当然 可能会 直接 继续 一点 重要 这样子 怎么样 下一步 下次 接下来 分钟 小时 秒钟 采访者 受访者 听不清 ' +
    '就是说 基本上 反正 总之 反过来 然后呢 比方说 刚刚 刚才 谢谢大家 太好了 太棒了 说实话 说白了 我觉得 我认为 确实是 非常好 蛮好的 ' +
    'the and you our this that for with are have yes okay ok'
  ).split(' '),
)
// Keep identifiers intact next to Chinese text. In particular, AI is an alias
// in “用AI写”, but not in OpenAI, AI2, or an identifier like ai_model.
const identifiers = /[a-z0-9_]+(?:-[a-z0-9_]+)*/gi
function normalize(value) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(identifiers, (id) => (id === 'ai' ? '人工智能' : id))
    .replace(/末班公交车?/gu, '末班车')
    .replace(/脚踏车|单车/gu, '自行车')
}
const usable = (t) =>
  /^(?:[\p{Script=Han}]{2,8}|[a-z][a-z0-9-]{1,11})$/u.test(t) &&
  !skip.has(t) &&
  !/^(?:第[一二三四五六七八九十]|[一二两三四五六七八九十]+[个次人年月天周分秒]|[嗯啊呃哦哈呵]+$)/.test(t)

function candidates(text) {
  const result = new Set()
  const add = (t) => {
    if (usable(t.normalize('NFKC').toLowerCase())) result.add(t)
  }
  const parts = words ? Array.from(words.segment(text), (p) => p.segment) : []
  // Don't put phrases made of filler words (e.g. 这个问题) back as full titles.
  const filler = parts.some((t) => skip.has(t)) && parts.every((t) => skip.has(t) || t.length === 1)
  if (!filler) add(text)
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i]
    if (!/^\p{Script=Han}+$/u.test(t)) continue
    add(t)
    if (/^[力车器馆库台站率感线图园路性]$/u.test(parts[i + 1]) && usable(t)) add(t + parts[i + 1])
  }
  for (const id of text.normalize('NFKC').match(identifiers) || []) add(id)
  // ICU can split common compounds into individual characters.
  for (const t of [
    '人工智能',
    '末班车',
    '末班公交车',
    '末班公交',
    '公交车',
    '公交',
    '票价',
    '车费',
    '电费',
    '用户体验',
    '中文识别',
    '头脑风暴',
    '自行车',
    '脚踏车',
    '单车',
    '接驳车',
    '思维导图',
    '工作台',
    '亲子关系',
    '经济压力',
    '观察力',
    '创造力',
    '时间管理',
    '实验室',
    '音乐会',
  ])
    if (text.includes(t)) add(t)
  return result
}
function ensureTerm(term, index) {
  const key = normalize(term)
  if (!index.has(key)) index.set(key, { key, count: 0, speakers: new Set() })
  return index.get(key)
}
function countTerms(records, index) {
  // Look up possible terms by first character instead of scanning the entire
  // outline for every turn in a long recording. Keep overlapping matches.
  const starts = new Map()
  for (const term of index.values()) {
    if (/^[a-z]/.test(term.key)) continue
    const first = term.key[0]
    if (!starts.has(first)) starts.set(first, [])
    starts.get(first).push(term)
  }
  for (const { text, speaker } of interviewRows(
    records.filter((r) => typeof r?.text === 'string' && !r.partial && r.final !== false),
  )) {
    const input = normalize(text)
    const hits = new Set()
    for (let i = 0; i < input.length; i++) {
      const terms = starts.get(input[i])
      if (!terms) continue
      for (const term of terms) if (input.startsWith(term.key, i)) hits.add(term)
    }
    for (const id of input.match(identifiers) || []) if (index.has(id)) hits.add(index.get(id))
    for (const term of hits) {
      term.count++
      if (speaker) term.speakers.add(speaker)
    }
  }
}
export function repeatedTopics(outline = [], records = []) {
  if (records.length < 2) return {}
  const index = new Map()
  const anchors = []
  for (const { label, points } of outline) {
    const locals = new Map()
    // A date on the x-axis is an observation key, not a repeated subject.
    // Keep dates in agenda headings and in ordinary speech eligible.
    const axis = seriesFor(points, label)?.type === 'line'
    for (const text of axis ? [label] : [label, ...points]) {
      for (const word of candidates(text)) {
        if (word !== label && /^(?:人数|人次|客流|数量|次数|金额|总数|安排|相关|方面|考虑)$/u.test(word))
          continue
        const term = ensureTerm(word, index)
        const rank = word === label ? 3 : text === label ? 2 : 1
        if (!locals.has(term.key)) locals.set(term.key, { term, word, label, rank })
      }
    }
    anchors.push(...locals.values())
  }
  if (!index.size) return {}
  countTerms(records, index)
  const active = anchors.filter(({ term }) => term.count >= 2)
  // Allocate a shared term to just one topic, favouring exact titles. This
  // keeps repeated excerpts on different pages from growing in unison.
  active.sort((a, b) => b.rank - a.rank || b.term.count - a.term.count || b.word.length - a.word.length)
  const chosen = new Map(),
    used = []
  for (const { label, word, term } of active) {
    if (chosen.has(label) || used.some((old) => overlaps(old, term.key))) continue
    const level = term.count >= 4 || (term.count >= 3 && term.speakers.size >= 2) ? 2 : 1
    chosen.set(label, { term: word, count: term.count, level })
    used.push(term.key)
  }
  return Object.fromEntries(chosen)
}

function overlaps(a, b) {
  if (/^[a-z]/.test(a) || /^[a-z]/.test(b)) return a === b
  return a.includes(b) || b.includes(a)
}

export function focusCards(outline = [], emphasis = {}, inRange = () => true) {
  return outline
    .flatMap(({ label, points, from }, index) => {
      const topic = emphasis[label]
      if (topic?.level !== 2) return []
      const key = normalize(topic.term)
      const relevant =
        normalize(label) === key
          ? points
          : points.filter((p) => {
              const text = normalize(p)
              return /^[a-z]/.test(key) ? text.match(identifiers)?.includes(key) : text.includes(key)
            })
      return [
        {
          id: 'focus-' + label,
          kind: 'focus',
          source: '讨论焦点',
          label: topic.term,
          count: topic.count,
          ...(from && (topic.term === label || from.includes(topic.term)) ? { excerpt: index + 1 } : {}),
          ...(topic.term !== label ? { topicLabel: label } : {}),
          ...(topic.pinned ? { pinned: true } : {}),
          points: relevant.filter(inRange).slice(0, 2),
        },
      ]
    })
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.count - a.count)
}

function stamp(at) {
  if (!/^\d{1,3}:(?:[0-5]\d:)?[0-5]\d$/.test(at)) return null
  return at.split(':').reduce((s, part) => s * 60 + Number(part), 0)
}

// Use transcript time so imports and reopened sessions behave exactly like
// live speech. Never assign invented minutes to untimed or unordered text.
export function recentFocus(outline, records, rules) {
  const rows = interviewRows(records.filter((r) => r?.text && !r.partial && r.final !== false))
  const times = rows.map((r) => stamp(r.at))
  const timed = times.every((t, i) => t !== null && (!i || t >= times[i - 1]))
  const start = timed ? times.findIndex((t) => times.at(-1) - t <= 600) : rows.length - 20
  if (start <= 0) return null
  const scope = timed ? '近 10 分钟' : '近 20 段'
  const recent = rows.slice(start)
  // A matching keyword does not make an older assertion current. Only
  // display approved points that are evidenced in a recent utterance.
  const literal = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s+/gu, '')
      .replace(/[。.!]+$/u, '')
  const lines = new Set(recent.flatMap(({ text }) => text.split(/(?<=[。！？!?])/u).map(literal)))
  const cards = focusCards(outline, tunedTopics(outline, recent, rules, true), (point) => {
    const key = literal(point)
    return key && lines.has(key)
  })
  return {
    scope,
    cards: focusActivity(cards, recent, rules).map((card) => ({ ...card, id: 'recent-' + card.id, scope })),
  }
}

// These edits change emphasis only. They never rewrite a quote or the outline.
export function topicRules(input) {
  if (!Array.isArray(input)) return []
  return input.flatMap((rule) => {
    if (!rule || typeof rule.label !== 'string' || !rule.label) return []
    const mode = ['pin', 'mute'].includes(rule.mode) ? rule.mode : 'auto'
    const aliases = Array.isArray(rule.aliases)
      ? [
          ...new Set(
            rule.aliases
              .filter((a) => typeof a === 'string')
              .map((a) => a.trim())
              .filter((a) => a.length >= 2 && a.length <= 16),
          ),
        ].slice(0, 6)
      : []
    return mode === 'auto' && !aliases.length ? [] : [{ label: rule.label, mode, aliases }]
  })
}

export function tunedTopics(outline, records, rules, recent = false) {
  const normal = repeatedTopics(outline, records)
  const edits = topicRules(rules)
  if (!edits.length) return normal
  const titles = new Set(outline.map((t) => t.label))
  const rows = interviewRows(records.filter((r) => r?.text && !r.partial && r.final !== false)).map((r) => {
    const text = normalize(r.text)
    return { ...r, text, keys: new Set(text.match(identifiers) || []) }
  })
  const changed = new Map(Object.entries(normal))
  for (const { label, mode, aliases } of edits) {
    if (!titles.has(label)) continue
    if (mode === 'mute') {
      changed.delete(label)
      continue
    }
    const pin = mode === 'pin' && !recent
    if (!aliases.length && !pin) continue
    const words = [label, ...aliases].map(normalize)
    const hits = rows.filter(({ keys, text }) =>
      words.some((word) => (/^[a-z0-9_-]+$/.test(word) ? keys.has(word) : text.includes(word))),
    )
    const count = hits.length
    const group = new Set(hits.map((r) => r.speaker).filter(Boolean)).size
    if (pin || count >= 2)
      changed.set(label, {
        term: label,
        count,
        level: pin || count >= 4 || (count >= 3 && group > 1) ? 2 : 1,
        ...(pin ? { pinned: true } : {}),
      })
    else changed.delete(label)
  }
  return Object.fromEntries(changed)
}

// One hit per final turn, including objections. A recent window is partitioned
// independently. Only aggregate counts may travel to the audience.
export function focusActivity(cards, records, rules) {
  if (!cards.some((c) => !c.pinned)) return cards
  const edits = topicRules(rules)
  const rows = interviewRows(records.filter((r) => r?.text && !r.partial && r.final !== false)).map(
    ({ text }) => {
      const line = normalize(text)
      return { line, keys: new Set(line.match(identifiers) || []) }
    },
  )
  if (rows.length < 2) return cards
  return cards.map((c) => {
    if (c.pinned) return c
    const aliases = edits.find((r) => r.label === c.label)?.aliases || []
    const words = [c.label, ...aliases].map(normalize)
    const bins = Array(Math.min(16, rows.length)).fill(0)
    let total = 0
    rows.forEach(({ line, keys }, i) => {
      if (!words.some((word) => (/^[a-z0-9_-]+$/.test(word) ? keys.has(word) : line.includes(word)))) return
      bins[Math.floor((i * bins.length) / rows.length)]++
      total++
    })
    return total === c.count ? { ...c, bins } : c
  })
}
