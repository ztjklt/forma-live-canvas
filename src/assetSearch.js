import { allowDecoration } from './visuals.js'
import { denied, sceneStrength } from './artPlan.js'
import { systemFor } from './visualSystem.js'
import { materialId } from './assetMemory.js'
import { assetVector, cosine, isFigurative, topicVector } from './assetVectors.js'

const printed = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\bai\b/g, '人工智能')
const media = {
  natural: /摄影|照片|实拍|自然光|实景|写实/u,
  woodcut: /版画|木刻|墨绿|松烟/u,
  gouache: /水粉|剪纸|拼贴/u,
  graphite: /石墨|铅笔|素描/u,
  cyanotype: /蓝晒|工程图/u,
  screenprint: /丝印|丝网/u,
  sketch: /速写|手绘|钢笔|淡彩/u,
  night: /夜景|暗调|夜幕/u,
  studio: /扁平|几何|清透/u,
}
function fit(asset, { theme, placement, history, topicId }) {
  let score = 0
  if (placement && asset.placement) score += asset.placement === placement ? 2 : -2
  if (asset.aspect > 0) {
    const frame = placement === 'cover' ? 5 / 3 : 214 / 136
    score += 1 - Math.min(3, Math.abs(Math.log2(asset.aspect / frame)) * 2)
  }
  const brush = systemFor(theme)?.art || theme
  if (asset.generatedTheme && theme) score += asset.generatedTheme === theme ? 2 : -1
  else if (asset.style && Object.hasOwn(media, brush) && media[brush].test(asset.style)) score += 1.5
  if (topicId && Array.isArray(history) && history.length) {
    const id = materialId(asset.src)
    if (history.some((r) => r?.id === id && r.topic === topicId)) score += 1
    else if (history.some((r) => r?.id === id)) score -= 0.5
  }
  return score
}

// Manual browsing permits partial title matches. Automated placement below
// requires a visible subject and respects negative language in the source.
export function searchShelf(assets, query, preferences = {}) {
  const text = printed(query.trim())
  if (!text) return assets
  const intent = topicVector([text, 1])
  return assets
    .flatMap((asset) => {
      const exact = [asset.caption, ...asset.tags].some((tag) => printed(tag).includes(text))
      const similarity = cosine(intent, assetVector(asset))
      if (!exact && similarity < 0.55) return []
      return [{ asset, score: (exact ? 12 : 0) + 8 * similarity + fit(asset, preferences) }]
    })
    .sort((a, b) => b.score - a.score)
    .map(({ asset }) => asset)
}

// Break ties only. “在市集做了一杯咖啡” names both the setting and
// the object. Use the visible phrase, never a hidden transcript note.
function actionObject({ asset, anchor }) {
  if (!anchor) return false
  const line = printed(anchor)
  return asset.tags.some((tag) => {
    const word = printed(tag)
    const pos = line.lastIndexOf(word)
    if (word.length < 2 || pos <= 0) return false
    const lead = line.slice(Math.max(0, pos - 12), pos)
    return /(?:做|制作|冲|泡|端上|喝|品尝|买|试骑|骑|开|种下|拍下|画|看到|发现|递给我|介绍)(?:了|过|着)?(?:[一两三几\d]+[杯壶份辆幅只棵朵台本张个])?(?:热|冰|新鲜的)?$/u.test(
      lead,
    )
  })
}

// A shared heading such as “交通” or “末班车” does not justify using
// the wrong vehicle. Require a matching specific subject when one is named.
const transport = [
  /地铁|轻轨|轨道交通|地下铁|\b(?:subway|metro)\b/iu,
  /高铁|火车|动车组|铁道|铁路|绿皮车|蒸汽机车|\b(?:railway|train)\b/iu,
  /公交|巴士|接驳车|公共汽车|大巴|\b(?:shuttle|bus)\b/iu,
  /轿车|私家车|(?<!公共)汽车|出租车|网约车|\b(?:taxi|car)\b/iu,
  /单车|自行车|脚踏车|\b(?:bike|bicycle)\b/iu,
]

