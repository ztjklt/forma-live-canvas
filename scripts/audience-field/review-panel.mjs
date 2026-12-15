// Opt-in, post-session annotation for the two-version player. The only
// allowed titles are those actually displayed in this public recording.
// No source text, evidence, receipt or model output can become a caption.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const meanings = {
  compare: '对照',
  support: '支持',
  example: '举例',
  contains: '包含',
  cause: '导致',
  parallel: '并列',
  application: '应用',
  sequence: '先后',
}
const labels = {
  internal: '新增区内关系',
  cross: '新增跨区关系',
  corroborates: '已有关系',
  pending: '待核',
  affinity: '仅供布局参考',
  rejected: '驳回',
}
const explanations = {
  'reversed-step': '步骤方向相反',
  'reversed-direction': '方向与原句相反',
  'unclear-direction': '方向未确定',
  'reversed-case': '举例方向相反',
  contested: '包含疑问、条件或否定',
  stale_evidence: '未引入新证据',
  'stale-evidence': '未引入新证据',
  quote_length: '摘录长度不合要求',
  quote_not_verbatim: '引文无法逐字对齐',
  'no-explicit-cue': '未核到对应关系表达',
  'unresolved-endpoint': '证据未覆盖两端',
  'context-only': '仅能推断',
  'unproven-direction': '推测的方向缺少依据',
  'presentation-only': '属于讲述安排',
  'narrative-only': '只有讲述顺序',
  'insufficient-cause': '因果依据不足',
  'case-too-far': '例证距离过远',
  'case-not-named': '例子指向不明',
  'case-not-grounded': '未定位案例',
  'ambiguous-quote': '引文定位不唯一',
  'same-claim': '相同主张',
  'same-points': '相同要点',
  explicit: '原句核验通过',
  conflict: '存在相反方向的关系',
  'stale-version': '来源已变化',
}
const reviews = { valid: '成立', weak: '线索', invalid: '不成立', unknown: '无法核实' }
export function reviewPanel(dir, auditFile, annotations, revisionFile) {
  if (!auditFile && !annotations) return []
  const read = (f) => JSON.parse(readFileSync(f, 'utf8'))
  const { summary, rows } = read(auditFile),
    notes = read(annotations)
  assert.ok(summary.complete && summary.replayMatched)
  assert.equal(rows.length, summary.proposed)
  assert.equal(notes.length, rows.length)
  const frames = read(join(dir, 'timeline.json'))
  const revisions = new Map()
  if (revisionFile) {
    const revision = read(revisionFile)
    const events = read(join(dir, 'projection.json'))
    assert.equal(revision.traces.length, events.length)
    revision.traces.forEach((step, i) => {
      assert.equal(step.at, events[i].audioMs)
      assert.equal(step.kind, events[i].kind)
      for (const item of step.audit || []) {
        assert.ok(Object.hasOwn(labels, item.status))
        const key = step.serial + '.' + (item.index + 1)
        assert(!revisions.has(key))
        revisions.set(key, item.status)
      }
    })
    assert.equal(revisions.size, rows.length)
  }
  const captions = new Set()
  for (const frame of frames)
    for (const b of frame.graph?.branches || [])
      for (const g of b.groups) for (const p of g.items) captions.add(p.text)
  return rows.map((r, i) => {
    const [id, grade, why] = notes[i]
    assert.equal(id, r.id)
    const revised = revisions.get(id)
    if (revisionFile) assert.ok(revised)
    assert.ok(Object.hasOwn(reviews, grade) && Object.hasOwn(labels, r.verdict))
    assert.ok(typeof why === 'string' && why.length < 160 && !/[<>\p{Cc}\p{Cf}]/u.test(why))
    const pair = r.from && r.to && captions.has(r.from) && captions.has(r.to)
    const kind = Object.hasOwn(meanings, r.kind) ? meanings[r.kind] : '未定位'
    const at = Math.ceil((r.at + 400) / 100) / 10
    const via = r.suggested === true ? '检索提示' : r.suggested === false ? '自主选点' : ''
    return {
      at,
      n: i + 1,
      kind,
      via,
      a: pair ? r.from : '',
      b: pair ? r.to : '',
      grade,
      label: reviews[grade],
      why,
      status: labels[r.verdict],
      revised: labels[revised],
      revisedAdded: revised === 'internal' || revised === 'cross',
      existing: revised === 'corroborates',
      reason: explanations[r.reason] || '未符合核验条件',
      added: r.verdict === 'internal' || r.verdict === 'cross',
    }
  })
}
