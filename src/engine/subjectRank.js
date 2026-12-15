import { validRef } from './evidence.js'

// Subject membership is a view, never a merge of claims. Look up an alias
// only if BOTH terms occur on the approved surface, a live utterance names
// the equivalence explicitly, and no second expansion competes for it.
const retract = /作废|撤回|删除|删掉|不公开|请勿|保密|更正|说错|误写|与此无关|不要记录/u
const norm = (s) => s.replace(/[\p{P}\s]/gu, '')
const uncertain = /假设|也许|如果|可能|有人说|他说|她说|不是|并非|不再|据说|[?？“”]/u
export function subjectAliases(vocabulary, evidence, veto) {
  const aliases = new Map()
  const vocabularySet = new Set(vocabulary)
  for (const row of evidence.values()) {
    if (
      row.verifiedShort ||
      row.provisional ||
      veto.has(row.sourceId) ||
      uncertain.test(row.text) ||
      retract.test(row.text)
    )
      continue
    for (const m of row.text.matchAll(
      /([\p{Script=Han}A-Za-z]{3,24})[，,（(\s]*(?:的)?(?:简称(?:为)?|下文称作|缩写(?:为|是))\s*([\p{Script=Han}A-Za-z]{2,10})(?=[\s）)，,。；;、！!]|$)/gu,
    )) {
      const short = m[2]
      if (!vocabularySet.has(short)) continue
      const full = [...vocabularySet]
        .filter((term) => term.length > 2 && term !== short && m[1].endsWith(term))
        .sort((a, b) => b.length - a.length)[0]
      // Never guess an expansion from the last words of another noun.
      const prefix = full ? m[1].slice(0, -full.length) : null
      if (
        prefix == null ||
        !/^(?:我们把|这里的|我们所说的|这里说的|所谓的|本次的|这个|所谓|这里|这个词)?$/u.test(prefix)
      ) {
        aliases.set(short, null)
        continue
      }
      if (aliases.has(short) && aliases.get(short) !== full) aliases.set(short, null)
      else aliases.set(short, full)
    }
  }
  for (const [short, full] of aliases) if (aliases.has(full)) aliases.set(short, null)
  return aliases
}

// Presence of a heading or a navigation link alone MUST NOT reward a theme.
// Require distinct published assertions bound to non-overlapping live audio.
// Time is an upper-bounded exposure estimate, never a speaking-time invoice.
export function subjectEvidence(entries, evidence, links, canonical) {
  const facts = new Map(),
    seen = new Set()
  const owner = new Map()
  const order = new Map([...evidence.keys()].map((id, i) => [id, i]))
  for (const { branch, members } of entries) {
    owner.set(branch.id, branch.id)
    for (const point of members.slice(1)) {
      owner.set(point.id, branch.id)
      if (point.refs.length !== 1 || point.role === 'question' || /[?？]/u.test(point.label)) continue
      const ref = point.refs[0]
      if (!validRef(ref, evidence)) continue
      const row = evidence.get(ref.sourceId)
      if (
        row.provisional ||
        row.verifiedShort ||
        retract.test(row.text) ||
        row.decision?.action === 'hold' ||
        !Number.isFinite(row.beginMs) ||
        !Number.isFinite(row.endMs) ||
        row.endMs <= row.beginMs
      )
        continue
      const source = row.text.slice(ref.start, ref.end)
      const note = norm(point.label)
      if (note.length < 4 || retract.test(note)) continue
      // A quoted term inside a long paragraph cannot anchor an unrelated
      // point. Require another lexical witness from the published clause.
      let pairs = 0
      for (let k = 1; k < note.length && pairs < 2; k++) {
        if (source.includes(note.slice(k - 1, k + 1))) pairs++
      }
      if (pairs < 2) continue
      if (!facts.has(branch.id)) facts.set(branch.id, [])
      facts.get(branch.id).push({ row, source, note, raw: norm(row.text), ref })
      seen.add(row.sourceId)
    }
  }
  const meaningful = [...seen].map((key) => order.get(key)).sort((a, b) => a - b)
  const families = new Map()
  for (const [alias, full] of canonical) {
    if (!full) continue
    if (!families.has(full)) families.set(full, [full])
    families.get(full).push(alias)
  }
  const related = new Map()
  for (const link of links) {
    if (link.kind === 'reference') continue
    const a = owner.get(link.from),
      b = owner.get(link.to)
    if (!a || !b || a === b) continue
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      if (!related.has(u)) related.set(u, new Set())
      related.get(u).add(v)
    }
  }
  const now = Array.from(evidence.values()).at(-1)?.endMs
  return (term, hits) => {
    const variants = families.get(term) || [term]
    const votes = []
    for (const { branch } of hits) {
      for (const record of facts.get(branch.id) || []) {
        const { source, note, row } = record
        if (!variants.some((s) => source.includes(s))) continue
        const heading = variants.some((s) => branch.label.includes(s))
        if (!heading && !variants.some((s) => note.includes(s))) continue
        votes.push({ ...record, index: order.get(row.sourceId), id: branch.id, heading })
      }
    }
    votes.sort((a, b) => a.index - b.index)
    let end = -Infinity,
      ms = 0,
      returns = 0,
      last,
      streak = 0,
      promoted = false
    const raw = new Set(),
      notes = new Set(),
      owners = new Set(),
      headings = new Set()
    const refs = [],
      recent = []
    for (const { id, row, note, raw: text, heading, index, ref } of votes) {
      if (raw.has(text) || notes.has(note) || row.endMs <= end) continue
      const duration = Math.min(15000, row.endMs - Math.max(row.beginMs, end))
      if (duration < 300) continue
      if (last != null && index - last >= 3 && meaningful.some((i) => i > last && i < index)) returns++
      last = index
      end = row.endMs
      ms += duration
      refs.push(ref)
      raw.add(text)
      notes.add(note)
      owners.add(id)
      if (heading) headings.add(id)
      recent.push({ end, duration, id })
      while (recent[0]?.end <= end - 90000) recent.shift()
      const seconds = recent.reduce((n, v) => n + Math.min(v.duration, 90000 - (end - v.end)), 0)
      const linked = new Set(recent.flatMap((v) => [...(related.get(v.id) || [])]))
      const enough = recent.length >= 3 && (seconds >= 30000 || linked.size >= 2)
      streak = enough ? streak + 1 : 0
      if (streak >= 2) promoted = true
    }
    const turnsSince = meaningful.filter((i) => i > last).length
    const cooled = Number.isFinite(now) && now - end >= 30000 && turnsSince >= 3
    // Recurrent topics form the backbone even when no single window contains
    // the entire argument. Retain the hub with lower weight between visits.
    const repeated =
      ((returns >= 1 && notes.size >= 4) || (returns >= 2 && notes.size >= 3)) &&
      owners.size >= 3 &&
      ms >= 30000
    const identified = headings.size >= 2 && owners.size >= 2
    const core = identified && (repeated || (promoted && !cooled))
    return {
      core,
      cooled,
      points: notes.size,
      ms,
      returns,
      subjects: owners.size,
      refs,
      reason: !identified
        ? 'ambiguous'
        : repeated
          ? 'recurring'
          : promoted
            ? cooled
              ? 'retired'
              : 'sustained'
            : 'below_threshold',
    }
  }
}
