import test from 'node:test'
import assert from 'node:assert/strict'
import { segmenter, phraseWindow } from '../server/speech.js'

const localOptions = { adaptive: true, minFrames: 4, trimTail: true }
const speech = Buffer.alloc(4800, 9) // int16 ~= 2313
const quiet = Buffer.alloc(4800)
const noise = Buffer.alloc(4800)
for (let i = 0; i < noise.length; i += 2) noise.writeInt16LE(350, i)

const play = (input, buf, n) => {
  for (let i = 0; i < n; i++) input.frame(buf)
}

test('adaptive noise floor ignores steady background noise and still catches speech', () => {
  let pushed = 0
  const commits = []
  const input = segmenter(
    () => pushed++,
    (at, to) => commits.push([at, to]),
    ...phraseWindow('whisper', true),
    localOptions,
  )
  play(input, noise, 40)
  assert.equal(commits.length, 0, 'steady 350 RMS noise must not create false segments')
  play(input, speech, 6)
  play(input, noise, 8)
  assert.equal(commits.length, 1)
  assert.equal(pushed, 9, '3 pre-roll frames + 6 voiced frames, trailing noise trimmed')
})

test('short false-alarm bursts are rejected while a real phrase keeps its pre-roll', () => {
  let pushed = 0
  const commits = []
  const input = segmenter(
    () => pushed++,
    (at, to) => commits.push([at, to]),
    ...phraseWindow('whisper', true),
    localOptions,
  )
  play(input, quiet, 3)
  play(input, speech, 2)
  play(input, quiet, 8)
  assert.equal(commits.length, 0, 'two voiced frames cannot be a false alarm')
  play(input, speech, 4)
  play(input, quiet, 8)
  assert.equal(commits.length, 1)
  assert.equal(pushed, 7, '3 pre-roll + 4 voiced frames')
  assert.ok(Math.abs(commits[0][1] - 1.7) < 0.001, 'end time excludes the trimmed silence')
})

test('default segmenter keeps the original fixed threshold and all frames', () => {
  let pushed = 0
  const commits = []
  const input = segmenter(
    () => pushed++,
    (at, to) => commits.push([at, to]),
  )
  play(input, quiet, 10)
  play(input, speech, 2)
  play(input, quiet, 6)
  assert.deepEqual(commits, [[1, 1.8]])
  assert.equal(pushed, 11, '3 pre-roll + 2 voiced + 6 quiet frames')
})
