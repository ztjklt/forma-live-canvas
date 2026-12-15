// Read an existing listen.mjs event log. Candidate generation never sees a future final.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Ignore changes to speech pauses only. Keep signs, decimals, spacing, and variable case.
const normalize = (text) => text.replace(/[，。！？；]/gu, '').trim()
const boundaries = /[，。！？；]/gu
const median = (values) => {
  if (!values.length) return null
  const ordered = values.toSorted((a, b) => a - b)
  return (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2
}

export function audit(events, count) {
  if (!Number.isSafeInteger(count) || count < 1) throw Error('count must be a positive integer')
  const active = new Map()
  const results = []
  let partials = 0,
    finals = 0,
    covered = 0,
    abandoned = 0
  for (const { kind, text, at, id } of events) {
    if (kind === 'reconnect' || kind === 'start') {
      abandoned += active.size
      active.clear()
      continue
    }
    if (!['partial', 'final'].includes(kind)) continue
    const segment = active.get(id) ?? { recent: [], proposed: new Map() }
    if (kind === 'final') {
      finals++
      if (segment.proposed.size) covered++
      const final = normalize(text)
      for (const [prefix, firstAt] of segment.proposed) {
        if (firstAt > at) throw Error('invalid log order for ' + id)
        results.push({ id, prefix, firstAt, finalAt: at, retained: final.startsWith(prefix) })
      }
      active.delete(id)
      continue
    }
    partials++
    active.set(id, segment)
    if (segment.recent.at(-1)?.text === text) continue
    segment.recent.push({ text, normalized: normalize(text) })
    if (segment.recent.length > count) segment.recent.shift()
    if (segment.recent.length < count) continue
    for (const boundary of text.matchAll(boundaries)) {
      const prefix = normalize(text.slice(0, boundary.index))
      if ([...prefix].length < 6 || segment.proposed.has(prefix)) continue
      if (segment.recent.every((row) => row.normalized.startsWith(prefix))) segment.proposed.set(prefix, at)
    }
  }
  const kept = results.filter((r) => r.retained)
  return {
    stats: {
      count,
      partials,
      finals,
      abandoned: abandoned + active.size,
      covered,
      proposed: results.length,
      retained: kept.length,
      revised: results.length - kept.length,
      medianLeadMs: median(kept.map((r) => r.finalAt - r.firstAt)),
    },
    results,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const log = process.argv.slice(2).find((arg) => arg !== '--details') ?? 'output/口述公式实测/asr.ndjson'
  const events = readFileSync(log, 'utf8').trim().split(/\r?\n/).map(JSON.parse)
  const trials = [1, 2, 3, 4].map((n) => audit(events, n))
  const verbose = process.argv.includes('--details')
  console.log(JSON.stringify(verbose ? trials : trials.map((t) => t.stats), null, 2))
}
