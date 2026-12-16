import { readingTime } from '../guidePacing.js'
import { isBackchannel } from '../speechRhythm.js'
import { isQuestion } from '../statementChecks.js'
import { ranked } from '../visualDecision.js'
import { excerptNumber } from '../publicMap.js'
import { fieldArtView } from './fieldArt.js'
import { metricForPoint } from './metrics.js'

// The public relation already carries its direction and evidence verdict.
// Only add an explanation of the endpoint's role, never a new inference.
const labels = {
  input: ['变量', '公式'],
  defines: ['公式', '相关话题'],
  compare: ['对照', '对照'],
  rebut: ['异议', '讨论对象'],
  progress: ['前一步', '后一步'],
  sequence: ['前一步', '后一步'],
  support: ['依据', '支持对象'],
  condition: ['条件', '条件成立时'],
  cause: ['原因', '结果'],
  example: ['例子', '对应观点'],
  application: ['做法', '应用场景'],
  parallel: ['并列', '并列'],
  contains: ['范围', '其中一项'],
  purpose: ['做法', '目的'],
}
const priority = {
  input: 11,
  defines: 10,
  rebut: 9,
  compare: 8,
  progress: 7,
  sequence: 7,
  support: 6,
  condition: 5,
  cause: 5,
  example: 4,
  application: 4,
  purpose: 3,
  parallel: 2,
  contains: 1,
}
function relations(graph) {
  const byId = new Map()
  function add(source, id, kind, side) {
    if (!byId.has(source)) byId.set(source, [])
    byId.get(source).push({ id, kind, caption: labels[kind]?.[side] })
  }
  for (const { from, to, kind } of graph.links || []) {
    if (from === to) continue
    add(from, to, kind, 0)
    add(to, from, kind, 1)
  }
  for (const links of byId.values()) links.sort((a, b) => (priority[b.kind] || 0) - (priority[a.kind] || 0))
  return byId
}
function checkedMetric(label, point) {
  if (!point.mark || point.role === 'question' || !point.text || isQuestion(point.text)) return null
  const metric = metricForPoint(label, point.text)
  const m = metric?.mark,
    expected = point.mark
  if (!m || m.kind !== expected.kind) return null
  if (m.kind === 'pair' && (m.a !== expected.a || m.b !== expected.b || m.unit !== expected.unit)) return null
  if (m.kind === 'percent' && m.value !== expected.value) return null
  if (
    m.kind === 'series' &&
    (m.values.length !== expected.values?.length ||
      m.values.some(
        ({ label, count, unit }, i) =>
          label !== expected.values[i]?.label ||
          count !== expected.values[i]?.count ||
          unit !== expected.values[i]?.unit,
      ))
  )
    return null
  return metric
}

function decorate(point, label, links) {
  const { mark, deltaLabel, ...base } = point
  if (point.formula)
    return {
      ...base,
      visual: 'formula',
      visualLabel: point.formula.central ? '核心公式' : '公式',
      mark: null,
    }
  if (point.variable) {
    const { name, label, bound } = point.variable
    return { ...base, visual: 'variable', visualLabel: bound ? label + ' · ' + name : label, mark: null }
  }
  const metric = checkedMetric(label, point)
  if (metric) {
    const visual = metric.mark.kind
    const visualLabel = { pair: '前后对照', percent: '占比', series: '数据对照' }[visual]
    return {
      ...base,
      visual,
      visualLabel,
      mark: metric.mark,
      ...(metric.deltaLabel ? { deltaLabel: metric.deltaLabel } : {}),
    }
  }
  const node = { ...base, visual: point.image ? 'image' : 'text', mark: null }
  if (
    point.role === 'question' ||
    isQuestion(point.text || '') ||
    /(?:^|[，,])(?:是否|是不是|能不能|有没有)|谁说了算$|怎么选$/u.test(point.text || '')
  )
    return { ...node, visualLabel: '问题' }
  const edge = links?.find((e) => e.caption)
  if (edge) {
    const visual = ['compare', 'rebut', 'parallel'].includes(edge.kind)
      ? 'compare'
      : edge.kind === 'progress' || edge.kind === 'sequence'
        ? 'step'
        : 'evidence'
    return { ...node, visual, visualLabel: edge.caption }
  }
  if (point.role === 'observation' || point.role === 'example') return { ...node, visual: 'evidence' }
  return node
}

