import { hiddenSpeech } from './speechRelations.js'
import { projectionPolicy } from './stageRelations.js'

// Live capture supplies PCM16. Rehearsal supplies normalized Web Audio
// samples. Read both buffers in place, without allocating on each tick.
export function microphoneLevel(data) {
  const normalized = data instanceof Float32Array
  const frame = normalized || data instanceof Int16Array ? data : new Int16Array(data)
  if (!frame.length) return 0
  let power = 0
  for (let i = 0; i < frame.length; i++) power += frame[i] * frame[i]
  const rms = Math.sqrt(power / frame.length) * (normalized ? 32767 : 1)
  return Math.min(1, Math.sqrt(rms / 6800))
}

// Vendors can send either deltas or new hypotheses. The sidebar sees all open
// turns. Only the newest turn may update the stage, even when a slower review
// of an earlier sentence finishes in the middle of the new one.
export function drafts(captions, getSession) {
  const open = new Map()
  let latest, policy, previous
  return (item, speakerReview) => {
    if (item.stopping || item.reconnecting || item.restart) {
      captions?.clear()
      if (item.stopping) captions = null // still drain finals into the transcript
      if (item.restart) {
        open.clear()
        latest = null
      }
      return ''
    }
    const id = item.id ?? 'current'
    const final = 'final' in item
    const turn = open.get(id) || { text: '', token: {} }
    if (final) {
      if (!open.has(id) && !latest) latest = turn // providers without drafts
      open.delete(id)
    } else if (typeof item.partial === 'string') {
      if (!open.has(id)) latest = turn
      turn.text = item.replace ? item.partial : turn.text + item.partial
      open.set(id, turn)
    }
    if (captions && turn === latest) {
      const text = final ? item.final : turn.text
      const live = getSession()
      if (live && previous !== live) {
        policy = projectionPolicy(live)
        previous = live
      }
      // Once a turn is withheld, a replacement hypothesis must not make
      // its tail public. The opaque token contains no text or provider ID.
      turn.blocked ||=
        !live ||
        item.replayed ||
        item.private ||
        item.withdrawn ||
        item.imported ||
        item.draft ||
        item.review ||
        item.captionCheck ||
        item.speakerReview ||
        speakerReview ||
        hiddenSpeech(text) ||
        /(?:https?|javascript|data|file):|[<>]/iu.test(text) ||
        (!!text.trim() && !policy.safe(text))
      // Providers open the following turn with an empty hypothesis, often
      // on the very same tick as the final. That is not a retraction.
      if (turn.blocked || !text.trim()) {
        if (turn.blocked || turn.sent) captions.clear()
      } else if (!item.checking && (final || text !== turn.sent)) {
        // A provider may repeat the same hypothesis during silence. Don't
        // keep restarting the pause timer or sending it to the projector.
        captions.text(text, final, turn.token)
        turn.sent = text
      }
    }
    if (final && turn === latest) latest = null
    return [...open.values()]
      .map((turn) => turn.text)
      .filter(Boolean)
      .join(' ')
  }
}

export function clockLabel(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0))
  return [...(value >= 3600 ? [Math.floor(value / 3600)] : []), Math.floor(value / 60) % 60, value % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}
export function transcriptText(records) {
  return records
    .map((r) => [r.to ? r.at + ' – ' + r.to : r.at, r.speaker, r.text].filter(Boolean).join('　'))
    .join('\n\n')
}

// Local embeddings have one worker's lifetime. Avoid silently assigning a new
// voice to an old number after a reconnect, a pause or another file import.
export function speakerSession(records, highWater = 0) {
  for (const row of records) {
    const number = /^发言人(\d+)$/.exec(row.speaker)?.[1]
    if (number && Number.isSafeInteger(+number)) highWater = Math.max(highWater, +number)
  }
  let offset = highWater
  const seen = new Set()
  return {
    restart() {
      offset = highWater
      seen.clear()
    },
    identify(number, review) {
      if (!number) return { speaker: '', review, highWater }
      const id = offset + number
      highWater = Math.max(highWater, id)
      if (offset && !seen.has(id)) review ||= 'restart'
      seen.add(id)
      return { speaker: '发言人' + id, review, highWater }
    },
  }
}
