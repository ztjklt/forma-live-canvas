import { buildKnowledge } from './graph.js'
import { fastMetric } from './metrics.js'
import { publicMap } from '../publicMap.js'
import { contentGraph } from '../stageGraph.js'
import { projectionPolicy } from '../stageRelations.js'
import { relationLabels, validateProposals } from './proposals.js'
import { hiddenSpeech } from '../speechRelations.js'
import { validRef, evidenceIndex } from './evidence.js'
import { commonReferences } from './references.js'
import { collectSubjects, returnTarget } from './collections.js'
import { organizeThreads } from './threads.js'
import { regionLinks } from './connections.js'
import { sceneBranches, stageMode } from '../stageScenes.js'
import { isGesture } from '../visuals.js'

export function engineMode(search) {
  const q = new URLSearchParams(search).get('engine')
  return ['on', 'shadow', 'preview'].includes(q) ? q : 'legacy'
}
const explicitRemoval =
  /^(?:我|我们|请|刚才我)?(?:撤回|收回|删掉|取消展示)(?:刚才|刚刚|上一|之前|前面|这)(?:的|说的|那|一|个|条|段|句|点|项|发言|说法|内容|数据|记录|话|提议|意见|数字|全部)*[。！!，,\s]*$/u
const clock = (s) =>
  typeof s === 'string' && /^\d{1,3}:\d\d(?::\d\d)?$/.test(s)
    ? s.split(':').reduce((n, v) => n * 60 + Number(v), 0)
    : undefined
const nums = (s) => s.match(/\d+(?:\.\d+)?/g) || []
const validText = (s, safe) =>
  typeof s === 'string' &&
  !!s.trim() &&
  safe(s) &&
  !hiddenSpeech(s) &&
  !/(?:https?|javascript|data|file):|[<>]/iu.test(s)
