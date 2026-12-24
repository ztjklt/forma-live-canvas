// The caption channel deliberately has no snapshot or history. A new
// destination can join at the next utterance, never halfway through a draft.
export function captionChannel(send, now = Date.now) {
  const listeners = new Set()
  const blocked = new WeakSet()
  let current,
    session,
    enabled = false,
    connected = false,
    publicScreen = false,
    remoteBlocked
  let visibleUntil = 0,
    lastLevel = -Infinity,
    serial = 0
  function emit(event) {
    for (const listener of listeners) listener(event)
  }
  function publish(data) {
    emit(data)
    if (connected && publicScreen && current !== remoteBlocked) send(data)
  }
  function clear() {
    if (current) blocked.add(current)
    if (visibleUntil) publish({ clear: true })
    visibleUntil = 0
    current = null
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    // Only the receiving window uses this entry point, after accepting the
    // publisher challenge, graph version and sequence number.
    receive(data) {
      if (data?.clear) emit({ clear: true })
      else if (Number.isFinite(data?.level)) emit({ level: Math.max(0, Math.min(1, data.level)) })
      else if (typeof data?.text === 'string' && data.expires > now() && data.expires <= now() + 5000)
        // Bound work on received strings while keeping the same 96 Unicode
        // code points the presenter sent, including characters outside BMP.
        emit({
          text: Array.from(data.text.slice(-192)).slice(-96).join(''),
          final: !!data.final,
          serial: data.serial,
          expires: data.expires,
        })
    },
    configure(id, allowed, project = true) {
      if (id !== session || enabled !== allowed || publicScreen !== project) clear()
      publicScreen = project
      session = id
      enabled = allowed
    },
    connect(active) {
      connected = active
      remoteBlocked = current
    },
    clear,
    text(text, final, token) {
      if (!text?.trim()) return clear()
      if (!enabled || blocked.has(token)) {
        blocked.add(token)
        return
      }
      if (current !== token) {
        current = token
        serial++
      }
      // Trim transmission, not the Studio transcript. Never send a source
      // id, voice label, recording handle, or even the local utterance token.
      visibleUntil = now() + (final ? 2350 : 4200)
      publish({ text: captionTail(text), final, serial, expires: visibleUntil })
      if (final) blocked.add(token)
    },
    level(value) {
      const time = now()
      if (!enabled || !current || blocked.has(current) || time >= visibleUntil || time - lastLevel < 50)
        return
      if (!Number.isFinite(value)) return
      lastLevel = time
      publish({ level: Math.round(Math.min(1, Math.max(0, value)) * 32) / 32 })
    },
  }
}

// Move the bounded transport window in blocks, not one glyph at a time.
// Prefer a complete clause and keep at least 64 glyphs for both line widths.
export function captionTail(text) {
  const chars = Array.from(text.trim())
  if (chars.length <= 96) return chars.join('')
  const start = Math.ceil((chars.length - 96) / 32) * 32
  for (let i = start - 1; i >= Math.max(0, chars.length - 97); i--)
    if (/[，。！？：；]/u.test(chars[i])) return chars.slice(i + 1).join('')
  return chars.slice(start).join('')
}

const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
const emphatic =
  /并未|没有|不再|取消|更正|尚未|不能|不会|不要|不是|[二三四五六七八九十百千万两〇\d]|(?:周|星期)[日天]/u
const protectedWord =
  /[甲乙丙丁戊己庚辛壬癸]馆|(?:并未|没有|不再|尚未|不能|不要|不会|未能|不是|已经|已)?(?:取消|开放|举办|确定|开始|通过|结束|签约|公布|完成|改期|延期)|(?:周|星期)[日天一二三四五六]|[0-9]+(?:[.,:]\d+)*\s*(?:%|％|万|亿)?(?:分钟|小时|公里|万元|个人|人次|天|元|人|个|座|场|点|年|月|日|米|秒|页|次|家|岁)?|[零一二三四五六七八九十百千万两〇]+(?:个人|分钟|小时|个|人|座|场|点|天|元|次)?/gu
const pause = /^[，、。！？：；,.!?…）”」]/u
const sizeOf = (word) =>
  Array.from(word).reduce(
    (n, c) => n + (/[MW@%]/.test(c) ? 1 : /[A-Z]/.test(c) ? 0.78 : /[\x20-\x7e]/.test(c) ? 0.61 : 1),
    0,
  )

