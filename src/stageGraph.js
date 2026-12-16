import { printFor } from './themeArt.js'
import { contrast, systemFor } from './visualSystem.js'
import { publicMap } from './publicMap.js'
import { projectionPolicy, stageRelations } from './stageRelations.js'
import { sceneBranches, stageMode } from './stageScenes.js'
import { isGesture } from './visuals.js'
import { hiddenSpeech } from './speechRelations.js'

// Only project the image itself. Never attach material metadata, prompt text
// or a URL supplied by a transcript to the public graph.
function artwork(src, theme) {
  if (
    typeof src === 'string' &&
    (/^data:image\/(?:svg\+xml|png|jpeg|webp|gif|avif);base64,/i.test(src) ||
      /^\/(art|relay)\/[\w-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(src))
  )
    return printFor(src, theme)
}

function palette(theme) {
  const colors = systemFor(theme)?.colors
  if (!colors) return { dark: theme === 'night' }
  const { primary, secondary, accent, extra, page } = colors
  return {
    dark: contrast(page, '#ffffff') > contrast(page, '#000000'),
    colors: [primary, secondary, accent, extra],
  }
}

// A topic can be a root branch one moment and a named group the next.
// Index both forms by the topic id so its points travel with it.
function indexTopics(graph) {
  const topics = new Map()
  for (const branch of graph?.branches || []) {
    const own = branch.groups.find((g) => !g.label)
    topics.set(branch.id, { ...branch, items: own?.items || [] })
    for (const group of branch.groups) {
      if (group.label) topics.set(group.id, group)
    }
  }
  return topics
}

function pointItems(id, points, old, photo, theme) {
  const available = old.filter((item) => item.id !== id + '-photo')
  const reserved = new Set()
  // Match unchanged text first, including after insertion and reordering.
  const matches = points.map((text) => {
    const match = available.find((item) => item.text === text && !reserved.has(item.id))
    if (match) reserved.add(match.id)
    return match
  })
  let serial = 0
  function allocate() {
    let next
    do next = id + '-p' + ++serial
    while (available.some((item) => item.id === next))
    return next
  }
  const items = points.map((text, i) => {
    const corrected = available[i]
    const prior = matches[i] || (corrected && !reserved.has(corrected.id) ? corrected : null)
    return { id: prior?.id || allocate(), text }
  })
  const image = artwork(photo?.src, theme)
  if (image) {
    const anchor = photo.anchor
      ? items.find((item) => item.text === photo.anchor)
      : items.length === 1
        ? items[0]
        : null
    if (anchor) anchor.image = image
    else items.push({ id: id + '-photo', text: '', image })
  }
  return items
}

// Input is the complete *publicMap*, never the studio session or a page of
// liveMap slots. Rebuild from the current public fields even on a correction,
// a retraction or a change in speaker privacy.
export function contentGraph(map, previous, theme = 'ink') {
  const prior = indexTopics(previous)
  const sceneMode = stageMode(map.sceneMode)
  const reactions = map.showReactions !== false
  let changed, regrouped
  const topics = map.outline.map(({ topicId, label, points }, i) => {
    const id = 'topic-' + (topicId || i)
    const old = prior.get(id)
    const items = pointItems(id, points, old?.items || [], map.photos?.[label], theme)
    const gesture = reactions && map.reactions?.[label]
    if (Number.isSafeInteger(gesture?.point) && items[gesture.point]?.text && isGesture(gesture.mood))
      items[gesture.point].mood = gesture.mood
    if (!old || label !== old.label) changed = id
    else {
      if (old.items.some((p) => p.text && !items.some((item) => item.id === p.id))) changed = id
      for (const item of items) {
        if (item.text && !old.items.some((p) => p.id === item.id && p.text === item.text)) changed = item.id
      }
    }
    return { id, label, items }
  })
  const { groups = [], revisit, spotlight, focus } = map.structure || {}
  const parents = new Map()
  const children = new Set()
  const synthetic = (label) => 'subject-' + label
  for (const group of groups) {
    const members = group.children.filter((i) => topics[i] && i !== group.head)
    if (!members.length) continue
    const at = topics[group.head] ? group.head : Math.min(...members)
    const id = topics[group.head]?.id || synthetic(group.label)
    const named = members.map((i) => topics[i])
    parents.set(at, { id, label: group.label, named })
    members.forEach((i) => children.add(i))
    const old = prior.get(id)?.groups?.filter((g) => g.label)
    if (old?.length !== named.length || named.some((g, i) => old[i].id !== g.id)) regrouped = id
  }
  const branches = []
  for (const [i, topic] of topics.entries()) {
    const parent = parents.get(i)
    if (!parent && children.has(i)) continue
    const { id, label } = parent || topic
    const own = children.has(i) ? [] : [{ id: 'body-' + id, label: '', items: topic.items }]
    branches.push({
      id,
      label,
      side: prior.get(id)?.side || (i % 2 ? 1 : -1),
      groups: own.concat(parent?.named || []),
    })
  }
  // A named emphasis is a peer until the public structure actually groups
  // other topics under it. Do not infer parenthood from a common purpose.
  const cue = spotlight || focus
  let highlighted
  if (cue?.label && cue.label !== map.title) {
    highlighted =
      topics[cue.index] ||
      topics.find((t) => t.label === cue.label) ||
      branches.find((b) => b.label === cue.label)
    if (!highlighted) {
      const id = synthetic(cue.label)
      highlighted = {
        id,
        label: cue.label,
        side: prior.get(id)?.side || (topics.length % 2 ? 1 : -1),
        groups: [],
      }
      branches.push(highlighted)
    }
  }
  const returned = topics[revisit?.topic]
  const activeId =
    returned?.items[revisit?.point]?.id ||
    returned?.id ||
    (spotlight && highlighted?.id) ||
    regrouped ||
    changed ||
    highlighted?.id
  return {
    title: map.title,
    theme,
    sceneMode,
    reactions,
    ...palette(theme),
    cover: artwork(map.cover, theme),
    branches,
    activeId,
  }
}

export function stageGraph(map, previous = null, theme = 'ink') {
  const graph = contentGraph(map, previous, theme)
  graph.branches = sceneBranches(graph.branches, graph.sceneMode)
  return stageRelations(graph, map, null, previous)
}

// Legacy projections lack the evidence index. Use a speaker only for an
// explicitly bound point or a unique, verbatim match in its topic.
function sceneSources(graph, live, policy) {
  if (live.needsReview || live.summaryReview || ['auto', 'brainstorm'].includes(graph.sceneMode)) return
  const sources = new Map()
  const index = indexTopics(graph)
  for (const [i, b] of live.outline.entries()) {
    const indices = live.sources?.[b.label]
    if (!Array.isArray(indices)) continue
    const topic = index.get('topic-' + (b.topicId || i))
    for (const [k, point] of topic?.items.entries() || []) {
      if (!point.text || !policy.safe(point.text)) continue
      const bound = b.pointSources?.[k]
      const matches = indices.includes(bound)
        ? [bound]
        : indices.filter((n) => live.records?.[n]?.text?.includes(point.text))
      if (matches.length !== 1) continue
      const order = matches[0]
      const row = live.records?.[order]
      if (
        !row ||
        row.private ||
        row.withdrawn ||
        row.partial ||
        row.final === false ||
        row.draft ||
        row.speakerReview ||
        !policy.safe(row.text) ||
        hiddenSpeech(row.text)
      )
        continue
      sources.set(point.id, { text: row.text, speaker: row.speaker, order })
    }
  }
  return (item) => sources.get(item.id)
}

export function publicStageGraph(live, hidden, previous, theme = live.theme || 'ink') {
  // Request relationship metadata for the full outline even if the legacy
  // display is currently on a detail page. Leave that view untouched.
  const structure = { groups: [], ...live.structure }
  const map = publicMap({ ...live, structure, overview: true }, hidden)
  const policy = projectionPolicy(live)
  if (map.structure) {
    const { focus, spotlight } = map.structure
    map.structure.groups = map.structure.groups.filter((g) => policy.safe(g.label))
    if (focus && !policy.concept(focus.label)) delete map.structure.focus
    if (spotlight && !policy.publicCue(structure.spotlight)) delete map.structure.spotlight
    if (live.needsReview || live.summaryReview) map.structure = { groups: [] }
  }
  const graph = contentGraph(map, previous, theme)
  graph.branches = sceneBranches(graph.branches, graph.sceneMode, sceneSources(graph, live, policy))
  return stageRelations(graph, map, live, previous, policy)
}
