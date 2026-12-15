import { projectKnowledge } from '../../src/engine/project.js'
import { stabilizeField } from '../../src/fieldLayout.js'
import { planField } from '../../src/engine/plan.js'
import { modules } from './content.mjs'
import assert from 'node:assert/strict'
export function makeMap() {
  const rows = [],
    topics = [],
    routeBook = {}
  for (const [i, m] of modules.entries()) {
    const id = 't' + (i + 1),
      sourceId = 's' + (i + 1)
    const lines = [m.name, ...m.points, ...(m.issue ? [m.issue, m.plan] : []), ...(m.review || [])]
    rows.push({ sourceId, text: [m.label, ...lines].join('。') + '。', revision: 1 })
    topics.push({
      id,
      label: m.label,
      refs: [sourceId],
      points: lines.map((text, j) => ({ id: 'p' + i + '_' + j, text, refs: [sourceId] })),
    })
    routeBook[id] = {
      id: sourceId,
      version: 1,
      label: m.label,
      name: m.label,
      owner: 'new',
      kind: m.kind,
      act: 'open',
    }
  }
  const { graph } = projectKnowledge({
    rows,
    topics,
    routeBook,
    base: {
      title: '织语视觉引擎',
      theme: 'ink',
      colors: ['#25624f', '#916531', '#426e87', '#97472e', '#34655b', '#50618e'],
    },
  })
  const placed = stabilizeField(planField(graph).graph)
  const ids = {}
  for (const m of modules) {
    const b = placed.branches.find((b) => b.label === m.label)
    assert(b?.arc, m.label + ' 归组失败 ' + JSON.stringify(placed.branches.map((b) => b.label)))
    const point = (name) => b.groups.flatMap((g) => g.items).find((p) => p.text === name)?.id
    const keys = [m.name, ...m.points, ...(m.issue ? [m.issue, m.plan] : []), ...(m.review || [])].map(point)
    assert(keys.every(Boolean), m.label + ' 缺少公开要点 ' + JSON.stringify(b.groups))
    ids[m.id] = { hub: b.id, points: keys }
  }
  return { graph: placed, ids }
}
