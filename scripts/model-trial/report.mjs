import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { replay, source, dest } from './fixtures.mjs'
const expanded = process.argv.includes('--expanded')
const out = expanded ? 'previews/混合模型试跑' : 'previews/模型横评'
const jobs = replay()
const labels = {
  ds: 'DeepSeek Flash + Pro',
  luna: 'GPT-6 Luna',
  lite: 'Gemini 3.5 Flash-Lite',
  flash: 'Gemini 3.8 Flash',
  astra: 'GPT-6.3 Astra',
  ...(expanded && {
    sol0: 'GPT-6 Sol · none',
    sol: 'GPT-6.2 Sol · low',
    hydrogen: 'Gemini 4 Hydrogen',
    neon: 'Gemini 4 Neon',
  }),
}
const ids = Object.keys(labels)
const read = (f) => JSON.parse(readFileSync(f, 'utf8'))
const original = read(join(source, 'report.json'))
const trials = readdirSync(dest)
  .filter((f) => f.endsWith('.json'))
  .map((f) => read(join(dest, f)))
  .filter((t) => ids.includes(t.id))
const group = (key) => ids.map((id) => trials.find((r) => r.name === key && r.id === id))
const sum = (a, f) => a.reduce((acc, x) => acc + f(x), 0)
const median = (a) => {
  const v = [...a].sort((a, b) => a - b)
  return (v[Math.floor(a.length / 2)] + v[Math.floor((a.length - 1) / 2)]) / 2
}
const round = (n) => +n.toFixed(7)
const usd = 6.7
const workload = {
  answer: original.byModel['deepseek-flash'].calls,
  review: original.reviews,
  relations: original.relationCalls,
}
assert.equal(
  sum(Object.values(workload), (n) => n),
  original.usage.calls,
)
for (const key of new Set(trials.map((r) => r.name))) {
  const rows = group(key)
  assert(
    rows.every((r) => r?.digest && !r.issue && r.usage.calls === 1 && r.usage.unpriced === 0),
    key,
  )
  assert.equal(new Set(rows.map((r) => r.digest)).size, 1, key)
}
const summary = ids.map((id) => {
  const items = trials.filter((r) => r.id === id)
  const stages = {}
  for (const [task, n] of Object.entries(workload)) {
    const rs = items.filter((r) => r.name.startsWith(task))
    assert.equal(rs.length, { answer: 10, review: 3, relations: 21 }[task])
    const [i, o] = {
      ds: task === 'answer' ? [2, 8] : [9, 27],
      luna: [0.125, 0.5],
      lite: [0.3, 2.5],
      flash: [0.75, 3.75],
      astra: [10, 40],
      sol: [2.5, 10],
      sol0: [2.5, 10],
      neon: [3, 15],
      hydrogen: [1.5, 7.5],
    }[id]
    const cost = sum(rs, (r) => r.usage.cost)
    const mult = id === 'ds' ? 1 : usd
    const cold = sum(rs, (r) => r.counts.input * i + r.counts.output * o) / 1e6
    stages[task] = {
      samples: rs.length,
      fullCalls: n,
      observed: round(cost),
      ms: median(rs.map((r) => r.ms)),
      input: sum(rs, (r) => r.counts.input),
      output: sum(rs, (r) => r.counts.output),
      cacheRead: sum(rs, (r) => r.counts.read),
      cacheWrite: sum(rs, (r) => r.counts.write),
      cny: round((cost * mult * n) / rs.length),
      noReadCny: round((cold * mult * n) / rs.length),
    }
  }
  const links = items.filter((r) => r.name.startsWith('relations'))
  const audit = links.flatMap((r) => r.audit)
  const status = (k) => audit.filter((x) => x.status === k).length
  const proposed = sum(links, (r) => r.proposed)
  assert.equal(audit.length, proposed)
  const drafts = items.filter((r) => r.name.startsWith('answer'))
  const full = sum(Object.values(stages), (s) => s.cny)
  const cold = sum(Object.values(stages), (s) => s.noReadCny)
  const proposals = items
    .filter((r) => r.name.startsWith('review'))
    .sort((a, b) => a.at - b.at)
    .map((o) => o.groups.length)
  return {
    id,
    label: labels[id],
    effort: items[0].effort || 'disabled',
    stages,
    proposed,
    inside: status('internal'),
    cross: status('cross'),
    held: status('pending'),
    rejected: status('rejected'),
    repeat: status('corroborates'),
    points: sum(drafts, (r) => r.approved.length),
    proposals,
    full: round(full),
    cold: round(cold),
    hour: round((full * 3600) / original.duration),
    example: items.find((t) => t.name === 'readFirst41').reading,
  }
})
const speaker = [40, 41, 30, 36, 2, 0].map((ref) => ({
  speech: jobs.get('answer' + ref).input.text,
  copies: group('copy' + ref)
    .filter((r) => !expanded || ['luna', 'sol', 'sol0', 'neon', 'hydrogen'].includes(r.id))
    .map((r) => ({ id: r.id, ...r.copy })),
}))
const cases = [0, 2, 15, 30, 36, 40, 41, 52, 53, 63].map((ref) => ({
  speech: jobs.get('answer' + ref).input.text,
  ref,
  results: group('answer' + ref).map(({ id, draft, approved, held, ms, route }) => ({
    id,
    draft,
    approved,
    held,
    ms,
    route,
  })),
}))
const data = {
  expanded,
  summary,
  usd,
  seconds: original.duration,
  workload,
  previous: original.usage.cost,
  speaker,
  cases,
}
mkdirSync(out, { recursive: true })
writeFileSync(join(dest, expanded ? '扩展汇总.txt' : '结果汇总.txt'), JSON.stringify(data, null, 2))
console.table(
  summary.map((s) => [s.label, s.full, s.cold, s.hour, s.stages.answer.ms, s.proposed, s.inside, s.cross]),
)
const tmpl = fileURLToPath(new URL('./review.html', import.meta.url))
writeFileSync(
  join(out, '选模型.html'),
  readFileSync(tmpl, 'utf8').replace(/\/\*EXPERIMENT\*\/\s*null/, () =>
    JSON.stringify(data).replaceAll('<', '\\u003c'),
  ),
)