const sourceIds = (live, label) => (Array.isArray(live.sources?.[label]) ? live.sources[label] : [])
// Apply restrictions to both versions while a trial is active. A withdrawn
// sentence cannot appear in an older held frame or in a legacy fallback.
export function screenSources(live, rows) {
  const policy = projectionPolicy(live)
  const blocked = new Set(),
    withdrawn = new Set(),
    metrics = new Map()
  const masked = []
  for (const [i, r] of rows.entries()) {
    const record = live.records[i]
    if (
      !r.text ||
      !record ||
      record.private ||
      record.withdrawn ||
      record.draft ||
      record.partial ||
      record.final === false ||
      record.speakerReview ||
      !validText(r.text, policy.safe)
    ) {
      blocked.add(i)
      continue
    }
    if (explicitRemoval.test(r.text.trim())) {
      const last = rows.findLastIndex((_, j) => j < i && !blocked.has(j))
      if (last >= 0) {
        blocked.add(last)
        withdrawn.add(last)
        metrics.delete(last)
      }
      blocked.add(i)
      continue
    }
    const prev = metrics.get(i - 1)
    const m = fastMetric(r, blocked.has(i - 1) ? null : rows[i - 1], prev)
    if (m) {
      const origin = m.usesPrevious && prev ? prev.origin : i
      if (m.corrected && prev) {
        blocked.add(i - 1)
        withdrawn.add(i - 1)
        metrics.delete(i - 1)
      }
      metrics.set(i, { ...m, origin })
    }
  }
  const suppressed = new Set()
  const outline = live.outline.filter((b) => {
    const indices = sourceIds(live, b.label)
    if (
      indices.some((i) => blocked.has(i) || !rows[i]) ||
      (live.needsReview && indices.some((i) => rows[i]?.revision > 1)) ||
      (blocked.size && !indices.length && (live.writer !== 'local' || withdrawn.size)) ||
      hiddenSpeech(b.label) ||
      b.points.some(hiddenSpeech)
    ) {
      suppressed.add(b.label)
      return false
    }
    return true
  })
  for (const [i, row] of rows.entries()) {
    if (blocked.has(i)) continue
    const at = live.records[i]?.at
    const begin = Number.isFinite(row.beginMs) ? row.beginMs : at?.length === 5 ? clock(at) * 1000 : undefined
    const end = Number.isFinite(row.endMs)
      ? row.endMs
      : live.records[i]?.to
        ? clock(live.records[i].to) * 1000
        : undefined
    masked.push({ ...row, beginMs: begin, endMs: end, order: i })
  }
  const redacted = suppressed.size || blocked.size || live.needsReview
  // A generated headline may have been copied from a now-withdrawn source.
  // Labels in a legacy map are public even when no topic remains.
  const publicTitle = (text) =>
    !text ||
    (validText(text, policy.safe) &&
      !Array.from(blocked).some((i) => {
        const source = live.records[i]?.text?.trim().replace(/[。！!，,]+$/u, '')
        return (
          source &&
          (source.includes(text) || text.includes(source) || nums(source).some((n) => nums(text).includes(n)))
        )
      }))
  const fallback = redacted
    ? {
        ...live,
        title: publicTitle(live.title) ? live.title : '现场记录',
        subtitle: publicTitle(live.subtitle) ? live.subtitle : '',
        outline,
        artPlan: undefined,
        semanticEvents: [],
        structure: { groups: [] },
        cover: undefined,
        photos: {},
        citations: {},
        reactions: {},
        showReactions: false,
        emphasis: {},
        records: live.records.map((r, i) => (blocked.has(i) ? { text: '' } : r)),
      }
    : live
  return { policy, metrics, withdrawn, blocked, masked, fallback }
}
export function bindProposals(raw, context, adapter, ticket) {
  if (!adapter?.valid(ticket) || !Array.isArray(raw) || !context) return []
  const rows = new Map(
    context.turns
      .map(({ ref, text }) => [ref, adapter.rows[ref]])
      .filter(([i, r]) => r?.text === context.turns.find((t) => t.ref === i)?.text),
  )
  const proposals = raw.flatMap((p) => {
    const r = rows.get(p?.ref)
    return r ? [{ ...p, ref: r.sourceId, rev: r.revision }] : []
  })
  return validateProposals(proposals, { rows: [...rows.values()], ids: context.topicIndex.map((t) => t.id) })
    .accepted
}
function branchIndex(base) {
  const byId = new Map()
  for (const b of base.branches) {
    byId.set(b.id, { ...b, items: b.groups.find((g) => !g.label)?.items || [] })
    for (const g of b.groups) if (g.label) byId.set(g.id, g)
  }
  return byId
}
// Recover point identity from a source before using its heading. A topic can
// move between islands. Matching by index alone would recycle a withdrawn id.
export function projectStage(live, adapter, options = {}, previous = null) {
  if (previous?.sessionId !== live.id) previous = null
  const { hidden = false, theme = live.theme || 'ink' } = options
  const rows = adapter.rows
  const { policy, metrics, withdrawn, blocked, masked, fallback } = screenSources(live, rows)
  const map = publicMap({ ...fallback, overview: false }, hidden)
  const base = contentGraph(map, previous?.base, theme)
  const index = branchIndex(base),
    media = new Map(),
    topics = []
  const counts = new Map(),
    publicTime = new Map()
  const topicByLabel = new Map()
  for (const [i, row] of rows.entries()) {
    const record = live.records[i]
    if (
      (record?.recorded || record?.to || record?.begin != null) &&
      (!options.playable || options.playable(record))
    )
      publicTime.set(row.sourceId, row.beginMs != null ? row.beginMs / 1000 : clock(record.at))
  }
  let activeId,
    latestSource = -1
  for (const [pos, b] of fallback.outline.entries()) {
    const id = b.topicId || 't' + (pos + 1)
    const old = index.get('topic-' + (b.topicId || pos))
    if (!old) continue
    const indices = sourceIds(live, b.label)
    const byline = b.from || /^(.{1,4}·\d+|(?:原文)?片段\s*\d*|记录\s*\d+)$/.test(old.label)
    const label = byline ? '片段 ' + (pos + 1) : old.label
    if (!byline && !validText(label, policy.safe)) continue
    const allowed = indices.filter((i) => !metrics.has(i))
    const generated = map.photos[old.label]?.generatedBy === 'openai'
    if (indices.length && !allowed.length) {
      // A verified chart replaces this topic's text. Keep its illustration
      // when it belongs to that same, still-current source.
      const metric = indices.length === 1 && metrics.get(indices[0])
      const image = old.items.find(
        (item) => item.image && (!item.text || validText(item.text, policy.safe)),
      )?.image
      if (metric && !metric.corrected && image)
        media.set('number:' + rows[metric.origin].sourceId, { image, generated })
      continue
    }
    const points = []
    if (!indices.length && latestSource < 0) activeId = id
    for (const [k, item] of old.items.entries()) {
      if (!validText(item.text, policy.safe)) continue
      const bound = b.points[k] === item.text && Array.isArray(b.pointSources) ? b.pointSources[k] : null
      const verified = Number.isSafeInteger(bound) && indices.includes(bound)
      const matches = (verified ? [bound] : indices).filter((i) => rows[i]?.text.includes(item.text))
      const owners = verified
        ? [bound]
        : matches.length
          ? matches
          : indices.length === b.points.length
            ? [indices[k]]
            : allowed
      if (owners.some((i) => metrics.has(i))) continue
      if (indices.some((i) => metrics.has(i)) && nums(item.text).length && !matches.length) continue
      const refs = owners.map((i) => rows[i]?.sourceId).filter(Boolean)
      const key = refs.length === 1 ? refs[0] : id
      const n = 1 + (counts.get(key) || 0)
      counts.set(key, n)
      const pid = refs.length === 1 ? 'p:' + key + ':' + n : item.id
      const data = { id: pid, text: item.text, refs }
      points.push(data)
      // The latest contributing source is reproducible even without a previous
      // layout. Do not use the last branch that happened to change on screen.
      const source = owners.length ? Math.max(...owners) : -1
      if (source >= latestSource && source >= 0) {
        latestSource = source
        activeId = pid
      }
      const image = item.image
      // A public cue is a number. Never forward a person's name, the raw
      // recording or a file path through an evidence link.
      const cue = publicTime.get(refs[0])
      const detail = matches.length === 1 ? rows[matches[0]].text : ''
      media.set(pid, {
        attributed:
          !live.summaryReview &&
          !live.needsReview &&
          (verified || matches.length === 1 || indices.length === 1),
        ...(item.mood ? { mood: item.mood } : {}),
        spoken:
          owners.length > 0 &&
          owners.every((i) => {
            const record = live.records[i]
            return record?.recorded || record?.to || record?.begin != null
          }),
        ...(image ? { image, generated } : {}),
        ...(Number.isFinite(cue) ? { cue } : {}),
        ...(detail && detail !== item.text && detail.length <= 56 && !live.needsReview ? { detail } : {}),
      })
    }
    if (!points.length && b.points.length) continue
    const standalone = old.items.find((item) => item.image && !item.text)
    if (standalone) media.set(id, { image: standalone.image, generated })
    topics.push({ id, label, refs: allowed.map((i) => rows[i].sourceId), points })
    topicByLabel.set(label, id)
  }
  for (const [i, m] of metrics) {
    const row = rows[i],
      origin = rows[m.origin].sourceId
    const id = 'metric:' + origin,
      pid = 'number:' + origin
    const refs = [row.sourceId]
    topics.push({ id, label: m.label, refs, points: [{ id: pid, text: m.text, refs }] })
    const cue = publicTime.get(row.sourceId)
    media.set(pid, {
      ...media.get(pid),
      mark: m.mark,
      deltaLabel: m.deltaLabel,
      ...(Number.isFinite(cue) ? { cue } : {}),
    })
    if (i >= latestSource) {
      latestSource = i
      activeId = pid
    }
  }
  const output = projectKnowledge(
    {
      ...options,
      rows: masked,
      topics,
      media,
      publicTime,
      activeId,
      base,
      safe: policy.safe,
      routeBook: live.routeBook,
      restoredBonds: live.engineV2?.bonds,
      review: live.structureReview,
      relationReview: live.relationReview,
      now: masked.at(-1)?.endMs ?? masked.length * 1000,
    },
    previous,
  )
  return { ...output, sessionId: live.id, base, fallback, blocked, withdrawn, topicByLabel }
}

