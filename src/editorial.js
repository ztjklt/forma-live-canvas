import { lakeAsset, rootAsset, coverFor } from './model.js'
import { artworks } from './art.js'
import { tunedTopics } from './emphasis.js'
import { reactionsFor } from './visuals.js'

// Only assets included with the app or explicitly added by the presenter can go on stage automatically.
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
  Array.isArray(s.sources?.[label]) ? s.sources[label].map((i) => s.records?.[i]).filter(Boolean) : []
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

export function matchPhotos(s) {
  const selected = { ...s.photos }
  if (s.autoArt === false) return selected
  const assets = [...(s.library || []), ...houseArt]
  const chosen = new Set([coverFor(s), ...Object.values(selected).map((p) => p?.src)])
  const matches = []
  for (const b of s.outline) {
    // An explicit removal stays removed as the map grows.
    if (Object.hasOwn(selected, b.label)) continue
    const visible = [b.label, ...b.points].join('\n').toLowerCase()
    const text = [visible, ...sourceBatch(s, b.label).map((r) => r.text.toLowerCase())].join('\n')
    const excluded = text
      .split(/[，,。！？；;\n]/u)
      .filter((s) => /不要|不放|不展示|不使用|去掉|请勿|别用|别放|不配图|禁止/.test(s))
    if (excluded.some((s) => /不配图|不要配图|不放图/.test(s))) continue
    for (const a of assets) {
      if (
        a.celebration &&
        (!/夺冠|冠军|金牌|奖杯|一等奖/.test(visible) ||
          /未能|没有|错失|未获|无缘|失败|取消|失去|遗憾|希望|争取|目标|冲击|如果|可能|是假|[?？]/.test(text))
      )
        continue
      if (excluded.some((s) => a.tags.some((t) => s.includes(t)))) continue
      // A related transcript can strengthen a visible clue, but cannot put an unrelated image on stage.
      const found = a.tags
        .filter((t) => text.includes(t))
        .filter((t, _, all) => !all.some((long) => long !== t && long.includes(t)))
      if (found.length < (a.minimum || 1) || !a.tags.some((t) => visible.includes(t))) continue
      const score =
        found.reduce((sum, t) => sum + t.length + (b.label.includes(t) ? 5 : 0), 0) + (a.minimum ? 0 : 30)
      const anchor = b.points
        .map((p) => ({
          p,
          weight: found.reduce((w, t) => w + (p.toLowerCase().includes(t) ? t.length : 0), 0),
        }))
        .filter((i) => i.weight)
        .sort((a, b) => b.weight - a.weight)[0]?.p
      matches.push({ score, asset: a, label: b.label, anchor })
    }
  }
  for (const { label, asset, anchor } of matches.sort((a, b) => b.score - a.score)) {
    if (selected[label] || chosen.has(asset.src)) continue
    selected[label] = { src: asset.src, caption: asset.caption, automatic: true, anchor }
    chosen.add(asset.src)
  }
  return selected
}

// Keep transcript matching on the speaker's device. Only metadata for already visible words travels.
export function stageView(s, emphasize = true, rules) {
  if (!s) return null
  const citations = {}
  for (const b of s.outline) {
    const found = quoteOf(b, sourceBatch(s, b.label))
    if (found) citations[b.label] = found
  }
  const photos = matchPhotos(s)
  const reactions = reactionsFor(s.outline, citations, (label) => sourceBatch(s, label), photos)
  const emphasis = emphasize ? tunedTopics(s.outline, s.records, rules) : {}
  return { ...s, photos, citations, reactions, emphasis }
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
