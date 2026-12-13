// Deliberately omit room, participant, draft and speaker fields from public scenes.
export function pollFrame(card) {
  return {
    label: card.label,
    options: card.options.map(({ label, count }) => ({ label, count })),
  }
}

export function pollResult(round) {
  if (!round || round.open !== false) return null
  return {
    id: 'poll-' + round.id,
    kind: 'poll',
    source: '现场投票',
    ...pollFrame(round),
    shown: false,
  }
}

export function totalVotes(options) {
  return options.reduce((sum, item) => sum + item.count, 0)
}

// Tags are presenter-supplied. Whitespace and punctuation alone never create
// a tag or count towards the limit.
export function wallGroups(value) {
  const groups = value
    .split(/[、，,；;\n]/u)
    .map((g) => g.trim())
    .filter(Boolean)
  if (
    groups.length < 2 ||
    groups.length > 4 ||
    groups.includes('未分类') ||
    groups.some((g) => Array.from(g).length > 8) ||
    new Set(groups).size !== groups.length
  )
    return []
  return groups
}

// Do not persist room IDs, ownership, client flags or edit sequence numbers.
// A change to a previously presented idea makes it eligible for review again.
export function mergeNotes(ideas, items) {
  const incoming = new Map(items.map((i) => [i.key, i]))
  let changed = false
  const merged = ideas.map((idea) => {
    const update = incoming.get(idea.id)
    if (!update || idea.curated || (update.text === idea.text && update.group === (idea.group || '')))
      return idea
    changed = true
    return { ...idea, text: update.text, group: update.group, shown: false }
  })
  return changed ? merged : ideas
}
