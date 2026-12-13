// A quote is a contiguous span of a final utterance. Never create a quote
// by rewording a summary or by joining two speakers' turns.
export const quoteLimit = 64
export const promptLimit = 36

export function interviewRows(records) {
  return records.map((item, index) => {
    let { at = '', speaker = '', text } = item
    // Accept explicit transcript notation. A plain "主题：内容" may be
    // an outline, so it must not be mistaken for a speaker's identity.
    if (!speaker && !at) {
      const parts = text.match(/^\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?\s+([^：:\n]{1,14})[：:]\s*(.+)$/u)
      if (parts) [, at, speaker, text] = parts
      else {
        const role = text.match(
          /^(主持人|采访者|发言人[\w一二三四五六]?|嘉宾[\w一二三四五六]?|受访者)[：:]\s*(.+)$/u,
        )
        if (role) [, speaker, text] = role
      }
    }
    return { index, at, speaker: speaker.trim(), text: text.trim() }
  })
}

export function possibleQuestion(rows, index) {
  const answer = rows[index]
  if (!answer || /[?？]$/.test(answer.text)) return -1
  for (let i = index - 1; i >= Math.max(0, index - 4); i--) {
    const line = rows[i]
    if (!/[?？]/.test(line.text)) continue
    if (line.speaker && line.speaker === answer.speaker) return -1
    return Array.from(line.text).length <= promptLimit ? i : -1
  }
  return -1
}

export function makeCard(rows, index, question, selection, names) {
  function line(i, text, limit) {
    const r = rows[i]
    if (!r || !text || !r.text.includes(text) || Array.from(text).length > limit) return null
    return { text, speaker: names ? r.speaker : '', at: r.at }
  }
  const answer = line(index, selection, quoteLimit)
  const prompt = question >= 0 && question < index ? line(question, rows[question]?.text, promptLimit) : null
  if (!answer || (question !== -1 && !prompt)) return null
  return { answer, prompt }
}
