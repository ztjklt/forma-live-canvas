// Process only events already received. Compare topology at every public
// revision before offering the new salience calculation in the review UI.
import assert from 'node:assert/strict'
import { emptySynthesis } from '../../src/liveSynthesis.js'
import { reviseMap } from '../../src/rollingMap.js'
import { fieldFrame } from '../realtime-speech/field.mjs'
import { createShadow } from '../../src/engine/adapters.js'
export function reassess(events) {
  let state = emptySynthesis(),
    previous,
    previousNames = '',
    latest
  const updates = [],
    highlights = []
  const journal = createShadow('recording')
  for (const e of events) {
    if (e.event === 'final') {
      journal.record(e, state.branches)
    } else if (e.event === 'decision') {
      const r = journal.current('r' + e.id)
      const change = reviseMap(state, e.result, {
        id: e.id,
        text: r.text,
        begin: r.beginMs / 1000,
        end: r.endMs / 1000,
      })
      assert.deepEqual(change.changes, e.changes, '整理动作不同，停在第 ' + e.id + ' 段')
      state = change.state
    } else if (e.event === 'knowledge') {
      latest = fieldFrame(state, journal, previous, e.at * 1000)
      previous = latest
    } else if (e.event === 'paint' && e.graph) {
      const shape = (g) =>
        g.branches.map((b) => [
          b.id,
          b.label,
          b.groups.map((group) => [group.id, group.items.map((p) => [p.id, p.text])]),
        ])
      assert.deepEqual(shape(latest.graph), shape(e.graph), '节点与记录不符 ' + e.at)
      assert.deepEqual(latest.graph.links, e.graph.links)
      const cores = latest.graph.branches.filter((b) => b.core)
      const labels = cores.map((b) => b.label).join('、')
      if (labels !== previousNames) highlights.push({ at: e.at, topics: cores.map((b) => b.label) })
      previousNames = labels
      updates.push({ at: e.at, ids: cores.map((b) => b.id), weights: latest.graph.weights })
    }
  }
  return { updates, highlights }
}
