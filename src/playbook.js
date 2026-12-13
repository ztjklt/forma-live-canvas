import { arrange, publishScene, kindName, cardName } from './composition.js'
import { relationCards } from './relations.js'
import { focusCards, recentFocus, focusActivity } from './emphasis.js'
import { interviewRows, possibleQuestion } from './interview.js'

// Only copy an explicit attachment onto a turn if it belongs to that
// turn alone. One recording batch may have several unrelated branches.
function manualFor(live) {
  const choices = new Map()
  if (!live?.photos || live.needsReview) return choices
  const linked = new Set()
  for (const { label } of live.outline || []) {
    const ids = sourcesFor({ label }, live)
    const requested = Object.hasOwn(live.photos, label) && !live.photos[label]?.automatic
    for (const id of ids) {
      if (linked.has(id) && (choices.has(id) || requested)) choices.set(id, null)
      else if (requested) choices.set(id, ids.length === 1 ? live.photos[label] : null)
      linked.add(id)
    }
  }
  return choices
}

export function cueList(records, live, enabled, rules, mode = 'auto', showReactions = true) {
  const outline = live?.outline || []
  const all = enabled ? focusActivity(focusCards(outline, live?.emphasis), records, rules) : []
  const recent = live && enabled ? recentFocus(outline, records, rules) : null
  const cards = arrange(
    records,
    outline,
    live?.autoArt !== false && !live?.needsReview,
    showReactions && !live?.needsReview,
    manualFor(live),
  )
  // The synthetic audio lesson has a fixed cue order. Real canvases use
  // relationships in place of single quotes and pair opposite turns.
  const relations = live ? relationCards(records, outline) : []
  const single = new Map(),
    paired = new Map()
  for (const card of relations) {
    const pos = card.indices.at(-1)
    ;(card.kind === 'debate' ? paired : single).set(pos, card)
  }
  const deck = [...(recent?.cards || []), ...all]
  const rows = mode === 'interview' ? interviewRows(records) : null
  const raw = new Map(cards.filter((c) => c.indices).map((c) => [c.indices.at(-1), c]))
  for (let id = 0; id < records.length; id++) {
    if (paired.has(id)) deck.push(paired.get(id))
    const cue = single.get(id) || raw.get(id)
    if (cue) deck.push(cue)
    if (
      rows &&
      cue?.kind !== 'pair' &&
      cue?.text &&
      id > 0 &&
      Array.from(cue.text).length <= 44 &&
      possibleQuestion(rows, id) === id - 1 &&
      !records[id - 1].partial &&
      records[id - 1].final !== false
    ) {
      deck.push({
        id: 'pair-' + id,
        kind: 'pair',
        text: rows[id].text,
        question: rows[id - 1].text,
        host: rows[id - 1].speaker,
        speaker: rows[id].speaker,
        at: rows[id].at,
        source: '原文',
        indices: [id - 1, id],
      })
    }
  }
  for (const card of cards) if (!card.indices) deck.push(card)
  return { deck, recent, all }
}

const correction =
  /更正|纠正一下|刚才.{0,12}(?:错|不准)|说错|口误|不对[，,。！!]|改成|应该是|准确地说|我收回|不是.{1,20}而是/u
const numbers =
  /[0-9０-９零〇一二两三四五六七八九十百千万亿]+(?:[.点][0-9零一二三四五六七八九]+)?(?:亿|万|千|元|分钟|小时|年|人|%|％)?/gu
export function findCorrections(records) {
  const rows = interviewRows(records)
  const issues = new Map()
  for (const r of rows) {
    if (records[r.index].partial || records[r.index].final === false || !correction.test(r.text)) continue
    // This is a review hint only. No previous statement is silently removed.
    const prior = rows.slice(Math.max(0, r.index - 3), r.index).reverse()
    const earlier = prior.find((p) => !r.speaker || !p.speaker || r.speaker === p.speaker) || prior[0]
    const note = { before: earlier?.index, after: r.index }
    if (earlier) issues.set(earlier.index, note)
    issues.set(r.index, note)
  }
  return { issues, rows }
}
export function sourcesFor(item, live) {
  if (item?.indices) return item.indices
  const ids = live?.sources?.[item?.topicLabel || item?.label]
  return Array.isArray(ids) ? ids : []
}
export function reviewFor(item, live, checks) {
  if (!item || item.kind === 'idea' || item.kind === 'poll') return null
  const fromOutline = item.source === '画布提纲' || item.kind === 'focus'
  if (live?.needsReview && fromOutline) return { reason: '原文已校对，提纲待复核' }
  const ids = sourcesFor(item, live)
  for (const i of ids)
    if (checks.issues.has(i)) return { ...checks.issues.get(i), reason: '附近出现更正，请核对原话' }
  if (live?.speech === 'whisper-speakers') {
    const index = ids.find((i) => live.records?.[i]?.speakerReview)
    if (Number.isInteger(index)) return { after: index, reason: '发言人待核对，请确认署名' }
  }
  if (fromOutline && checks.issues.size) {
    const values = [item.label, ...(item.points || []), ...(item.bars || []).map((b) => b.count)].join(' ')
    const nums = new Set(values.match(numbers) || [])
    for (const [i, issue] of checks.issues) {
      const text = checks.rows[i]?.text || ''
      if (
        (text.match(numbers) || []).some((n) => nums.has(n)) ||
        item.points?.some((p) => p.length > 2 && text.includes(p))
      )
        return { ...issue, reason: '要点可能涉及已更正内容' }
    }
  }
  return null
}

