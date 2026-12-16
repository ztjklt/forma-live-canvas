import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { resolveFieldView, insideFrame } from '../src/fieldCamera.js'

const sample = () => ({
  engineVersion: 2,
  revision: 1,
  activeId: 'after',
  branches: [
    {
      id: 'town',
      label: '公众参与',
      arc: true,
      groups: [
        {
          id: 'school',
          label: '校园中轴线',
          items: [
            { id: 'when', role: 'claim', cue: 12.2, text: '中轴线问题在当年已解决' },
            { id: 'review', role: 'claim', cue: 12.2, text: '环评在当时也已经通过' },
            { id: 'after', role: 'claim', cue: 12.2, text: '这件事没有人再跟进' },
          ],
        },
        {
          id: 'hearing',
          label: '听证会',
          items: [{ id: 'action', role: 'claim', cue: 15.7, text: '现场讨论' }],
        },
      ],
    },
  ],
  links: [{ from: 'action', to: 'when', kind: 'reference', label: '同谈' }],
})

test('一段公开短句列到同一节标题下面，保留原 ID、回听、出处、外连与画布取景', () => {
  const graph = sample()
  const before = structuredClone(graph)
  const world = layoutField(stabilizeField(graph))
  const heading = world.byId.get('school')
  assert.equal(heading.listPart, 'heading')
  const notes = graph.branches[0].groups[0].items
  const camera = resolveFieldView(world, null, 1440, 900)
  let bottom = heading.y + heading.h / 2
  for (const [i, note] of notes.entries()) {
    const row = world.byId.get(note.id)
    assert.equal(row.x, heading.x)
    assert.equal(row.y - row.h / 2, bottom)
    bottom += row.h
    assert.equal(row.label, note.text)
    assert.equal(row.cue, note.cue)
    assert.equal(row.ordinal, i + 1)
    assert.ok(row.font < heading.font)
    assert.ok(insideFrame(row, camera, 1440, 900))
    assert.equal(row.linkTo, heading.id)
  }
  assert.ok(world.wires.some((e) => e.from === 'action' && e.to === 'when' && e.kind === 'reference'))
  assert.deepEqual(graph, before)
})

test('不压缩不同出处、带图、提问、重复、含公开资料或语义关系的要点', () => {
  const baseline = layoutField(sample())
  for (const patch of [
    { cue: 15 },
    { role: 'question' },
    { text: '这件事没有人再跟进' },
    { image: 'test' },
    { detail: '原话' },
  ]) {
    const graph = sample()
    Object.assign(graph.branches[0].groups[0].items[0], patch)
    assert.ok(!layoutField(graph).byId.get('school').listPart)
  }
  const graph = sample()
  graph.resources = { when: [{ name: '公开资料' }] }
  const withNotes = layoutField(graph)
  assert.ok(!withNotes.byId.get('school').listPart)
  assert.deepEqual(withNotes.byId.get('action'), baseline.byId.get('action'))
  delete graph.resources
  graph.links.push({ from: 'when', to: 'review', kind: 'cause', label: '导致' })
  assert.ok(!layoutField(graph).byId.get('school').listPart)
})
