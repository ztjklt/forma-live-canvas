import { lakeAsset, rootAsset, coverFor } from './model.js'
import { catalogue as artworks } from './inkArt.js'
import { chartFor } from './live.js'
import { tunedTopics } from './emphasis.js'
import { topicStructure } from './topicFlow.js'
import { reactionsFor, allowDecoration, gestureIsAction } from './visuals.js'
import { searchCandidates } from './assetSearch.js'
import { denied, planArtwork } from './artPlan.js'

// Search local assets before considering a new illustration.
export const houseArt = [
  ...artworks,
  {
    src: '/art/celebrate.gif',
    caption: '夺冠时刻',
    tags: ['夺冠', '赢得', '拿下', '获得', '冠军', '金牌', '摘得', '捧起', '奖杯', '一等奖', '荣获'],
    minimum: 2,
    celebration: true,
  },
  {
    src: lakeAsset,
    caption: '落日、群山与小舟',
    tags: ['夕阳', '落日', '群山', '山脉', '小舟', '轻舟', '小船', '湖面', '湖水', '湖泊'],
    minimum: 2,
  },
  {
    src: rootAsset,
    caption: '古典雕塑与数字艺术',
    tags: ['古典雕塑', '石膏像', '数字艺术', '大理石', '雕塑', '像素'],
    minimum: 2,
  },
]
export const tagsFor = (text) =>
  [
    ...new Set(
      text
        .toLowerCase()
        .split(/[，、,；;\s_]+/u)
        .filter((w) => w.length >= 2 && w.length <= 20),
    ),
  ].slice(0, 10)
const literal = (t) =>
  t
    .trim()
    .replace(/[,，]/g, '，')
    .replace(/[。.]$/, '')
    .replace(/\s+/gu, '')
const sourceBatch = (s, label) =>
  Array.isArray(s.sources?.[label])
    ? s.sources[label].map((i) => s.records?.[i]).filter((r) => r && !r.partial && r.final !== false)
    : []
// Do not decorate a batch in progress even if an outline already exists.
function pendingBatch(s, label) {
  const ids = s.sources?.[label]
  return Array.isArray(ids) && ids.some((i) => s.records?.[i]?.partial || s.records?.[i]?.final === false)
}
function quoteOf(b, records) {
  for (const [point, value] of b.points.entries()) {
    if (value.length < 12 || /[?？…]/.test(value)) continue
    const matches = records.filter((r) => literal(r.text) === literal(value))
    if (matches.length === 1) {
      const r = matches[0]
      return { point, name: r.speaker || '发言', time: r.at }
    }
  }
}

// Only visible clues may justify an image. Nearby source words can reinforce
// a matching subject, but cannot introduce a new subject to the projector.
export const artCandidates = (input) => searchCandidates(houseArt, input)

export function matchPhotos(s, emphasis = {}, reactions = {}, localHits = new Set()) {
  const selected = Object.fromEntries(Object.entries(s.photos || {}).filter(([, p]) => !p?.automatic))
  if (s.autoArt === false || s.needsReview) return selected
  const chosen = new Set([coverFor(s), ...Object.values(selected).map((p) => p?.src)])
  const matches = []
  for (const { label, points, topicId } of s.outline) {
    if (Object.hasOwn(selected, label) || pendingBatch(s, label) || chartFor(points, label)) continue
    const records = sourceBatch(s, label)
    for (const candidate of artCandidates({
      label,
      points,
      records,
      library: s.library,
      focus: emphasis[label],
      theme: s.theme,
      topicId,
      history: s.artHistory,
    })) {
      // A local print reserved by another branch still counts as a match.
      localHits.add(label)
      if (candidate.manual || !reactions[label] || gestureIsAction(reactions[label].mood))
        matches.push(candidate)
    }
  }
  for (const { label, asset, anchor } of matches.sort((a, b) => b.score - a.score)) {
    if (Object.hasOwn(selected, label) || chosen.has(asset.src)) continue
    selected[label] = { src: asset.src, caption: asset.caption, automatic: true, anchor }
    chosen.add(asset.src)
  }
  return selected
}

// Give specific points first choice. A title may use one remaining local
// print, but must never resurrect a removed image or an unreviewed claim.
function openingPrint(s, photos, localHits) {
  if (s.cover && !s.coverSource?.automatic) return s.cover
  if (
    !s.title ||
    s.cover === null ||
    s.autoArt === false ||
    s.needsReview ||
    (s.coverSource && !s.coverSource.automatic) ||
    !allowDecoration(s.title) ||
    denied.test(s.title)
  )
    return null
  const taken = new Set(Object.values(photos).map((p) => p?.src))
  const candidates = artCandidates({
    label: s.title,
    points: [],
    library: s.library,
    theme: s.theme,
    history: s.artHistory,
    topicId: 'cover',
    placement: 'cover',
  }).filter(({ manual, asset }) => manual || asset.id)
  const fallback = coverFor({ ...s, cover: undefined })
  if (candidates.length || fallback) localHits.add('')
  const candidate = candidates.find(({ asset }) => !taken.has(asset.src))
  if (candidate?.manual) return candidate.asset.src
  if (fallback && !taken.has(fallback)) return fallback
  return candidate?.asset.src || null
}

