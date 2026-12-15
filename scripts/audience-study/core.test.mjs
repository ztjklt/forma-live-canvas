import assert from 'node:assert/strict'
import test from 'node:test'
import '../blind-study/core.js'
import './core.js'
const S = ExploreStudy
// Unit fixtures stay in memory. No generated scores enter the package.
const synthetic = () => ({
  schema: 'explore-1',
  simulation: false,
  display: 'unit only',
  version: 'fixture',
  volume: 0.8,
  frozenAt: '2025-02-01T00:00:00Z',
  scenes: S.categories.map((category, i) => ({
    category,
    authorized: true,
    approved: true,
    unseen: true,
    enrolledAt: '2025-02-02T00:00:00Z',
    term: '词' + i,
    termLabel: '词' + i,
    observation: '例证',
    shift: '后来',
    decision: '决定',
    title: '主题',
    context: '场景',
    prompt: '解释',
    claim: '补充',
    key: Object.fromEntries(S.fields.map((k) => [k, '答案'])),
    audio: i + '.mp3',
    startMs: 30000,
    switchMs: 16000,
    sha256: String(i).repeat(64),
    durationMs: 490000,
    card: { name: '词' + i, detail: '补充释义', source: '单测', href: 'https://example.org/abc' },
  })),
})
test('独立原声、冻结日期、长度、语境和录音文件均须核对', () => {
  for (const patch of [
    { authorized: false },
    { approved: false },
    { unseen: false },
    { category: '教学' },
    { enrolledAt: '2024-01-01' },
    { sha256: '1'.repeat(64) },
    { durationMs: 479999 },
    { switchMs: 27000 },
    { startMs: 470000 },
    { term: '词3' },
    { claim: '未出现在资料卡' },
    { card: { name: 'a' } },
    { audio: '../../a.mp3' },
    { key: {} },
  ]) {
    const p = synthetic()
    Object.assign(p.scenes[0], patch)
    assert.throws(() => S.create(p))
  }
})
test('每人两个不同场景和相反条件，内容、顺序、条件均衡，答卷和标注员看不到主持键', () => {
  for (const simulation of [true, false]) {
    const p = synthetic()
    if (simulation) {
      p.simulation = true
      p.scenes.length = 2
    }
    for (let n = 0; n < 20; n++) {
      const plan = S.create(p)
      assert.equal(plan.assignments.length, 12)
      const all = plan.assignments.flatMap((a) => a.trials)
      assert.equal(new Set(all.map((t) => t.id)).size, 24)
      assert.equal(plan.assignments.filter((a) => a.trials[0].version === 'old').length, 6)
      if (!simulation)
        assert.equal(new Set(plan.assignments.map((a) => a.trials.map((t) => t.scene).join(':'))).size, 12)
      for (let j = 0; j < p.scenes.length; j++) {
        const expected = 12 / p.scenes.length
        assert.equal(all.filter((t) => t.scene === j && t.version === 'old').length, expected)
        assert.equal(plan.assignments.filter((a) => a.trials[0].scene === j).length, expected)
      }
      for (const assignment of plan.assignments) {
        const task = S.viewer(plan, assignment)
        assert.equal(task.trials.filter((t) => t.card).length, 1)
        assert.notEqual(task.trials[0].term, task.trials[1].term)
        assert.doesNotMatch(JSON.stringify(task), /"key"|"version"|"assignments"/)
        const a = S.frame(task.trials[0], false)
        const b = S.frame(task.trials[0], true)
        assert.equal(a.focus, 'term')
        assert.equal(b.focus, 'shift')
        assert.deepEqual(a.nodes, b.nodes.slice(0, 3))
      }
      assert.doesNotMatch(JSON.stringify(S.annotate(plan, 'A')), /"assignments"|"key"|"version"|"card"/)
    }
  }
})
test('答卷不可重复、混轮、倒序或跳过计时。缺评、超时和分歧不能填成正确', () => {
  const p = S.create(synthetic())
  const result = p.assignments.map((a) =>
    S.packet(p, 'answers', {
      unseen: true,
      viewer: a.viewer,
      trials: a.trials.map((t) => ({
        id: t.id,
        origin: S.origins[0],
        staticMs: 5001,
        playMs: 30002,
        foreground: true,
        openedAt: null,
        returnedAt: null,
        answers: Object.fromEntries(S.fields.map((k) => [k, '单元测试'])),
      })),
    }),
  )
  assert.throws(() => S.intake(p, [result[0], result[0]]))
  assert.throws(() => S.intake(p, [{ ...result[0], simulation: true }]))
  assert.throws(() => S.intake(p, [{ ...result[0], study: 'other' }]))
  for (const invalid of [{ returnedAt: 300 }, { playMs: 8000 }, { foreground: false }, { staticMs: 100 }]) {
    const b = structuredClone(result[0])
    Object.assign(b.trials[0], invalid)
    assert.throws(() => S.intake(p, [b]))
  }
  const partial = S.intake(p, result.slice(0, 11))
  assert.throws(() => S.scoreSheet(p, partial, 'A'))
  assert.equal(S.report(p, partial).totals.old.main.correct, null)
  const full = S.intake(p, result)
  const sheet = S.scoreSheet(p, full, 'A')
  assert.doesNotMatch(JSON.stringify(sheet), /"version"|"origin"|"viewer"|"order"/)
  const marks = ['A', 'B'].map((rater) =>
    S.packet(p, 'scores', {
      rater,
      rows: sheet.rows.map((t) => ({
        id: t.id,
        ...Object.fromEntries(S.fields.map((k) => [k, '正确'])),
      })),
    }),
  )
  marks[1].rows[0].main = '遗漏'
  const report = S.report(p, S.intake(p, [...result, ...marks]))
  assert.equal(report.totals.old.main.judged + report.totals.next.main.judged, 23)
  assert.equal(report.totals.old.unreturned, 12)
  assert.ok(report.issues.length >= 2)
})