function inspect(graph) {
  const nodes = new Map(),
    byId = relations(graph)
  const owners = new Map(),
    children = new Map(),
    turns = new Map()
  function register(node, owner) {
    nodes.set(node.id, node)
    if (graph.sceneMode === 'interview' && node.replyTo) {
      turns.set(node.replyTo, node.id)
      turns.set(node.id, node.replyTo)
    }
    if (owner) {
      owners.set(node.id, owner)
      if (!children.has(owner)) children.set(owner, [])
      children.get(owner).push(node.id)
    }
    return node
  }
  const branches = graph.branches.map((branch) => {
    register(branch)
    const groups = branch.groups.map((group) => {
      const parent = group.label ? register(group, branch.id) : branch
      // A comparison often quotes the exact same two values on both
      // cards. Omit a literal restatement only when every word is accounted
      // for. Never discard a qualification, uncertainty or different unit.
      const peers = new Map(group.items.map((item) => [item.id, item]))
      const normalize = (text) => text.replace(/[，,。！!、\s]/gu, '')
      function repeatsPair(point) {
        if (!point.detail) return false
        return byId.get(point.id)?.some((edge) => {
          const peer = peers.get(edge.id)
          if (edge.kind !== 'compare' || peer?.detail !== point.detail) return false
          const restatement = normalize(point.detail).replace(/^对比一下/u, '')
          return (
            restatement === normalize(point.text + peer.text) ||
            restatement === normalize(peer.text + point.text)
          )
        })
      }
      const items = group.items.map((p) => {
        const decorated = decorate(p, parent.label, byId.get(p.id))
        if (repeatsPair(p)) delete decorated.detail
        if (graph.resources?.[p.id] || graph.resourceSlots?.includes(p.id)) decorated.hasNotes = true
        return register(decorated, parent.id)
      })
      return { ...group, items }
    })
    return { ...branch, groups }
  })
  function companionsFor(id, width) {
    if (!id) return []
    const edges = byId.get(id) || []
    const direct = edges.filter((e) => e.kind !== 'reference').map((e) => e.id)
    const references = edges.filter((e) => e.kind === 'reference').map((e) => e.id)
    const active = nodes.get(id)?.formula?.active
    if (active)
      direct.sort(
        (a, b) =>
          Number(nodes.get(b)?.variable?.name === active) - Number(nodes.get(a)?.variable?.name === active),
      )
    const related = [
      ...new Set([turns.get(id), ...direct, ...(children.get(id) || []), owners.get(id), ...references]),
    ]
    return related.filter((other) => nodes.has(other) && other !== id).slice(0, width < 700 ? 1 : 2)
  }
  return { nodes, branches, companionsFor }
}

const words = (node) => node?.text || node?.label || ''
const readTime = (node) =>
  readingTime(
    node?.mark?.kind === 'pair' || node?.mark?.kind === 'series'
      ? { kind: 'bars', bars: node.mark.values || [node.mark.a, node.mark.b] }
      : { kind: node?.image ? 'illustration' : 'quote', text: words(node) },
  )
const resolve = (graph, nodes, id) => nodes.get(id) || nodes.get(graph.aliases?.[id])
const sameIds = (a, b) => a?.length === b.length && b.every((id, i) => id === a[i])
const frozen = (s) => s.blackout || s.held || s.manual || s.paused
const freezeReason = (s) =>
  s.blackout
    ? '黑屏期间暂停自动跟随'
    : s.held
      ? '锁定画面，保留当前取景'
      : s.manual
        ? '保留讲者指定的取景'
        : '讲者正在操作，暂停自动跟随'

function choices(current, request, viewport) {
  const hold = ranked(
    'hold',
    '保持',
    '保留当前画面，给观众阅读时间',
    current ? [35, 9, 15, 15, 10] : [0, 0, 15, 15, 10],
  )
  if (!request || request.id === current?.id) return [hold]
  const visible = viewport?.visibleIds?.includes(request.id)
  const important = request.mark || request.formula || request.core || request.role === 'decision'
  const fit = viewport?.width < 640 && words(request).length > 24 ? 12 : 15
  const proposal = visible
    ? ranked('highlight', '原位强调', '目标已在视口内，原位突出新内容', [
        35,
        important ? 25 : 18,
        fit,
        14,
        10,
      ])
    : ranked('move', '跟随', '目标移出视口，带上关联内容一起取景', [35, important ? 25 : 20, fit, 10, 10])
  return [hold, proposal].sort((a, b) => b.score - a.score)
}

