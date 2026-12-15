// Use the arrival clock so reconnects and the local second pass retain their real timing.
export function toTimeline(entries) {
  return entries.map(({ at, wall, event: e }) => {
    const row = { at: wall ?? at, sourceClock: at, id: e.id }
    if (e.final)
      return {
        ...row,
        kind: 'final',
        text: e.final,
        begin: Math.round(1000 * e.at),
        end: Math.round(1000 * e.to),
      }
    if (e.phrase) return { ...row, kind: 'phrase', phrase: e.phrase }
    if (e.partial) return { ...row, kind: 'partial', text: e.partial }
    return { ...row, kind: e.end ? 'done' : e.error ? 'reconnect' : e.ready ? 'start' : 'other' }
  })
}
