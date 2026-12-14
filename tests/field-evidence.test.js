import test from 'node:test'
import assert from 'node:assert/strict'
import { events, transcript } from '../scripts/field-preview/evidence.mjs'

test('the entire speech is searchable on the edited film clock, excluding silent applause', () => {
  assert.equal(transcript.length, 265)
  assert.equal(transcript[0].at, 0.33)
  assert.equal(transcript.at(-1).end, 934.36)
  assert.match(transcript[0].text, /我儿子/)
  assert.equal(transcript.at(-1).text, '但是无聊真的能带来美好。')
  let previous = 0
  for (const { at, end, text } of transcript) {
    assert.ok(previous <= at && at < end)
    assert.ok(text.trim())
    previous = end
  }
  // The source contains two spoken descriptions of daydreaming. Preserve both.
  assert.equal(transcript.filter((r) => r.text.includes('白日梦')).length, 2)
})

test('each canvas node replays a distinct sequence of whole cues containing the displayed quotation', () => {
  assert.deepEqual(
    events.map((e) => e.id),
    [
      'stroller',
      'coffee',
      'calendar',
      'drift',
      'goal',
      'focus',
      'pocket',
      'remove',
      'minutes',
      'control',
      'survey',
      'window',
    ],
  )
  const seen = new Set()
  let previous = 0
  for (const { id, at, end, text, excerpt } of events) {
    assert.ok(at >= previous && end > at, id)
    assert.ok(end - at >= (id === 'coffee' ? 8 : 10) && end - at <= 30, id)
    assert.ok(Array.from(text).length <= 17 && text.match(/\p{Script=Han}/gu).length >= 8, text)
    assert.ok(!seen.has(excerpt))
    seen.add(excerpt)
    const segment = transcript.filter((cue) => cue.at >= at && cue.end <= end)
    assert.equal(segment[0].at, at)
    assert.equal(segment.at(-1).end, end)
    assert.ok(
      segment
        .map((cue) => cue.text)
        .join('')
        .includes(excerpt),
      id,
    )
    previous = end
  }
  const labels = Object.fromEntries(events.map(({ id, text }) => [id, text]))
  assert.match(labels.minutes, /120分钟.*114分钟/)
  assert.match(labels.survey, /70%/)
  assert.match(labels.focus, /45秒/)
  assert.equal(events.at(-1).end, transcript.at(-1).end)
})
