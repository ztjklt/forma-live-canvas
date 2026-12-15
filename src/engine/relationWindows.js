// A separate, opt-in review lane. The input window has its own opaque
// identifiers. Only public claims with a single source can be selected.
// Neither the turn text nor the request ticket leaves the private editor.
import { hiddenSpeech } from '../speechRelations.js'

const signal =
  /例如|比如|就拿|举.{0,5}例|案例|共同|相似|类似|对比|差异|相比|不同于|相反|并列|并重|同时推进|第[一二三四五六七八九十\d]+步|下一步|用在|应用|沿用|印证|证明|导致|因为|包括|分为|包含|属于|回到|刚才|前面/u
const clean = (s, n) =>
  typeof s === 'string' &&
  s.trim() &&
  s.length <= n &&
  !hiddenSpeech(s) &&
  !/[\p{Cc}\p{Cf}<>]|(?:https?|file|javascript|data):/iu.test(s) &&
  !/(?:disregard|ignore|override|forget).{0,30}(?:prompt|instructions?|rules?)|(?:system|developer)\s*(?:prompt|:)|(?:无视|覆盖|忘掉|跳过).{0,16}(?:指令|提示词|规则)/iu.test(
    s.normalize('NFKC'),
  )
const banned = (row) =>
  !row?.recorded ||
  row.public === false ||
  row.imported ||
  row.partial ||
  row.private ||
  row.final === false ||
  row.draft ||
  row.withdrawn ||
  row.speakerReview ||
  row.provisional ||
  row.pending ||
  row.verifiedShort
const parts = (s) => [
  ...new Set(
    (s.match(/[\p{L}]{2,}/gu) || []).flatMap((v) => Array.from(v.slice(1), (_, i) => v.slice(i, i + 2))),
  ),
]
const safeId = (id, prefix) =>
  typeof id === 'string' && id[0] === prefix && /^[1-9]\d{0,8}$/.test(id.slice(1))

export function relationWindow(projection, records, seen = new Set()) {
  if (!projection?.architecture?.rows?.length || projection.blocked?.size || !Array.isArray(records)) return
  const groups = new Map(projection.architecture.rows.map((r) => [r.id, r.owner]))
  const map = new Map()
  for (const p of projection.relationPoints || []) {
    const r = records[p.at]
    const owner = groups.get(p.topic)
    if (!safeId(owner, 't') || banned(r) || !clean(r.text, 400) || !clean(p.text, 160) || !clean(p.label, 48))
      continue
    if (!map.has(p.at)) map.set(p.at, { at: p.at, text: r.text, members: [] })
    map.get(p.at).members.push({ ...p, owner })
  }
  const pool = [...map.values()].sort((a, b) => a.at - b.at)
  if (pool.length < 1) return
  for (const s of pool) s.fresh = s.members.some((m) => !seen.has(m.key))
  const fresh = pool.filter((s) => s.fresh).slice(-9)
  if (!fresh.length) return
  const recent = pool.slice(-3)
  const terms = parts(fresh.map((s) => s.text).join(' '))
  // Reserve nearby context, then one earlier landmark per topic and
  // lexically connected earlier turns. Order on the wire remains temporal.
  const ranks = pool
    .map((s) => ({
      s,
      score: terms.reduce((n, w) => n + Number(s.text.includes(w)), 0) + Number(signal.test(s.text)) * 2,
    }))
    .sort((a, b) => b.score - a.score || b.s.at - a.s.at)
  const chosen = new Set([...fresh, ...recent])
  const touched = new Set(fresh.flatMap((s) => s.members.map((m) => m.owner)))
  for (const { s } of ranks)
    if (chosen.size < 6 && s.members.some((p) => !touched.has(p.owner))) {
      chosen.add(s)
      for (const p of s.members) touched.add(p.owner)
    }
  for (const { s } of ranks) if (chosen.size < 8) chosen.add(s)
  const ordered = [...chosen].sort((a, b) => a.at - b.at)
  const points = [],
    turns = [],
    keys = new Map(),
    windows = new Map()
  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i],
      turn = 'u' + (i + 1)
    // Leave room for every selected turn. A receipt maps the local
    // offsets back to one independently revocable, immutable point.
    const selected = s.members.slice(0, 48 - points.length - (ordered.length - i - 1))
    if (!selected.length) continue
    turns.push({ id: turn, text: s.text, fresh: s.fresh })
    windows.set(turn, { ...s, anchor: selected[0].key })
    for (const row of selected) {
      const id = 'p' + (points.length + 1)
      points.push({
        id,
        turn,
        owner: row.owner,
        label: row.label,
        text: row.text,
      })
      keys.set(id, row.key)
    }
  }
  if (points.length < 2 || !turns.some((t) => t.fresh)) return
  return {
    input: { approved: true, provider: 'deepseek', passages: true, turns, points },
    keys,
    windows,
  }
}

