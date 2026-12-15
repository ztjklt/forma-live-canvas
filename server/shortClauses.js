// A hypothesis is useful for local work before a sentence_end, never as a final.
// Only the previous eight seconds can corroborate it. Do not put PCM in the log.
const clean = (value) => value.replace(/[，。！？；、,!?;\s]/gu, '')
const boundary = /[，。！？；,!?;]/gu
const danger =
  /(?:改为|不对|不是|更正|口误|说错|撤[回销]|收回|先别|不公开|保密|取消|删[去除掉]|不要|假如|可能|也许|私下|未确认|还未|不一定|不允许|实际上是|但是|不过)/
export const mathSignal =
  /[÷×=＝Σ∑∫√^_]|分之|分母|分子|[除乘]以|等于|次方|平方|求和|公式|上下限|积分|导数|权重/
// Classification stays private. The eight-second listening window may have
// cropped an attribution or a condition, so inspect the whole ASR prefix.
export function clauseScope(prefix, candidate) {
  const context = prefix.slice(0, candidate.end)
  if (/保密|请勿|禁止|不公开|私下|密码|机密|不外传|别上屏|不要|别记录|更正|说错|收回|撤回/u.test(prefix))
    return 'restricted'
  if (
    /[“「『"]|有人|据说|听说|他说|她说|说过|声称|表示|认为|提到|指出|转述|告诉|专家说|人说|讲过|曾说/u.test(
      context,
    )
  )
    return 'reported'
  if (
    mathSignal.test(context) ||
    /[0-9%％一二三四五六七八九十百千万亿]+(?:年|元|次|人|个|米|月|%)|[0-9]|大学|学院|集团|公司|先生|女士|教授|老师|名字/u.test(
      context,
    )
  )
    return 'sensitive'
  if (
    /没有|不|无|未|如果|可能|只有|只要|假设|除非|或许|必须|应该|才会|可是|然而|还要|是否|[?？]|建议|希望/u.test(
      context,
    )
  )
    return 'qualified'
  if (
    !/[。！!]/u.test(prefix[candidate.end] || '') ||
    /(?:因为|所以|以及|这样|这个|那个|的话|或者|首先|还有|比如)$/u.test(candidate.text)
  )
    return 'open'
  return 'closed'
}
export function stableClause(recent) {
  if (recent.length !== 3) return
  const latest = recent[2]
  if (!latest || latest.length > 2048 || danger.test(latest)) return
  const segments = [...latest.matchAll(boundary)]
  const normalized = recent.map(clean)
  for (let i = segments.length - 1; i >= 0; i--) {
    const end = segments[i].index
    const start = i ? segments[i - 1].index + 1 : 0
    const text = latest.slice(start, end).trim()
    const prefix = clean(latest.slice(0, end))
    if (clean(text).length < 6 || text.length > 60 || latest.length - end > 27) continue
    if (normalized.every((s) => s.startsWith(prefix))) return { text, prefix, start, end }
  }
}

export function createClauseStream({ send, decode, audio, now = () => performance.now() }) {
  let active,
    serial = 0,
    stale = false
  function reset(id) {
    if (!active || (id != null && id !== active.id)) return
    if (active.probe) send({ id: active.id, phrase: { action: 'cancel', key: active.probe.key } })
    active = null
  }
  function partial({ id, partial }, clockMs) {
    if (stale || !id || !partial) return
    if (id !== active?.id) {
      reset()
      active = { id, recent: [], probe: null, seen: new Set() }
    }
    const state = active
    if (state.recent.at(-1) === partial) return
    state.recent = [...state.recent, partial].slice(-3)
    if (
      state.probe &&
      (!clean(partial).startsWith(state.probe.prefix) ||
        danger.test(partial) ||
        clauseScope(partial, state.probe) === 'restricted')
    ) {
      send({ id, phrase: { action: 'cancel', key: state.probe.key } })
      state.probe = null
    }
    const candidate = stableClause(state.recent)
    if (!candidate || state.seen.has(candidate.prefix)) return
    const scope = clauseScope(partial, candidate)
    if (scope === 'restricted') return
    const from = Math.max(0, clockMs - 8000)
    const pcm = audio.slice(from, clockMs)
    if (!pcm || pcm.length < 48000) return
    const key = ++serial
    const probe = { ...candidate, key }
    const current = () => !stale && state === active && state.probe === probe
    const t = now()
    const task = decode(pcm, current)
    if (!task) return
    state.seen.add(probe.prefix)
    state.probe = probe
    const info = {
      key,
      scope,
      text: probe.text,
      beginMs: from,
      throughMs: clockMs,
      start: probe.start,
      end: probe.end,
    }
    send({ id, phrase: { ...info, action: 'prepare' } })
    task
      .then((result) => {
        if (!current()) return
        const ms = Math.round(now() - t)
        const raw = result?.heard ?? result?.text ?? ''
        // Require the complete clause. A case change, dropped minus sign or digit
        // cannot count as independent confirmation.
        const matches = raw && ms < 3200 && !danger.test(raw) && clean(raw).includes(clean(probe.text))
        if (!matches) {
          send({ id, phrase: { action: 'cancel', key, ms } })
          state.probe = null
          return
        }
        const same = clauseScope(state.recent.at(-1), probe) === scope
        send({
          id,
          phrase: {
            ...info,
            scope: same ? scope : 'open',
            action: 'verified',
            ms,
            math: mathSignal.test(probe.text),
          },
        })
      })
      .catch(() => {
        if (current()) {
          state.probe = null
          send({ id, phrase: { action: 'cancel', key } })
        }
      })
  }
  return {
    partial,
    reset,
    stop() {
      stale = true
      active = null
    },
  }
}
