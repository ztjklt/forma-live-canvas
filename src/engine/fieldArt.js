import { artLimits, planArtwork } from '../artPlan.js'
import { hasResource } from './enrichment.js'

// Material requests are owned by the live presenter. A history preview,
// audience, manual crop or a camera in flight can never authorize one.
export function fieldArtView(graph, viewport, interaction = {}) {
  if (
    graph?.engineVersion !== 2 ||
    !viewport ||
    viewport.settled === false ||
    viewport.mode ||
    viewport.graphRevision !== graph.revision ||
    graph.revision == null ||
    !graph.activeId ||
    viewport.focusId !== graph.activeId ||
    !viewport.visibleIds?.includes(graph.activeId) ||
    interaction.manual ||
    interaction.held ||
    interaction.paused ||
    interaction.blackout ||
    interaction.preview ||
    interaction.audience ||
    interaction.projector ||
    (interaction.role && interaction.role !== 'presenter')
  )
    return null
  const focusId = graph.activeId
  const inView = new Set(viewport.visibleIds)
  const related = new Set([focusId, ...(graph.companions || [])])
  for (const edge of graph.links || []) {
    if (edge.from === focusId) related.add(edge.to)
    if (edge.to === focusId) related.add(edge.from)
  }
  const visible = [],
    candidates = []
  for (const branch of graph.branches)
    for (const group of branch.groups) {
      const parent = group.label ? group : branch
      for (const p of group.items) {
        if (!inView.has(p.id) || !p.text || p.formula || p.variable) continue
        const entry = { pointId: p.id, label: parent.label, text: p.text }
        if (p.image) visible.push(entry)
        // A reference or real institution is never a prompt to invent a photograph.
        if (
          hasResource(graph, p.id, parent.id) ||
          hasResource(graph, branch.id) ||
          /大学|研究院|学院|校徽|标志|校区|机构|研究所|总部|公司|商标|logo/iu.test(parent.label + p.text)
        )
          continue
        if (!p.mark && !p.image && p.role !== 'question' && (parent.id === focusId || related.has(p.id)))
          candidates.push(entry)
      }
    }
  return {
    sessionId: interaction.sessionId,
    revision: graph.revision,
    theme: graph.theme,
    focusId,
    candidates,
    visible,
  }
}

function match(stage, { label, text }) {
  const matches = stage.outline.filter(
    (b, i) =>
      (label === b.label || (label === '片段 ' + (i + 1) && (b.from || /·\d+$/u.test(b.label)))) &&
      b.points.filter((t) => t === text).length === 1,
  )
  return matches.length === 1 ? matches[0] : null
}

function localReason(stage, field) {
  const point =
    field.visible.find((p) => p.pointId === field.focusId) || field.visible[0] || field.candidates[0]
  if (!point) return '当前可见内容无需补图'
  const topic = match(stage, point)
  if (!topic) return '未找到唯一对应的原文，保留文字'
  const photo = stage.photos[topic.label]
  if (photo === null) return '讲者已取消这个话题的配图'
  if (photo?.src) {
    if (!photo.automatic) return '沿用讲者指定的图片'
    if (photo.generatedBy === 'openai') return '复用已有的 GPT 示意图'
    if (photo.generatedBy === 'local') return '用本地符号说明位置'
    return '已从素材库找到合适的图片'
  }
  return '当前可见内容无需补图'
}

export function fieldArtStage(stage, field) {
  if (!stage || field === undefined) return stage
  const attempts = stage.artJobs?.length || 0
  const remaining = artLimits.includes(stage.artLimit) ? Math.max(0, stage.artLimit - attempts) : 0
  function empty(reason) {
    return { ...stage, artPlan: { gaps: [], icons: [], target: null, next: null, remaining, reason } }
  }
  if (
    !field ||
    !field.focusId ||
    (field.sessionId && field.sessionId !== stage.id) ||
    (stage.theme && field.theme && stage.theme !== field.theme)
  )
    return empty('等待跟随镜头落定')
  if (stage.autoArt === false || stage.showcase || stage.needsReview || stage.summaryReview)
    return empty('当前内容暂停自动配图')
  if (stage.allowUpload === false || stage.allowArt === false) return empty('当前内容禁止外发')
  const points = new Map()
  for (const entry of field.candidates) {
    const b = match(stage, entry)
    if (!b || !stage.artPlan?.gaps?.some((g) => g.label === b.label)) continue
    points.set(b.label, [...(points.get(b.label) || []), entry])
  }
  if (!points.size) return empty(localReason(stage, field))
  const plan = planArtwork(stage, { ...stage, artPlan: null }, new Set(), { ...field, points }).artPlan
  if (!plan?.target) return empty('缺少允许外发的具体画面')
  const reason = !remaining
    ? stage.artLimit
      ? '本场补图次数已用完'
      : '本场未开启 GPT 补图'
    : plan.next
      ? '当前可见主体缺少合适素材'
      : '这个画面已申请过补图'
  return { ...stage, artPlan: { ...plan, next: remaining ? plan.next : null, remaining, reason } }
}
