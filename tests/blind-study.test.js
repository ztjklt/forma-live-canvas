import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import '../scripts/blind-study/core.js'
const B = globalThis.BlindStudy
const load = (file) =>
  JSON.parse(readFileSync(new URL('../scripts/blind-study/' + file, import.meta.url), 'utf8'))
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))

// Pure simulation. No files are exported. These fixtures exercise the
// denominators and failure paths, and can never confer field readiness.
function fixture() {
  const scenes = ['演讲', '项目会议', '辩论', '教学'].map((category, i) => ({
    category,
    id: 'S' + i,
    durationMs: 600000,
    joinMs: 280000,
    authorized: true,
    unseen: true,
    enrolledAt: '2026-12-13',
    audio: 'S' + i + '.mp3',
    old: 'old' + i + '.mp4',
    next: 'new' + i + '.mp4',
    answers: { topic: '合成', evidence: '合成', main: '合成', correction: '合成' },
    retrieval: { prompt: '模拟查找', startMs: 1000, endMs: 3000 },
    fingerprints: Object.fromEntries(
      ['old', 'next', 'audio'].map((key, j) => [key, String(i * 3 + j).padStart(64, '0')]),
    ),
    concepts: seq(3, (j) => ({ id: 'n' + j, label: '合成概念' + j })),
    turns: seq(20, (j) => ({
      id: 'r' + j,
      section: B.sections[j % 4],
      startMs: j * 30000,
      endMs: j * 30000 + 10000,
      text: '合成定稿',
    })),
  }))
  return {
    schema: 1,
    type: 'director',
    simulation: true,
    study: 'SIM',
    version: 'sim-b',
    baseline: 'sim-a',
    frozenAt: '2026-12-12',
    distanceM: 2,
    display: '模拟屏',
    volume: 0.5,
    scenes,
    schedule: B.allocate(
      scenes.map((s) => s.id),
      () => 0.42,
    ),
  }
}

function simulateLabels(plan) {
  const labels = plan.scenes.flatMap((s) => {
    const label = (j, type, fields = {}) => ({ scene: s.id, turn: 'r' + j, type, ...fields })
    return [
      ...seq(8, (j) => label(j, 'switch', { target: 'n1' })),
      ...seq(15, (j) => label(j, 'edge', { kind: j % 2 ? 'cause' : 'parallel', from: 'n0', to: 'n1' })),
      label(16, 'weak'),
      label(17, 'denied'),
      label(18, 'ambiguous'),
    ]
  })
  const coder = (code) =>
    B.packet(plan, 'labels', {
      code,
      rater: '模拟-' + code,
      independent: true,
      labels: structuredClone(labels),
    })
  return [coder('A'), coder('B'), B.packet(plan, 'verdict', { rater: '模拟-C', decisions: [] })]
}
function simulateObservations(plan) {
  return B.packet(plan, 'observations', {
    scenes: plan.scenes.map((s) => ({
      id: s.id,
      events: s.turns.map((t, j) => ({
        turn: t.id,
        topic: j < 8 ? 'n1' : null,
        wait: j >= 15,
        edges:
          j >= 15
            ? []
            : [j % 2 ? { kind: 'cause', from: 'n0', to: 'n1' } : { kind: 'parallel', from: 'n1', to: 'n0' }],
      })),
      timing: s.turns
        .slice(0, 8)
        .map((t) => ({
          turn: t.id,
          finalMs: t.endMs + 100,
          visibleMs: t.endMs + 200,
          settledMs: t.endMs + 500,
          localNumber: true,
          timeout: false,
        })),
    })),
    audit: {
      facts: 64,
      traceable: 64,
      privacy: 0,
      wrongNumbers: 0,
      revived: 0,
      lostArchives: 0,
      doubleCharges: 0,
      criticalCases: true,
      rollback: true,
      width: 1920,
      height: 1080,
      manualFrames: 25,
      autoFrames: 25,
      movingFrames: 15,
      excerpts: 1232,
      longMoves: 14,
      overlap: 0,
      outOfFrame: 0,
      duplicateIds: 0,
      lostSlice: 0,
      bodyPx: 32,
      titlePx: 26,
      shadowRequests: 0,
      audienceRequests: 0,
      overBudget: 0,
    },
    usage: load('observations.json').usage.map((c) => ({
      ...c,
      entry: 'simulation',
      requests: 0,
      retries: 0,
      failures: 0,
      tokens: 0,
      images: 0,
      cost: 0,
      unpriced: 0,
    })),
  })
}
function simulateViewers(plan) {
  const answers = plan.schedule.map(({ viewer, trials }) =>
    B.packet(plan, 'answers', {
      viewer,
      unseen: true,
      trials: trials.map((t) => ({
        id: t.id,
        staticMs: 5001,
        playMs: 30002,
        valid: true,
        answers: { topic: '模拟', evidence: '模拟', main: '模拟', correction: '模拟' },
        searchMs: 1200,
        selectedMs: 1500,
      })),
    }),
  )
  let losses = 0
  const scores = B.packet(plan, 'scores', {
    rater: '模拟评分',
    blinded: true,
    rows: plan.schedule.flatMap((v) =>
      v.trials.map((t) => ({
        id: t.id,
        marks: {
          topic: '正确',
          main: '正确',
          correction: '正确',
          evidence: t.version === 'old' && losses++ < 2 ? '遗漏' : '正确',
        },
      })),
    ),
  })
  return { answers, scores }
}