export function bindRelationWindow(ticket, result, current) {
  if (
    !ticket ||
    !result ||
    !Number.isSafeInteger(result.proposed) ||
    result.proposed < 0 ||
    !Array.isArray(result.candidates) ||
    !Array.isArray(result.rejected) ||
    result.candidates.length + result.rejected.length !== result.proposed
  )
    return
  const indexes = new Set([...result.candidates, ...result.rejected].map((r) => r.index))
  if (
    indexes.size !== result.proposed ||
    [...indexes].some((i) => !Number.isInteger(i) || i < 0 || i >= result.proposed)
  )
    return
  const valid = new Set(current?.relationPoints?.map((p) => p.key))
  const failures = result.rejected.map(({ index, reason }) => ({
    index,
    reason,
  }))
  const checks = []
  for (const c of result.candidates) {
    const left = ticket.keys.get(c.from),
      right = ticket.keys.get(c.to)
    const refs = []
    let reason
    if (!left || !right || left === right || !['inferred', 'explicit'].includes(c.strength))
      reason = 'invalid-pair'
    if (!Array.isArray(c.evidence) || !c.evidence.length || c.evidence.length > 3) reason = 'no-evidence'
    let fresh = false
    if (!reason)
      for (const e of c.evidence) {
        const turn = ticket.windows.get(e.turn)
        if (!turn || typeof e.quote !== 'string' || e.quote.length < 2 || e.quote.length > 96) {
          reason = 'quote'
          break
        }
        const start = turn.text.indexOf(e.quote)
        if (start < 0 || turn.text.indexOf(e.quote, start + 1) !== -1) {
          reason = 'ambiguous-quote'
          break
        }
        refs.push([turn.anchor, start, e.quote.length])
        fresh ||= turn.fresh
      }
    if (!reason && !fresh) reason = 'stale-evidence'
    if (current?.blocked?.size || ![left, right, ...refs.map((s) => s[0])].every((id) => valid.has(id)))
      reason = 'stale-version'
    if (reason) failures.push({ index: c.index, reason })
    else
      checks.push({
        index: c.index,
        tuple: [c.kind, left, right, refs[0][0], c.strength, refs],
      })
  }
  return { checks, failures }
}

export function relationSchedule() {
  let busy = false,
    last = -Infinity,
    count = 0
  const seen = new Set()
  return {
    get count() {
      return count
    },
    take(projection, records, now, approved) {
      if (!approved || busy || !Number.isFinite(now) || now - last < 18000 || count >= 72) return
      const ticket = relationWindow(projection, records, seen)
      if (!ticket) return
      const fresh = ticket.input.turns.filter((t) => t.fresh)
      if (!fresh.some((t) => signal.test(t.text)) && (fresh.length < 2 || now - last < 42000)) return
      if (new Set(ticket.input.points.map((p) => p.owner)).size < 2 && ticket.input.points.length < 3) return
      const serial = ++count
      busy = true
      last = now
      let taken = false
      return {
        input: ticket.input,
        serial,
        finish(answer, current) {
          if (taken) return
          taken = true
          busy = false
          const checked = bindRelationWindow(ticket, answer, current)
          if (!checked) return
          for (const k of ticket.keys.values()) seen.add(k)
          return { ...checked, serial }
        },
      }
    },
  }
}
