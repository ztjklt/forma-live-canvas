import { catalogue as artworks } from './inkArt.js'
import { excerptNumber } from './publicMap.js'
import { cardName, kindName, publishScene, imageFor } from './composition.js'
import { cueKey, reviewFor, sceneModes, sourcesFor } from './playbook.js'
import { brainstormCard, brainstormSources } from './brainstorm.js'

const preferences = {
  auto: [
    'debate',
    'pair',
    'focus',
    'bars',
    'steps',
    'timeline',
    'contrast',
    'cause',
    'illustration',
    'points',
  ],
  interview: ['pair', 'question', 'quote', 'illustration'],
  debate: ['debate', 'contrast', 'bars', 'cause'],
  brainstorm: ['brainstorm', 'focus', 'points', 'steps'],
  talk: ['steps', 'timeline', 'bars', 'cause', 'contrast', 'illustration', 'points'],
}
const compact = (s) => s && Array.from(s).length <= 20 && !/[\r\n]/u.test(s)
const offRecord = /不要(?:上屏|展示|公开|放图)|别(?:上屏|投屏)|请勿展示|保密|不公开|不要记录/
// Backend summaries can point several labels at the same batch. Guessing
// which one a particular turn belongs to would create a false attribution.
function linkedChapters(live) {
  const groups = new Map()
  if (!live.needsReview)
    for (const b of live.outline || []) {
      const usable = !b.from && !excerptNumber(b.label) && compact(b.label) && !offRecord.test(b.label)
      for (const id of sourcesFor({ label: b.label }, live)) {
        const prior = groups.get(id)
        groups.set(id, usable && (prior === undefined || prior === b.label) ? b.label : null)
      }
    }
  return groups
}
function wallFor(live, checks, groups) {
  const ideas = brainstormSources(live.records).filter(
    (n) =>
      groups.get(n.index) &&
      groups.get(n.index).length <= 8 &&
      !checks.issues.has(n.index) &&
      !live.records[n.index].speakerReview &&
      !/[?？]/.test(n.text) &&
      !offRecord.test(n.text) &&
      Array.from(n.text).length <= 40,
  )
  const notes = []
  for (const n of ideas) {
    if (notes.length === 4) break
    const group = groups.get(n.index)
    if (
      notes.some((note) => note.text === n.text) ||
      notes.filter((note) => note.group === group).length >= 2
    )
      continue
    notes.push({ ...n, group })
  }
  return brainstormCard('讨论中的想法', notes)
}
function titleFor(c, groups) {
  const plain = publishScene(c, 'clean', false)
  const titles = new Set(c.indices?.map((i) => groups.get(i)).filter(Boolean))
  const chapter = titles.size === 1 ? [...titles][0] : null
  const names = [
    plain.question,
    c.kind === 'brainstorm' ? plain.label : chapter,
    plain.label,
    plain.text,
  ].filter(compact)
  return names[0] || kindName[c.kind]
}
function opening(body, live, mode, groups) {
  const title = live.title?.trim()
  const label = compact(title) && !offRecord.test(title) ? title : sceneModes[mode]
  const cover = artworks.find((a) => a.src === live.cover)
  const matched =
    !cover && !live.coverSource && !live.needsReview && live.autoArt !== false && imageFor(label)
  const art = cover || artworks.find((a) => a.src === matched)
  const items = [],
    indices = new Set()
  for (let i = 0; i < body.length && items.length < 4; i++) {
    const c = body[i]
    const text = titleFor(c, groups)
    if (items.some((item) => item.text === text)) continue
    for (const id of sourcesFor(c, live)) indices.add(id)
    items.push({ text, tag: cardName(c), slide: i + 1 })
  }
  if (items.length < 2) return
  return {
    kind: 'atlas',
    id: 'atlas',
    label,
    artId: art?.id,
    source: sceneModes[mode],
    items,
    indices: [...indices],
  }
}
// Build once on request. Rank by format, then restore the original chronology.
// Never promote a private suggestion, a partial turn or an unreviewed correction.
export function storyFor(cues, live, mode, stars, checks) {
  const prefs = preferences[mode] || preferences.auto
  const candidates = [...cues]
  const groups = linkedChapters(live)
  const wall = mode === 'brainstorm' && wallFor(live, checks, groups)
  if (wall) candidates.push(wall)
  const starred = new Set(stars)
  const choices = candidates
    .flatMap((c, index) => {
      const ids = sourcesFor(c, live)
      if (
        reviewFor(c, live, checks) ||
        ids.some(
          (id) =>
            !live.records?.[id] ||
            live.records[id].partial ||
            live.records[id].final === false ||
            live.records[id].speakerReview ||
            offRecord.test(live.records?.[id]?.text),
        ) ||
        offRecord.test([c.text, c.label, ...(c.points || [])].join(' '))
      )
        return []
      const rank = prefs.indexOf(mode === 'interview' && c.answerChart ? 'pair' : c.kind)
      const order = ids.length ? Math.min(...ids) : Infinity
      const score = starred.has(cueKey(c))
        ? -3
        : c.pinned
          ? -2
          : rank >= 0
            ? rank
            : prefs.length + (c.kind === 'pair' ? 0 : c.kind === 'quote' ? 2 : 1)
      return [{ c, ids, index, order, score }]
    })
    .sort((a, b) => a.score - b.score || a.index - b.index)
  // Spread equal-priority choices over the session. When an hour of
  // questions fills the shortlist, the last answer still has a chance.
  const balanced = []
  for (let first = 0; first < choices.length;) {
    let end = first + 1
    while (end < choices.length && choices[end].score === choices[first].score) end++
    const group = choices.slice(first, end)
    if (group.length > 8) {
      const picks = new Set(Array.from({ length: 8 }, (_, i) => Math.round((i * (group.length - 1)) / 7)))
      for (const index of picks) balanced.push(group[index])
      group.forEach((x, i) => {
        if (!picks.has(i)) balanced.push(x)
      })
    } else balanced.push(...group)
    first = end
  }
  const claimed = new Set(),
    seen = new Set(),
    selected = []
  for (const x of balanced) {
    if (selected.length >= 8) break
    const { c, ids } = x
    const tag = c.kind === 'focus' ? c.label : c.text || JSON.stringify([c.label, c.items, c.points, c.bars])
    if (seen.has(tag) || ids.some((i) => claimed.has(i))) continue
    seen.add(tag)
    ids.forEach((i) => claimed.add(i))
    selected.push(x)
  }
  const body = selected.sort((a, b) => a.order - b.order || a.index - b.index).map((x) => x.c)
  const cover = opening(body, live, mode, groups)
  return cover ? [cover, ...body] : body
}
