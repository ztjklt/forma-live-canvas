// Replay recorded decisions in their historical order. A trial completion never
// enters the next trial prompt. This isolates model changes from feedback loops.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { createShadow } from '../../src/engine/adapters.js'
import { stageView } from '../../src/editorial.js'
import { analysisInput } from '../../src/meetingGraph.js'
import { writerContext, literalTurn } from '../../src/topicFlow.js'
import { projectStage } from '../../src/engine/project.js'
import { judgeTurn, repairPool } from '../../src/engine/liveTurns.js'
import { reviewSchedule, threadRequest } from '../../src/engine/threads.js'
import { relationWindow, bindRelationWindow } from '../../src/engine/relationWindows.js'
export const hash = (v) => createHash('sha256').update(v).digest('hex')
export const source = 'output/观众探索验证/证据与多核心原声/原声'
export const dest = 'output/观众探索验证/模型横评'
export function replay() {
  const read = (f) =>
    fs
      .readFileSync(join(source, f + '.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
  const finals = read('events')
    .filter((d) => d.event.final)
    .map((d) => d.event)
  const index = (f) => new Map(read(f).map((d) => [d.ref, d]))
  const decisions = index('decisions'),
    supplements = index('additional'),
    reviews = index('reviews'),
    relations = index('relations')
  const s = {
    newCanvas: true,
    id: 'live-run',
    writer: 'deepseek',
    title: decisions.get(0).title,
    theme: 'ink',
    records: [],
    outline: [],
    sources: {},
    threadMode: true,
    autoArt: false,
  }
  const tape = createShadow(s.id),
    pool = repairPool(),
    pending = new Map(),
    jobs = new Map(),
    seen = new Set()
  let full
  for (const item of read('projection')) {
    const { ref, kind } = item
    const key = kind + ref
    if (kind === 'final') {
      assert.equal(s.records.length, ref)
      const f = finals[ref]
      s.records.push({ text: f.final, begin: f.at, end: f.to, recorded: true })
      tape.sync(
        s.records,
        s.outline.map((b) => ({ id: b.topicId, label: b.label })),
      )
    } else if (kind === 'answer') {
      const row = decisions.get(ref),
        text = s.records[ref].text
      assert.equal(row.sha256, hash(text))
      const previous = writerContext(s.outline, text),
        context = analysisInput(s, [ref])
      const input = {
        ...context,
        engineVersion: 2,
        previous,
        title: s.title,
        text,
        threads: threadRequest(full),
      }
      jobs.set(key, { kind, ref, input, at: row.began, original: row.result })
      const turn = judgeTurn({
        live: s,
        refs: [ref],
        context,
        previous,
        result: row.result,
        shadow: tape,
        ticket: tape.batch([ref]),
      })
      pool.count()
      Object.assign(s, turn.extras, turn.change)
      if (supplements.has(ref)) pending.set(ref, pool.take(turn, s, tape))
    } else if (kind === 'repair') {
      const req = pending.get(ref)
      const row = supplements.get(ref)
      const second = judgeTurn({ ...req, live: s, result: row.result, shadow: tape })
      if (second.change) Object.assign(s, second.extras, second.change)
    } else if (kind === 'review') {
      const row = reviews.get(ref)
      const req = reviewSchedule().take(full, row.began, true)
      assert.equal(req.input.topics.length, row.topics)
      jobs.set(key, { kind, ref, input: req.input, at: row.began, original: row.result })
      s.structureReview = req.finish(row.result, full)
      assert(s.structureReview)
    } else if (kind === 'relations') {
      const row = relations.get(ref)
      const ticket = relationWindow(full, s.records, seen)
      const ids = ticket.input.points.map((p) => [p.turn, p.text])
      assert.deepEqual(
        ids,
        row.input.points.map((p) => [p.turn, p.text]),
      )
      assert.deepEqual(ticket.input.turns, row.input.turns)
      for (const v of ticket.keys.values()) seen.add(v)
      const prior = full,
        state = structuredClone(stageView(s)),
        snap = createShadow(s.id)
      snap.sync(
        s.records,
        s.outline.map((b) => ({ id: b.topicId, label: b.label })),
      )
      const inspect = (result) => {
        const checked = bindRelationWindow(ticket, result, prior)
        assert(checked)
        const trial = projectStage(
          { ...state, relationReview: { ...checked, serial: row.serial } },
          snap,
          { proposals: state.suggestions || [] },
          prior,
        )
        return trial.relationAudit.map(({ index, status, reason }) => ({ index, status, reason }))
      }
      jobs.set(key, { kind, ref, input: row.input, at: row.began, original: row.result, inspect })
      s.relationReview = row.checked
    } else if (kind === 'local') Object.assign(s, literalTurn(s, s.records[ref], ref))
    full = projectStage(stageView(s), tape, { proposals: s.suggestions || [] }, full)
  }
  return jobs
}