// Keep transcript matching on the speaker's device. Only metadata for already visible words travels.
export function stageView(s, emphasize = true, rules, showReactions = true) {
  if (!s) return null
  const citations = {}
  const reserved = Object.fromEntries(Object.entries(s.photos || {}).filter(([, p]) => !p?.automatic))
  for (const b of s.outline) {
    const found = quoteOf(b, sourceBatch(s, b.label))
    if (found) citations[b.label] = found
    if (pendingBatch(s, b.label) || chartFor(b.points, b.label)) reserved[b.label] = null
  }
  const emphasis = emphasize ? tunedTopics(s.outline, s.records, rules) : {}
  const reactions =
    showReactions && !s.needsReview
      ? reactionsFor(s.outline, citations, (label) => sourceBatch(s, label), reserved)
      : {}
  const localHits = new Set()
  const photos = matchPhotos(s, emphasis, reactions, localHits)
  for (const label of Object.keys(photos)) delete reactions[label]
  const cover = openingPrint(s, photos, localHits)
  const coverSource =
    cover && (cover !== s.cover || s.coverSource?.automatic)
      ? { automatic: true, caption: s.title }
      : s.coverSource
  const structure = topicStructure(s, rules, emphasize)
  const organized = !!(structure.groups.length || structure.focus || structure.spotlight)
  const count = s.outline.length
  const canOverview = count > 4 || organized || !!s.rejectedGroups?.length
  const automatic = count <= 12 && (organized || (count > 4 && s.outline.some((b) => !b.from)))
  const overview = canOverview && (s.overview ?? automatic)
  return planArtwork(
    s,
    {
      ...s,
      cover,
      coverSource,
      photos,
      citations,
      reactions,
      showReactions,
      emphasis,
      structure,
      overview,
      canOverview,
    },
    localHits,
  )
}

export function visualExample() {
  const line = '我想留住的，是河边的晚风。'
  return {
    title: '河岸的周末',
    subtitle: '城市漫游计划 · 虚构示例',
    cover: artworks.find((a) => a.id === 'river').src,
    speech: 'local',
    writer: 'local',
    saving: false,
    showcase: true,
    outline: [
      { label: '骑行路线', points: ['从老车站沿绿道骑到白塔'] },
      { label: '到访人数', points: ['周五 120人', '周六 260人', '周日 320人'] },
      { label: '出行占比', points: ['步行 50%', '骑行 30%', '公交 20%'] },
      { label: '现场回声', points: ['没想到，老码头成了露天舞台', line] },
    ],
    records: [{ text: line, speaker: '夏禾', at: '03:18' }],
    sources: { 现场回声: [0] },
  }
}

// Synthetic public sample, with the two unedited responses from the same text trial.
// Opening it never sends the transcript for another generation.
const pierInput =
  '我们打算把废弃的老码头改成周末市集。交通上保留沿河骑行道，机动车停在桥外。摊位优先留给周边居民，暂时不收摊位费。每周日傍晚有一场露天音乐会，遇到下雨就取消。'
const pierResults = {
  deepseek: {
    title: '老码头市集计划',
    outline: [
      { label: '场地改造', points: ['废弃老码头改为周末市集', '交通保留沿河骑行道', '机动车停放桥外'] },
      { label: '摊位安排', points: ['摊位优先留给周边居民', '暂时不收摊位费'] },
      { label: '音乐会', points: ['每周日傍晚举办露天音乐会', '遇到下雨就取消'] },
    ],
  },
  openai: {
    title: '老码头改造计划',
    outline: [
      { label: '改造计划', points: ['将废弃老码头改为周末市集', '保留沿河骑行道，机动车停在桥外'] },
      { label: '摊位安排', points: ['摊位优先留给周边居民', '暂不收取摊位费用'] },
      { label: '露天音乐会', points: ['每周日傍晚举办露天音乐会', '遇到下雨活动将会取消'] },
    ],
  },
}
export function pierExample(id) {
  const result = pierResults[id]
  return {
    ...result,
    subtitle: (id === 'deepseek' ? 'DeepSeek Flash' : 'GPT-4o mini') + ' · 同稿实测',
    cover: artworks.find((a) => a.id === 'river').src,
    speech: 'local',
    writer: 'local',
    saving: false,
    showcase: true,
    records: [{ text: pierInput, speaker: '试讲', at: '' }],
    sources: Object.fromEntries(result.outline.map((b) => [b.label, [0]])),
  }
}