test('盲测 · 空模板不可当作真实数据，空结果和合成结果不得通过', () => {
  assert.throws(() => B.validateManifest(load('manifest.json')))
  assert.throws(() => B.validateManifest({ ...fixture(), type: 'manifest' }))
  // This exercises manifest shape only. No participant data or scores.
  const shape = { ...fixture(), simulation: false }
  assert.equal(B.evaluate(shape, []).status, '未完成')
  assert.throws(() => B.validatePlan({ ...shape, schedule: shape.schedule.slice(1) }))
  shape.scenes[0].durationMs = 1200001
  assert.throws(() => B.validatePlan(shape), /8 至 20/)
  assert.match(B.evaluate(fixture(), []).status, /演练/)
})

test('盲测 · 12 个不重复有序场次组合，每人跨版本，顺序均衡，包内无版本答案', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const plan = fixture()
    let n = seed
    plan.schedule = B.allocate(
      plan.scenes.map((s) => s.id),
      () => ((n = Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32,
    )
    assert.equal(new Set(plan.schedule.map((v) => v.trials.map((t) => t.scene).join(' '))).size, 12)
    assert.equal(plan.schedule.filter((v) => v.trials[0].version === 'old').length, 6)
    const all = plan.schedule.flatMap((v) => v.trials)
    assert.equal(new Set(all.map((t) => t.id)).size, 24)
    for (const scene of plan.scenes)
      for (const version of ['old', 'next'])
        assert.equal(all.filter((t) => t.scene === scene.id && t.version === version).length, 3)
    for (const row of plan.schedule) {
      const task = B.viewerPacket(plan, row)
      assert.doesNotMatch(JSON.stringify(task), /version|answers|rubric|scene|\.mp4/u)
      assert.notEqual(row.trials[0].version, row.trials[1].version)
    }
  }
})

test('盲测 · 两位独立标注员和第三人裁决，禁止自动解决分歧和跨场混用', () => {
  const plan = fixture(),
    [a, b, verdict] = simulateLabels(plan)
  const label = b.labels.pop()
  assert.equal(B.reconcile(plan, a, b).conflicts.length, 1)
  assert.throws(() => B.adjudicate(plan, a, b, verdict), /分歧/)
  verdict.decisions.push({ key: B.labelKey(label), accept: true, reason: '模拟复核' })
  assert.equal(B.adjudicate(plan, a, b, verdict).length, 104)
  assert.throws(() => B.adjudicate(plan, a, b, { ...verdict, rater: b.rater }), /裁决人/)
  assert.throws(() => B.reconcile(plan, a, { ...b, rater: a.rater }), /同一人/)
  assert.throws(() => B.reconcile(plan, a, { ...b, study: 'other' }), /不匹配/)
})

