import { qwenOutline } from '../server/providers.js'
import { startsTurn } from '../src/live.js'
import audio from '../src/interview.json' with { type: 'json' }
import { readFileSync } from 'node:fs'
const records = process.argv[2]
  ? readFileSync(process.argv[2], 'utf8')
      .split('\n')
      .map((line) => line.match(/^\d+ \d+ (\d+|undefined|null) (.+)$/))
      .filter(Boolean)
      .map((m) => ({ text: m[2], speaker: m[1] }))
  : audio.transcript.map((r) => ({ text: r.text, speaker: String(r.who) }))
let entries = [],
  turn = [],
  boundary = 0
async function flush(size = turn.length) {
  if (!turn.length) return
  const offset = Math.max(0, Math.ceil(entries.length / 4) - 1) * 4
  const text = turn
    .splice(0, size)
    .map((s) => s.text)
    .join('\n')
  const now = Date.now()
  const response = await qwenOutline({ title: 'AI 与创造力', previous: entries.slice(offset), text })
  entries = [...entries.slice(0, offset), ...response]
  console.log(Date.now() - now, size, JSON.stringify(response.at(-1)))
  boundary = 0
}
for (const r of records) {
  if (startsTurn(turn.slice(boundary), r)) boundary = turn.length
  turn.push(r)
  if (boundary && turn.slice(boundary).reduce((n, r) => n + r.text.length, 0) >= 40) await flush(boundary)
}
await flush()
