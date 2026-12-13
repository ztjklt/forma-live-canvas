import { relationRows } from './relations.js'

export const noteLimit = 60
const size = (text) => Array.from(text).length
export function brainstormSources(records = [], ideas = []) {
  const speech = relationRows(records).map(({ text, index, speaker, at }) => ({
    key: 'r' + index,
    index,
    text,
    speaker,
    at,
  }))
  const audience = ideas
    .filter((i) => i?.id && i.text?.trim())
    .map(({ id, text, group }) => ({
      ...(group ? { group } : {}),
      key: 'i' + id,
      ideaId: id,
      text: text.trim(),
    }))
  return [...speech, ...audience]
}

// Selection is opt-in. A revised or deleted source invalidates its old draft,
// even when another speaker now occupies that same transcript position.
export function checkNote(sources, draft) {
  const source = sources.find((s) => s.key === draft.key)
  if (!source || source.text !== draft.original || source.speaker !== draft.speaker || source.at !== draft.at)
    return { error: '来源有变，请移除后重新选择。' }
  const text = draft.text.trim()
  if (!text || !source.text.includes(text)) return { error: '请保留一段连续原话。' }
  if (size(text) > noteLimit) return { error: '请从原话中保留不超过 60 字的连续片段。' }
  return { ...source, text, group: draft.group?.trim() || '未分类' }
}

export function brainstormCard(label, notes) {
  if (
    notes.length < 2 ||
    notes.length > 6 ||
    notes.some((n) => n.error || !n.text) ||
    new Set(notes.map((n) => n.key)).size !== notes.length
  )
    return null
  const groups = new Map()
  for (const n of notes) {
    if (!groups.has(n.group)) groups.set(n.group, [])
    const { text, group, speaker, at, ideaId } = n
    groups.get(group).push({ text, group, speaker, at, ideaId })
  }
  return {
    kind: 'brainstorm',
    source: '头脑风暴',
    id: 'brainstorm-' + notes.map((n) => n.key).join('-'),
    label: label.trim() || '想法便签',
    indices: notes
      .map((n) => n.index)
      .filter(Number.isInteger)
      .sort((a, b) => a - b),
    items: [...groups.values()].flat(),
  }
}
export function pollIdeas(notes, ideas = []) {
  const existing = new Set(ideas.map((i) => i.text.trim()))
  return [
    ...new Set(
      notes.filter((n) => !n.error && Number.isInteger(n.index) && !existing.has(n.text)).map((n) => n.text),
    ),
  ]
}

export function brainstormFrame(card, showNames = true) {
  return {
    kind: 'brainstorm',
    source: '头脑风暴',
    label: card.label,
    items: card.items.map(({ text, group, speaker, at, ideaId, audience }) => ({
      text,
      group,
      ...(ideaId || audience ? { audience: true } : {}),
      ...(showNames && speaker ? { speaker } : {}),
      ...(at ? { at } : {}),
    })),
  }
}