test('盲测 · 按两句窗口计转场，因果有向、并列无向，错误方向同时记漏判与误报', () => {
  const plan = fixture(),
    gold = B.adjudicate(plan, ...simulateLabels(plan))
  const observed = simulateObservations(plan)
  const clean = B.semantic(plan, gold, observed)
  assert.deepEqual(clean.total, { hits: 60, gold: 60, published: 60 })
  assert.equal(clean.switches, 32)
  const e = observed.scenes[0].events
  for (let i = 0; i < 3; i++) e[i].topic = null
  e[1].edges = [{ kind: 'cause', from: 'n1', to: 'n0' }]
  e[18].wait = false
  const bad = B.semantic(plan, gold, observed)
  assert.equal(bad.extra.length, 1)
  assert.equal(bad.missed.length, 1)
  assert.equal(bad.byKind.cause.hits, 27)
  assert.deepEqual(bad.missedSwitches, ['S0/r0'])
  assert.deepEqual(bad.unsafe, ['S0/r18'])
})

test('盲测 · P95 向上取整、小样本只记原值，超时进入分母', () => {
  const plan = fixture(),
    observed = simulateObservations(plan)
  assert.equal(B.percentile(seq(30, (j) => j + 1)), 29)
  observed.scenes[0].timing.splice(4)
  observed.scenes[1].timing[0].timeout = true
  const report = B.timing(plan, observed)
  assert.equal(report.p95, null)
  assert.equal(report.total, 28)
  assert.equal(report.timeouts.length, 1)
  assert.equal(report.samples.length, 27)
})

test('盲测 · 匿名评分不带条件或观众号，缺答、抢答、错误归因增加不能放行', () => {
  const plan = fixture(),
    { answers, scores } = simulateViewers(plan)
  const grade = B.blindAnswers(plan, answers)
  assert.equal(grade.tests.length, 24)
  assert.doesNotMatch(JSON.stringify(grade), /viewer|version|selectedMs|searchMs|scene/u)
  assert.throws(() => B.blindAnswers(plan, answers.slice(1)), /12/)
  const result = B.scoreViewers(plan, answers, scores)
  assert.equal(result.next.evidence - result.old.evidence, 2)
  assert.equal(result.next.found, 12)
  const trial = plan.schedule[0].trials.find((t) => t.version === 'next')
  scores.rows.find((s) => s.id === trial.id).marks.topic = '错误归因'
  assert.equal(B.scoreViewers(plan, answers, scores).pass, false)
  answers[0].trials[0].staticMs = 3000
  assert.throws(() => B.blindAnswers(plan, answers), /播放时间/)
})

test('盲测 · 即使合成样本所有分项达标也不授予准入，红线逐项列出', () => {
  const plan = fixture(),
    observed = simulateObservations(plan),
    { answers, scores } = simulateViewers(plan)
  const files = [...simulateLabels(plan), observed, ...answers, scores]
  const clean = B.evaluate(plan, files)
  assert.ok(clean.checks.every((g) => g.state === '通过'))
  assert.match(clean.status, /不计入成绩/)
  observed.audit.privacy = 1
  observed.audit.longMoves = 15
  observed.audit.shadowRequests = 1
  observed.audit.titlePx = 25
  observed.scenes[0].timing[0].timeout = true
  const bad = B.evaluate(plan, files)
  assert.deepEqual(
    bad.checks.filter((g) => g.state === '失败').map((g) => g.name),
    ['本地数值时延', '内容与恢复', '固定摘录与切片', '远距离可读性', '调用与预算'],
  )
})