// The archive records only the exact public frame. Keep original indices and
// a non-reversible change detector on the presenter side for later review.
function fingerprint(value) {
  let n = 2166136261
  for (const c of JSON.stringify(value)) n = Math.imul(n ^ c.codePointAt(0), 16777619)
  return n >>> 0
}
export function sourceVersion(indices, records, outline) {
  return fingerprint(indices.length ? indices.map((i) => records[i] || null) : outline || [])
}
export function snapshot(scene, item, live, records, now = Date.now()) {
  const ids = sourcesFor(item, live)
  const linked = ids.length > 0 || item.source === '画布提纲' || item.kind === 'focus'
  return {
    at: now,
    scene: publishScene(scene, scene.theme),
    ids,
    version: linked ? sourceVersion(ids, records, live?.outline) : null,
  }
}
export function isOutdated(shot, records, outline) {
  return shot.version != null && shot.version !== sourceVersion(shot.ids, records, outline)
}
export function safeHistory(history) {
  if (!Array.isArray(history)) return []
  return history.flatMap((shot) => {
    const card = shot?.scene
    if (!card || !Object.hasOwn(kindName, card.kind) || !Number.isFinite(shot.at)) return []
    try {
      return [
        {
          at: shot.at,
          scene: publishScene(card, card.theme),
          ids: (shot.ids || []).filter(Number.isInteger),
          version: Number.isInteger(shot.version) ? shot.version : null,
        },
      ]
    } catch {
      return []
    }
  })
}

export const sceneModes = {
  auto: '自动编排',
  interview: '多人访谈',
  debate: '观点辩论',
  brainstorm: '头脑风暴',
  talk: '个人演讲',
}
// Preserve order within each type and keep every original cue reachable.
export function programFor(cards, mode) {
  const kinds = {
    interview: ['pair', 'question', 'quote'],
    debate: ['debate', 'contrast'],
    brainstorm: ['brainstorm', 'focus', 'points'],
    talk: ['steps', 'timeline', 'cause', 'contrast', 'bars', 'illustration', 'points'],
  }[mode]
  if (!kinds) return cards
  const rank = (c) => (kinds.includes(c.kind) ? kinds.indexOf(c.kind) : kinds.length)
  return cards.slice().sort((a, b) => rank(a) - rank(b))
}

// A saved star belongs to this version of the cue. If a correction or a
// split reuses the old index it must not silently inherit the star.
export function cueKey(cue) {
  return fingerprint([
    cue.id,
    cue.kind,
    cue.text,
    cue.label,
    cue.question,
    cue.points,
    cue.items,
    cue.speaker,
    cue.bars,
  ])
}
export function cueMatches(card, query) {
  const fold = (s) => s.normalize('NFKC').toLowerCase()
  const haystack = fold(
    [
      kindName[card.kind],
      cardName(card),
      card.label,
      card.text,
      card.speaker,
      card.at,
      card.host,
      card.question,
      card.source,
      ...(card.points || []),
      ...(card.items || []).flatMap((a) => [a.text, a.speaker, a.tag, a.at]),
      ...(card.bars || []).flatMap((a) => [a.label, String(a.count) + a.unit]),
    ].join(' '),
  )
  return fold(query)
    .trim()
    .split(/\s+/u)
    .every((t) => haystack.includes(t))
}

// A live session may mount before its first turn. Keep following the
// preferred scene until the presenter makes an explicit choice.
export function defaultPreview(deck, mode, recent) {
  if (mode !== 'auto' || (deck[0]?.kind === 'focus' && (!recent || recent.cards.length))) return 0
  return Math.max(
    0,
    deck.findLastIndex((c) => c.source === '原文'),
  )
}