// Pure, clock-injected transition. Content and revocations apply immediately.
// Only the focus can wait. The presenter owns pending actions and explanations.
export function planField(graph, previous = null, viewport = null, interaction = {}, now = 0) {
  const { sessionId } = interaction
  if (graph?.engineVersion !== 2)
    return { graph, action: 'hold', sessionId, nextAt: null, pending: null, effects: { art: undefined } }
  if (previous?.sessionId !== sessionId || previous?.graph?.engineVersion !== 2) previous = null
  const { nodes, branches, companionsFor } = inspect(graph)
  const current = resolve(graph, nodes, previous?.targetId)
  let incoming = resolve(graph, nodes, graph.activeId)
  if (
    incoming?.groups?.every((g) => !g.label) &&
    (/^片段\s*\d+$/u.test(incoming.label) || excerptNumber(incoming.label))
  ) {
    const last = incoming.groups.flatMap((g) => g.items).findLast((p) => p.text)
    if (last) incoming = nodes.get(last.id)
  }
  const waiting = resolve(graph, nodes, previous?.pending?.id)
  const acknowledgement = isBackchannel(words(incoming))
  const requested =
    acknowledgement && waiting && words(waiting) === previous.pending.text
      ? waiting
      : acknowledgement
        ? null
        : incoming
  const ratings = choices(current, requested, viewport)
  let target = current,
    action = 'hold',
    reason = ratings[0].reason,
    pending = null
  const locked = !!frozen(interaction)
  const changed = !!current && previous.text !== words(current)
  // Start the reading clock at the first settled view. Later resize events
  // and image decodes must not postpone the next focus indefinitely.
  let settledAt = previous?.settledAt
  let since = previous?.since ?? now
  if (changed) {
    since = now
    settledAt = null
  }
  if (
    settledAt == null &&
    current &&
    viewport?.focusId === current.id &&
    viewport?.graphRevision === graph.revision
  ) {
    settledAt = Math.max(since, viewport.settledAt ?? now)
  }
  const readUntil = (settledAt ?? since) + readTime(current)
  if (locked) {
    reason = freezeReason(interaction)
  } else if (requested && (!current || previous.locked)) {
    // A retraction may remove the current target. Do not leave its old
    // text, mark, image or pending lens in the viewport even for one tick.
    target = requested
    action = target.id === current?.id ? 'highlight' : 'move'
    reason = previous?.locked ? '恢复跟随，直接查看当前发言' : '显示当前有效内容'
  } else if (requested && current.id !== requested.id && ratings[0].kind !== 'hold') {
    const continuing = requested.id === previous.pending?.id && words(requested) === previous.pending.text
    const delay = ratings[0].kind === 'highlight' ? 60 : 100
    // Final, locally verified numbers are already safe to publish. Leave
    // the full latency budget to projection and the camera transition.
    const due =
      requested.mark || requested.formula?.central || requested.collection || requested.revisit
        ? now
        : Math.max(readUntil, continuing ? previous.pending.due : now + delay)
    if (now >= due) {
      target = requested
      action = ratings[0].kind
      if (requested.mark) reason = '原话与单位已核实，立即展示数值'
      if (requested.collection || requested.revisit) reason = '讲者明确回到已有话题，展示历次讨论'
      if (requested.formula)
        reason = requested.formula.central ? '核心公式与变量共同取景' : '在当前话题内展示公式'
    } else {
      pending = { id: requested.id, text: words(requested), due }
      reason = '等当前内容读完，再跟随最新发言'
    }
  } else if (changed) {
    action = 'update'
    reason = current.mark ? '原位更新，旧数值和差值同步撤下' : '原位更新当前内容'
  } else if (acknowledgement) {
    reason = '简短回应不改变画面'
  }
  if (target !== current) {
    since = now
    settledAt = viewport?.focusId === target?.id && viewport?.graphRevision === graph.revision ? now : null
  }
  const targetId = target?.id || null
  const pair =
    !locked &&
    targetId &&
    graph.bridge?.focus === targetId &&
    graph.bridge.from !== graph.bridge.to &&
    [graph.bridge.from, graph.bridge.to].every((id) => nodes.get(id)?.groups)
  if (pair) reason = '将发言明确联系的两个话题放在一起阅读'
  const companions = pair
    ? [graph.bridge.from, graph.bridge.to].filter((id) => id !== targetId)
    : companionsFor(targetId, viewport?.width)
  const unchanged =
    graph === previous?.input &&
    targetId === previous.targetId &&
    previous.locked === locked &&
    sameIds(previous.companions, companions)
  const output = unchanged
    ? previous.graph
    : { ...graph, branches, activeId: targetId, livePointId: graph.activeId, companions }
  if (!unchanged && !pair && output.bridge) delete output.bridge
  const art = pending ? null : fieldArtView(output, viewport, interaction)
  return {
    input: graph,
    graph: output,
    sessionId,
    action,
    targetId,
    companions,
    reason,
    ranked: ratings,
    pending,
    nextAt: pending?.due ?? null,
    locked,
    since,
    settledAt,
    readUntil: target ? (settledAt ?? since) + readTime(target) : null,
    text: words(target),
    effects: { art },
  }
}
