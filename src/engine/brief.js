import { hiddenSpeech } from '../speechRelations.js'
const safe = (r) =>
  !!r?.text &&
  !r.partial &&
  !r.draft &&
  !r.withdrawn &&
  r.final !== false &&
  !r.speakerReview &&
  !r.private &&
  r.allowUpload !== false &&
  r.allowArt !== false &&
  !hiddenSpeech(r.text) &&
  !/(?:撤回|收回|不是|不再|不要|有误|改口|更正|猜测|保密|隐私|可能|不上传|不配图|不生图|请勿|不外传|[?？])/u.test(
    r.text,
  )

// A second independent *final*, not two hypotheses for the same segment.
// Do not send the writer's invented modifiers. Even an accurate noun can have
// an incorrectly transcribed object next to it in the same sentence.
export function confirmedBrief(word, subject, row, history = []) {
  if (
    !safe(row) ||
    typeof word !== 'string' ||
    !/^[\p{Script=Han}]{2,8}$/u.test(word) ||
    !row.text.includes(word) ||
    !subject?.includes(word)
  )
    return null
  const rows = history.filter(
    (other) =>
      safe(other) &&
      other !== row &&
      (!row.sourceId || other.sourceId !== row.sourceId) &&
      (row.id == null || other.id !== row.id) &&
      other.text.includes(word),
  )
  if (!rows.length) return null
  return row.text.includes(subject) && rows.some((r) => r.text.includes(subject)) ? subject : word
}
