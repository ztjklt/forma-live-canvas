// Rolling drafts and longer re-listens use the same serial worker as local finals.
// They never enroll a speaker, and their text never enters the final-sentence channel.
export function listening({ run, send, enqueue, preview, review, active }) {
  let draft = [],
    generation = 0,
    rendering = false
  let group = [],
    duration = 0,
    firstAt = 0,
    lastEnd = 0
  function reviewNow() {
    if (!group.length) return
    const pcm = Buffer.concat(group),
      at = firstAt,
      to = lastEnd
    group = []
    duration = 0
    enqueue(async () => {
      if (!active()) return
      const { text } = await run(pcm, 'review')
      if (text?.trim()) send({ review: text.trim(), at, to })
    })
  }
  return {
    frame(buf) {
      if (!preview) return
      draft.push(buf)
      // At most one speculative decode. A final always invalidates it.
      if (draft.length < 14 || (draft.length - 14) % 10 || rendering) return
      rendering = true
      const id = generation,
        pcm = Buffer.concat(draft)
      enqueue(async () => {
        try {
          if (id !== generation || !active()) return
          const { text } = await run(pcm, 'draft')
          if (id === generation && active() && text?.trim())
            send({ partial: text.trim(), replace: true, id: 'local-' + id })
        } finally {
          rendering = false
        }
      })
    },
    commit(pcm, at, to) {
      const id = 'local-' + generation++
      draft = []
      if (review) {
        const secs = pcm.byteLength / 48000
        // Cut only at segment boundaries. Whisper takes up to 30s per window.
        if (group.length && (duration + secs > 28 || at - lastEnd > 5)) reviewNow()
        if (!group.length) firstAt = at
        lastEnd = to
        duration += secs
        group.push(pcm)
        if (duration >= 18) reviewNow()
      }
      return preview ? id : undefined
    },
    tick(at) {
      if (group.length && at - lastEnd >= 5) reviewNow()
    },
    finish: reviewNow,
  }
}