// Only this whitelist can reach a screen, poster or screen recording. Keep
// labels and published point ids independent of evidence and model handles.
export function projectKnowledge(
  {
    rows,
    topics,
    media = new Map(),
    publicTime = new Map(),
    routeBook,
    restoredBonds,
    review,
    relationReview,
    base,
    safe = () => true,
    actions = [],
    formulaReviews = [],
    proposals = [],
    protectedPublicIds = [],
    activeId,
    now = 0,
  },
  previous,
) {
  const publicIds = new Map(previous?.publicIds)
  const visible = new Set(),
    labels = new Map(),
    children = new Map(),
    aliases = {},
    weights = {}
  const protect = new Set(protectedPublicIds)
  const protectedIds = Array.from(publicIds)
    .filter(([, v]) => protect.has(v))
    .map(([k]) => k)
  const knowledge = buildKnowledge(
    { rows, topics, actions, proposals, formulaReviews, protectedIds, activeId, now, safe },
    previous?.knowledge,
  )
  const evidence = evidenceIndex(rows)
  const permitted = (item) => [...item.refs, ...(item.requires || [])].every((ref) => validRef(ref, evidence))
  const key = (id) => {
    if (!publicIds.has(id)) publicIds.set(id, 'v' + (publicIds.size + 1))
    return publicIds.get(id)
  }
  const nodes = new Map()
  for (const n of knowledge.nodes) {
    if (!permitted(n)) continue
    if (n.status !== 'confirmed' && !(n.generated && n.id.startsWith('case:'))) continue
    if (!validText(n.label, safe) && !/^片段 \d+$/.test(n.label)) continue
    nodes.set(n.id, n)
    labels.set(n.id, n.label)
    if (n.owner) {
      if (!children.has(n.owner)) children.set(n.owner, [])
      children.get(n.owner).push(n)
    }
  }
  const belongs = new Map()
  for (const group of knowledge.groups) {
    if (!permitted(group)) continue
    if (!nodes.has(group.parent) || nodes.get(group.parent).owner) continue
    for (const id of group.children)
      if (nodes.has(id) && !nodes.get(id).owner && id !== group.parent) belongs.set(id, group.parent)
  }
  function items(id) {
    return (children.get(id) || []).map((n) => {
      const { image, generated, cue, detail, mark, deltaLabel, spoken, mood } = media.get(n.id) || {}
      const time = n.formula || n.variable ? publicTime.get(n.refs[0]?.sourceId) : cue
      // Spoken interpretations of a rule have not been checked against the
      // underlying document. Attribute only the public caption. Never change
      // an evidence span, a formula, a quoted question, or an authored note.
      const reported =
        spoken &&
        n.role === 'claim' &&
        !n.formula &&
        !n.variable &&
        /法律(?:规定|强制|效力|约束)|法规(?:规定|要求)|国家标准|强制性标准|推荐性标准|依法(?:应当|必须)|条例(?:规定|要求)|(?:保护规划|规范性文件)要求/u.test(
          n.label,
        ) &&
        !/讲者|发言人|据称|据说|有人说|听说|[？?]|^(?:“|「|如果|假设|是否)/u.test(n.label)
      const caption = reported ? '讲者称，' + n.label : n.label
      visible.add(n.id)
      return {
        id: key(n.id),
        text: reported && validText(caption, safe) ? caption : n.label,
        role: n.role,
        ...(n.formula ? { formula: n.formula } : {}),
        ...(n.variable ? { variable: n.variable } : {}),
        ...(image ? { image, generated: !!generated } : {}),
        ...(base.reactions !== false && isGesture(mood) && !n.names ? { mood } : {}),
        ...(mark ? { mark, deltaLabel } : {}),
        ...(Number.isFinite(time) ? { cue: time } : {}),
        ...(detail && validText(detail, safe) ? { detail } : {}),
      }
    })
  }
  const branches = []
  for (const n of nodes.values()) {
    if (n.owner || belongs.has(n.id)) continue
    const id = key(n.id),
      members = items(n.id)
    const groups = members.length ? [{ id: 'body-' + id, label: '', items: members }] : []
    // The field has one zone depth. Preserve nested semantic edges, flatten
    // only the *display* of children of an explicitly approved group.
    for (const [child, parent] of belongs) {
      let top = parent,
        guard = belongs.size
      while (belongs.has(top) && guard-- > 0) top = belongs.get(top)
      if (top !== n.id) continue
      visible.add(child)
      groups.push({ id: key(child), label: labels.get(child), items: items(child) })
    }
    if (!groups.length && !n.generated && !n.refs.length && topics.find((t) => t.id === n.id)?.points?.length)
      continue
    visible.add(n.id)
    branches.push({
      id,
      label: n.label,
      side: branches.length % 2 ? 1 : -1,
      groups,
      role: n.role,
      core: n.core,
    })
    weights[id] = Math.min(1, (n.score || 0) / 100 + (n.core ? 0.2 : 0) + (n.coverage ? 0.15 : 0))
  }
  for (const [old, next] of Object.entries(knowledge.aliases || {})) {
    if (visible.has(next) && publicIds.has(old)) aliases[key(old)] = key(next)
  }
  const links = []
  for (const e of knowledge.edges) {
    if (!permitted(e)) continue
    if (
      e.status !== 'confirmed' ||
      !Object.hasOwn(relationLabels, e.kind) ||
      !visible.has(e.from) ||
      !visible.has(e.to)
    )
      continue
    links.push({ from: key(e.from), to: key(e.to), kind: e.kind, label: relationLabels[e.kind] })
  }
  const references = commonReferences(knowledge.nodes, knowledge.edges, rows, actions).filter(
    (e) => visible.has(e.from) && visible.has(e.to),
  )
  for (const e of references) links.push({ from: key(e.from), to: key(e.to), kind: e.kind, label: e.label })
  const active = visible.has(knowledge.activeId)
    ? key(knowledge.activeId)
    : visible.has(activeId)
      ? key(activeId)
      : null
  const preserved = Array.from(visible).some((id) => publicIds.get(id) === previous?.graph?.activeId)
  const last = branches.at(-1)
  const visibleNodes = new Map(Array.from(visible, (id) => [publicIds.get(id), nodes.get(id)]))
  const display = (routeBook ? organizeThreads : collectSubjects)({
    branches,
    nodes: visibleNodes,
    evidence,
    links,
    actions,
    protect,
    previous: previous?.graph,
    routeBook,
    bonds: previous?.bonds ?? restoredBonds,
    review,
    relationReview: previous?.lastRelationReview === relationReview ? undefined : relationReview,
    active,
    key,
    safe,
  })
  const revisit = returnTarget(rows.at(-1), evidence, display.branches, visibleNodes)
  if (revisit && !revisit.collection) revisit.revisit = true
  // Unanchored topic images are siblings of the published text. Add them
  // after grouping so they cannot count as claims in a structure review.
  function topicPhoto(id) {
    const node = visibleNodes.get(id)
    const photo = node && media.get(node.id)
    if (photo?.image)
      return { id: key('photo:' + node.id), text: '', image: photo.image, generated: !!photo.generated }
  }
  for (const branch of display.branches) {
    const photo = topicPhoto(branch.id)
    if (photo) {
      const body = branch.groups.find((group) => !group.label)
      if (body) body.items.push(photo)
      else branch.groups.unshift({ id: 'body-' + branch.id, label: '', items: [photo] })
    }
    for (const group of branch.groups) {
      const image = group.label && topicPhoto(group.id)
      if (image) group.items.push(image)
    }
  }
  const sceneMode = stageMode(base.sceneMode)
  function sourceFor(item) {
    const node = visibleNodes.get(item.id)
    if (node?.refs.length !== 1 || node.names || media.get(node.id)?.attributed === false) return
    return evidence.get(node.refs[0].sourceId)
  }
  const graph = {
    engineVersion: 2,
    title: validText(base.title, safe) ? base.title : '现场记录',
    theme: base.theme,
    sceneMode,
    reactions: base.reactions !== false,
    dark: base.dark,
    colors: base.colors,
    cover: validText(base.title, safe) ? base.cover : undefined,
    branches: sceneBranches(display.branches, sceneMode, sourceFor),
    ...(display.bridge && !revisit ? { bridge: display.bridge } : {}),
    ...(routeBook ? { connections: regionLinks(display.branches, links, display.connections) } : {}),
    ...(display.affinities?.length ? { affinities: display.affinities } : {}),
    links,
    weights: { ...weights, ...display.weights },
    aliases,
    activeId:
      revisit?.id ||
      active ||
      (preserved ? previous.graph.activeId : null) ||
      last?.groups.at(-1)?.items.at(-1)?.id ||
      last?.id,
  }
  // No new revision on a status refresh, idle clock tick or editor keystroke.
  const signature = JSON.stringify(graph)
  const same = signature === previous?.signature
  graph.revision = (previous?.graph?.revision || 0) + 1
  const priorCores = new Set(previous?.graph?.branches?.filter((b) => b.core).map((b) => b.id))
  const cores = graph.branches.filter((b) => b.core).map((b) => b.id)
  // Private trace, never attached to a public graph or a room payload.
  const diagnostics = {
    subjects: display.subjects,
    topics: [...nodes.values()]
      .filter((n) => !n.owner && visible.has(n.id))
      .map((n) => ({
        id: key(n.id),
        score: n.score,
        core: n.core,
        coverage: n.coverage,
      })),
    cores,
    promoted: cores.filter((id) => !priorCores.has(id)),
    retired: [...priorCores].filter((id) => !cores.includes(id)),
    relations: {
      proposals: proposals.length,
      confirmed: knowledge.edges.length,
      pending: knowledge.pending.length,
      rejected: knowledge.rejected.map((r) => r.reason),
      visible: links.length - references.length,
      references: references.length,
    },
  }
  return {
    graph: same ? previous.graph : graph,
    knowledge,
    references,
    publicIds,
    signature,
    diagnostics,
    architecture: display.architecture,
    lastRelationReview: relationReview,
    relationPoints: display.relationPoints,
    relationAudit: display.relationAudit,
    bonds: display.bonds,
  }
}
