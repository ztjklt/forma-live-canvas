import { glossary } from '../src/terms.js'

// Cloud timestamps are milliseconds from the first PCM frame. Retain a bounded
// window so that delayed sentence events never get paired with newer audio.
export function audioWindow() {
  const frames = []
  let total = 0
  return {
    push(frame) {
      frames.push(frame)
      if (frames.length > 320) frames.shift()
      total += frame.length
    },
    slice(start, end) {
      if (!Number.isFinite(start) || !Number.isFinite(end)) return
      const from = Math.round(start * 24) * 2
      const to = Math.round(end * 24) * 2
      const base = total - frames.length * 4800
      if (!(from >= base && to <= total && to > from && to - from <= 28 * 48000)) return
      const first = Math.floor((from - base) / 4800)
      const offset = (from - base) % 4800
      return Buffer.concat(frames.slice(first, Math.ceil((to - base) / 4800))).subarray(
        offset,
        offset + to - from,
      )
    },
  }
}

// A second decoder can hallucinate or omit a clause. Keep disagreements
// involving quantities, polarity or large rewrites out of automatic corrections.
export function chooseTranscript(first, second, hints = '') {
  const clean = (s) => s.toLowerCase().replace(/[\p{P}\s]/gu, '')
  const protectedWords = (s) =>
    s
      .match(
        /[+-]?\d+(?:[.,:]\d+)*%?|[零一二三四五六七八九十百千万亿两点]+|不|没|无|非|别|否|未|禁止|拒绝|取消/g,
      )
      ?.join('|')
  if (!second || first === second || protectedWords(first) !== protectedWords(second)) return first
  const a = clean(first),
    b = clean(second)
  // The provider's time range can trim the first or last syllable. Preserve
  // the cloud wording and punctuation on omissions or punctuation-only edits.
  if (!a || !b || a.includes(b)) return first
  for (const term of glossary(hints).prompt.split('、').filter(Boolean)) {
    if (first.split(term).length > second.split(term).length) return first
  }
  // Accept a single small edit, never several scattered substitutions.
  let left = 0,
    right = 0
  const min = Math.min(a.length, b.length)
  while (left < min && a[left] === b[left]) left++
  while (left + right < min && a.at(-1 - right) === b.at(-1 - right)) right++
  const changed = Math.max(a.length, b.length) - left - right
  return changed <= Math.min(2, min * 0.25) ? second : first
}
