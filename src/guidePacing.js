import { publishScene } from './composition.js'
import { sourceVersion } from './playbook.js'
import { isBackchannel } from './speechRhythm.js'

// Reading time starts when a scene reaches the screen, not when the ASR
// finalized the sentence. A fresh map also gets time to finish its pan.
export function readingTime(card) {
  if (!card) return 2400
  if (card.kind === 'bars') return Math.min(6800, 4400 + 450 * Math.max(0, card.bars.length - 2))
  const lines = card.points || card.items?.map((item) => item.text) || [card.question, card.text]
  const letters = lines.reduce((n, line) => n + (line?.length || 0), 0)
  const base = card.items || card.points ? 3200 : card.kind === 'illustration' ? 3000 : 2100
  return Math.min(7000, Math.max(2600, base + 75 * letters))
}

// Compare what is actually shown. Keep speakers, labels, units and values,
// ignore source offsets and timestamps. Don't serialize large data URLs.
export function sameScene(a, b) {
  if (!a || !b) return !a && !b
  if (a.kind !== b.kind || a.img !== b.img) return false
  const content = (card) => {
    const scene = publishScene(card)
    delete scene.at
    delete scene.img
    if (scene.text) scene.text = scene.text.trim().replace(/[.。！!]+$/u, '')
    return JSON.stringify(scene)
  }
  return content(a) === content(b)
}

// Include the skipped hesitation in the change detector. Editing that row
// into a substantive answer breaks a pair, even if both endpoints survived.
function evidence(card) {
  const refs = card?.indices
  if (!refs || !(card.kind === 'pair' || card.answerChart)) return refs
  return Array.from({ length: refs.at(-1) - refs[0] + 1 }, (_, i) => refs[0] + i)
}

export function validScene(frame, live, decision, reactions) {
  if (!live || !frame || frame.id !== live.id || decision.blocked) return false
  const { card } = frame
  if (!card) return true
  if (card.mood && reactions === false) return false
  if (
    card.img &&
    (live.autoArt === false || (frame.ref === decision.ref && decision.winner.card?.img !== card.img))
  )
    return false
  return sourceVersion(frame.refs, live.records) === frame.version
}

function delayFor(frame, decision, live, now) {
  const { card, kind } = decision.winner
  const s = live.structure
  const directed =
    kind === 'map' &&
    (s?.revisit || s?.spotlight?.ref === decision.ref || s?.groups?.some((g) => g.ref === decision.ref))
  if (directed) return 380
  const answer =
    frame?.card?.kind === 'question' &&
    (card?.kind === 'pair' || card?.answerChart) &&
    card.indices[0] === frame.ref
  const settle = kind === 'map' ? 1250 : kind === 'quote' ? 950 : 650
  if (!frame) return settle
  return Math.max(settle, frame.revision + (answer ? 1500 : readingTime(frame?.card)) - now)
}

// One replaceable cue. Only an acknowledgement may leave a waiting card
// intact. Never queue intermediate slides to catch up with speech later.
export function nextScene({ live, decision, frame, pending, reactions, mode, now }) {
  if (decision.blocked) return null
  const { key, ref, winner } = decision
  const { card, kind } = winner
  if (kind === 'hold') {
    if (
      pending?.card &&
      pending.mode === mode &&
      pending.ref < ref &&
      ref - pending.ref <= 3 &&
      live.records
        .slice(pending.ref + 1)
        .every(
          (row) => !row.partial && row.final !== false && !row.speakerReview && isBackchannel(row.text),
        ) &&
      validScene(pending, live, decision, reactions)
    )
      return pending
    return null
  }
  if (!key || sameScene(frame?.card, card)) return null
  if ((card?.img && live.autoArt === false) || (card?.mood && reactions === false)) return null
  const refs = evidence(card)
  const due = now + delayFor(frame, decision, live, now)
  const continuing =
    pending && pending.id === live.id && pending.mode === mode && sameScene(pending.card, card)
  return {
    id: live.id,
    key,
    ref,
    mode,
    card,
    refs,
    version: card ? sourceVersion(refs, live.records) : null,
    due: continuing ? Math.min(pending.due, due) : due,
  }
}
