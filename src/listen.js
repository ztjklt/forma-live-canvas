// Vendors can send either deltas or new hypotheses. Neither is a transcript yet.
export function drafts() {
  const open = new Map()
  return (item) => {
    const id = item.id ?? 'current'
    if ('final' in item) open.delete(id)
    else if (typeof item.partial === 'string')
      open.set(id, item.replace ? item.partial : (open.get(id) || '') + item.partial)
    return [...open.values()].filter(Boolean).join(' ')
  }
}

export function clockLabel(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0))
  return [...(value >= 3600 ? [Math.floor(value / 3600)] : []), Math.floor(value / 60) % 60, value % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}
export function transcriptText(records) {
  return records
    .map((r) => [r.to ? r.at + ' – ' + r.to : r.at, r.speaker, r.text].filter(Boolean).join('　'))
    .join('\n\n')
}

// Local embeddings have one worker's lifetime. Avoid silently assigning a new
// voice to an old number after a reconnect, a pause or another file import.
export function speakerSession(records, highWater = 0) {
  for (const row of records) {
    const number = /^发言人(\d+)$/.exec(row.speaker)?.[1]
    if (number && Number.isSafeInteger(+number)) highWater = Math.max(highWater, +number)
  }
  let offset = highWater
  const seen = new Set()
  return {
    restart() {
      offset = highWater
      seen.clear()
    },
    identify(number, review) {
      if (!number) return { speaker: '', review, highWater }
      const id = offset + number
      highWater = Math.max(highWater, id)
      if (offset && !seen.has(id)) review ||= 'restart'
      seen.add(id)
      return { speaker: '发言人' + id, review, highWater }
    },
  }
}