export function searchCandidates(
  houseArt,
  {
    label = '',
    points = [],
    records = [],
    library = [],
    focus,
    placement = 'point',
    theme,
    history,
    topicId,
  },
) {
  const headline = printed(label)
  const visible = printed([label, ...points].join('\n'))
  if (!allowDecoration(visible) || denied.test(visible) || isFigurative(visible)) return []
  const notes = records.filter((r) => !r.partial && r.final !== false).map((r) => printed(r.text))
  if (notes.some((t) => /不配图|不要(?:配图|放图|图片|上屏)|不放图|请勿展示|保密|不公开|别上屏|撤回/.test(t)))
    return []
  const text = [visible, ...notes].join('\n')
  const matches = []
  const term = printed(focus?.term || '')
  const fragments = points.map((p) => ({ p, normalized: printed(p), vector: topicVector([p, 1]) }))
  const vehicles = transport.filter((pattern) => pattern.test(visible))
  const intent = topicVector([headline, 1.15], [points.join(' '), 1])
  const veto = notes
    .filter((s) => denied.test(s) || !allowDecoration(s) || isFigurative(s))
    .map((s) => ({ text: s, vector: topicVector([s, 1]) }))

  for (const [index, asset] of [...library, ...houseArt].entries()) {
    const manual = index < library.length
    if (!asset.src || !Array.isArray(asset.tags)) continue
    if (
      asset.celebration &&
      (!/夺冠|冠军|金牌|奖杯|一等奖/.test(visible) ||
        /未能|没有|错失|未获|无缘|失败|取消|失去|遗憾|希望|争取|目标|冲击|如果|可能|是假|[?？]/.test(text))
    )
      continue
    const tags = asset.tags.map(printed).filter((t) => t.length >= 2)
    const hits = tags.filter((t) => visible.includes(t))
    if (vehicles.length) {
      const description = [asset.caption, ...tags].join(' ')
      const specific = hits.some(
        (t) =>
          fragments.some((f) => f.normalized.includes(t)) &&
          !/^(交通|出行|末班车|接送|通勤|车站|车辆|交通工具)$/u.test(t),
      )
      if (
        !vehicles.some((pattern) => pattern.test(description)) &&
        (!specific || transport.some((pattern) => pattern.test(description)))
      )
        continue
    }
    const vector = assetVector(asset)
    const similarity = cosine(intent, vector)
    if (!hits.length && (asset.celebration || similarity < 0.68)) continue
    if (veto.some((v) => cosine(v.vector, vector) || hits.some((t) => v.text.includes(t)))) continue
    // A single location should not beat a named subject in the same sentence.
    if (
      !manual &&
      !asset.celebration &&
      hits.length === 1 &&
      !headline.includes(hits[0]) &&
      /^(夜市|市集|公园|乡村|旅行|村庄|院子|家庭|城市)$/.test(hits[0]) &&
      sceneStrength(visible.replaceAll(hits[0], '')) >= 2
    )
      continue
    const found = tags
      .filter((t) => text.includes(t))
      .filter((t, _, all) => !all.some((other) => other !== t && other.includes(t)))
    // Stock illustrations with broad tags still require two literal clues,
    // a compound subject, or a specific concept such as 脚踏车.
    if (
      found.length < (asset.minimum || 1) &&
      (asset.celebration || (hits.length ? !hits.some((t) => t.length >= 3) : similarity < 0.85))
    )
      continue
    const score =
      (manual ? 1000 : 0) +
      4 * similarity +
      hits.reduce((s, t) => s + t.length + (headline.includes(t) ? 5 : 0), 0) +
      (focus && hits.some((t) => term.includes(t)) ? 3 * focus.level : 0) +
      fit(asset, { theme, placement, history, topicId })
    const anchor = fragments
      .map(({ p, normalized, vector: point }) => ({
        p,
        weight:
          hits.reduce((s, t) => s + (normalized.includes(t) ? t.length : 0), 0) + 2 * cosine(point, vector),
      }))
      .filter((v) => v.weight)
      .sort((a, b) => b.weight - a.weight)[0]?.p
    matches.push({ score, asset, label, anchor, manual, similarity })
  }
  return matches.sort((a, b) => b.score - a.score || Number(actionObject(b)) - Number(actionObject(a)))
}