// Greedy from the start, so appending a syllable never rebalances prior
// lines. Preserve numbers with their units and negations with the verb.
export function voiceLines(text, columns, limit = 2) {
  const words = []
  const push = (word) => {
    if (sizeOf(word) > columns - 1) words.push(...Array.from(word))
    else words.push(word)
  }
  function phrase(s) {
    if (!s) return
    if (!segmenter) return Array.from(s).forEach(push)
    for (const word of segmenter.segment(s)) push(word.segment)
  }
  const clean = text.replace(/\s+/gu, ' ')
  let index = 0
  for (const match of clean.matchAll(protectedWord)) {
    phrase(clean.slice(index, match.index))
    push(match[0])
    index = match.index + match[0].length
  }
  phrase(clean.slice(index))
  const lines = [[]]
  let used = 0,
    offset = 0
  for (const word of words) {
    const width = sizeOf(word)
    const afterPause = pause.test(lines.at(-1).at(-1)?.word || '')
    if (
      (afterPause && used >= columns * 0.6 && !pause.test(word)) ||
      (used && used + width > columns - (pause.test(word) ? 0 : 1))
    ) {
      lines.push([])
      used = 0
    }
    if (used || word.trim()) {
      lines.at(-1).push({ word, offset })
      used += width
    }
    offset += word.length
  }
  const visible = lines.slice(-limit)
  const spans = visible.flat().filter(({ word }) => /[\p{L}\p{N}]/u.test(word))
  const tail = spans.at(-1)
  const accent =
    spans.findLast(({ word }) => emphatic.test(word)) ||
    spans.findLast(
      ({ word }) =>
        word.length >= 2 && !/^(我们|他们|你们|一下|这个|那个|已经|因为|所以|如果|这里|就是)$/u.test(word),
    )
  return { visible, tail, accent }
}

// Pack backwards so that a final correction never gets split into a single
// orphan syllable by a line break inherited from the previous paragraph.
export function previousLine(text, columns) {
  const parts = voiceLines(text, columns, Infinity).visible.flat()
  let line = ''
  for (const { word } of parts.reverse()) {
    if (sizeOf(word + line) > columns - 1 || (pause.test(word) && sizeOf(line) >= columns / 2)) break
    line = word + line
  }
  return line.trim()
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const collides = (a, b, pad) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w + pad * 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + pad * 2

export function voiceOverlap({ world, view, width, height, scale }, box) {
  const area = {
    x: view.x + (box.x - width / 2) / scale,
    y: view.y + (box.y - height / 2) / scale,
    w: box.w / scale,
    h: box.h / scale,
  }
  return (
    world.nodes.some((n) => collides(area, n, 1)) ||
    world.wires.some((e) => e.caption && collides(area, e.caption, 1))
  )
}

// Work in projected pixels. No zoom, reading or layout decision consumes
// caption text or audio. A fixed footprint avoids jumping as words arrive.
export function voicePosition({ world, view, mode, width, height, scale }, extras = []) {
  const preferred = Math.round(clamp(Math.min(width / 54, height / 29), 17, 36))
  const edge = Math.max(8, preferred * 0.95)
  const space = width - 2 * edge
  if (space < 7 * preferred || height < 3 * preferred) return null
  const focusId = mode?.focusId || mode?.anchor?.primaryId || world.activeId
  const center = { x: width / 2, y: height * 0.46, w: 0, h: 0 }
  let anchor = center
  const obstacles = [...extras]
  const frame = { x: width / 2, y: height / 2, w: width, h: height }
  function project(n) {
    const b = {
      x: width / 2 + (n.x - view.x) * scale,
      y: height / 2 + (n.y - view.y) * scale,
      w: n.w * scale,
      h: n.h * scale,
    }
    if (!collides(frame, b, 0)) return
    obstacles.push(b)
    if ((n.id && n.id === focusId) || n.opening) anchor = b
  }
  for (const n of world.nodes) project(n)
  for (const e of world.wires) if (e.caption) project(e.caption)
  // A dense branch may have just a narrow gutter. Try a slightly smaller
  // two-line setting before losing the previous clause and its corrections.
  for (const [cols, lines, compact] of [
    [18, 2],
    [13, 2],
    [18, 2, true],
    [13, 2, true],
    [16, 1],
    [9, 1],
  ]) {
    const font = compact ? Math.max(16, Math.floor(preferred * 0.85)) : preferred
    const pad = Math.max(5, font * 0.38)
    const gap = lines === 1 || compact ? pad + 1 : font * 1.08
    const columns = Math.min(cols, Math.floor(space / font - 2.5))
    const w = (columns + 2.5) * font,
      h = (lines === 1 ? 1.85 : 3.7) * font
    if (h > height - 2 * edge) continue
    let best,
      cost = Infinity
    function offer(x, y) {
      const b = {
        x: clamp(x, edge + w / 2, width - edge - w / 2),
        y: clamp(y, edge + h / 2, height - edge - h / 2),
        w,
        h,
      }
      const dx = Math.abs(b.x - anchor.x),
        dy = b.y - anchor.y
      const score = Math.hypot(dx, dy) + (dy < 0 ? font * 0.85 : 0) + dx * 0.25
      if (score >= cost || obstacles.some((o) => collides(b, o, pad))) return
      best = b
      cost = score
    }
    for (const b of [anchor, ...obstacles, frame]) {
      const dy = (b.h + h) / 2 + gap,
        dx = (b.w + w) / 2 + gap
      for (const x of [anchor.x, b.x, b.x - dx, b.x + dx]) {
        offer(x, b.y + dy)
        offer(x, b.y - dy)
      }
      for (const y of [anchor.y, b.y]) {
        offer(b.x + dx, y)
        offer(b.x - dx, y)
      }
    }
    if (best) return { ...best, font, columns, lines }
  }
  // An extreme manual crop can fill every pixel with a single formula.
  // Let that crop own the screen instead of covering its contents.
  return null
}
