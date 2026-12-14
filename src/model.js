export const branches = ['idea', 'time', 'limits', 'human']
export const scenes = ['root', 'idea', 'time', 'limits', 'human']
export const titles = {
  root: 'AI 与创造力',
  idea: '灵感激发',
  time: '效率提升',
  limits: '创作边界',
  human: '人的价值',
}
export const speakers = ['周远', '林知夏']
export const durationLabel = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, '0')).join(':')
export const phaseAt = (items, time) =>
  Math.max(
    0,
    items.findLastIndex((l) => l.at <= time + 0.015),
  )
export const clamp = (v, l, h) => Math.min(h, Math.max(l, v))
export const parentOf = (all, id) => all.find((n) => n.id === id)?.group || 'root'
export const rootAsset = '/art/muse.png',
  lakeAsset = '/art/lake.png',
  soundtrack = '/art/interview.mp3'
export function coverFor(session) {
  if (session.cover === null || (!session.cover && (session.autoArt === false || session.needsReview)))
    return null
  return session.cover || (/创意|创作|艺术|绘画|美学|雕塑|创造力/.test(session.title) ? rootAsset : null)
}
export function createMap(overrides = {}, extras = []) {
  const items = [
    ['root', 'root', 'hero', 0, 0, 254, 244, 'AI 与创造力', '人类独特的价值在哪里？'],
    ['idea', 'idea', 'branch', -293, -133, 151, 57, '灵感激发'],
    ['lake', 'idea', 'photo', -508, -198, 214, 136, '一叶轻舟，落日群山'],
    ['style', 'idea', 'text', -508, -72, 222, 70, '探索多种视觉风格'],
    ['time', 'time', 'branch', 291, -137, 151, 57, '效率提升'],
    ['chart', 'time', 'chart', 510, -192, 222, 150, '初稿耗时对比'],
    ['detail', 'time', 'text', 490, -62, 165, 47, '把时间留给细节'],
    ['limits', 'limits', 'branch', -288, 124, 151, 57, '创作边界'],
    ['rights', 'limits', 'text', -483, 77, 162, 47, '素材授权与版权'],
    ['bias', 'limits', 'text', -481, 168, 150, 47, '风格同质化'],
    ['human', 'human', 'branch', 291, 135, 151, 57, '人的价值'],
    ['taste', 'human', 'text', 489, 77, 166, 47, '审美与判断力'],
    ['quote', 'human', 'quote', 519, 200, 236, 129, 'AI 给出可能性，\n人决定什么值得留下。'],
  ].map(([id, group, kind, x, y, w, h, label, desc]) => ({ id, group, kind, x, y, w, h, label, desc }))
  return [...items, ...extras].map((node) => ({
    ...node,
    ...(node.id === 'style' ? { mood: 'wow' } : {}),
    ...overrides[node.id],
  }))
}
export function frameFor(items, margin = 0) {
  const left = Math.min(...items.map((n) => n.x - n.w / 2)) - margin
  const top = Math.min(...items.map((n) => n.y - n.h / 2)) - margin
  const right = Math.max(...items.map((n) => n.x + n.w / 2)) + margin
  const bottom = Math.max(...items.map((n) => n.y + n.h / 2)) + margin
  return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top }
}
export function getCamera(items, id, space, opts = {}) {
  const target = items.find((n) => n.id === id) || items[0]
  const all = target.id === 'root',
    isGroup = target.kind === 'branch'
  const relevant = opts.intro
    ? [items[0]]
    : all
      ? items
      : isGroup
        ? items.filter((n) => n.group === id || (opts.story && n.id === 'root'))
        : [target]
  const bbox = frameFor(relevant)
  const padding = all ? (space.w > 760 ? 42 : 14) : space.w > 760 ? 65 : 26
  const ceiling = opts.intro ? 2.25 : all ? 1.63 : isGroup ? 2.65 : target.kind === 'text' ? 3.05 : 3.5
  const s = clamp(
    Math.min((space.w - 2 * padding) / bbox.w, (space.h - (all ? 32 : 56)) / bbox.h),
    0.14,
    ceiling,
  )
  return { s, x: space.x - bbox.x * s, y: space.y - bbox.y * s }
}
export function zoomAt(cam, point, scale) {
  const s = clamp(scale, 0.12, 4.8)
  return { s, x: point.x - ((point.x - cam.x) * s) / cam.s, y: point.y - ((point.y - cam.y) * s) / cam.s }
}
export function portraitMap(nodes) {
  return nodes.map((n) => {
    if (n.id === 'root') return { ...n, vertical: true }
    const i = branches.indexOf(n.group),
      side = i % 2 ? 1 : -1,
      dir = i < 2 ? -1 : 1
    if (n.kind === 'branch') return { ...n, x: side * 128, y: dir * 184, vertical: true }
    const siblings = nodes.filter((m) => m.group === n.group && m.kind !== 'branch')
    const ix = siblings.indexOf(n)
    const before = siblings.slice(0, ix).reduce((a, m) => a + m.h + 16, 0)
    return { ...n, x: side * 128, y: dir * (248 + before + n.h / 2), vertical: true }
  })
}
export function connector(a, b) {
  if (b.spine) {
    const side = Math.sign(b.x),
      dir = Math.sign(b.y)
    const outer = a.id !== 'root'
    const x1 = outer ? a.x + side * (a.w / 2 - 1) : side * 6
    const y1 = outer ? a.y : dir * (a.h / 2 - 1)
    const x2 = b.x + (outer ? side : -side) * (b.w / 2 - 1)
    const y2 = b.y
    const rail = outer ? side * 266 : side * 6
    const d =
      'M' +
      x1 +
      ' ' +
      y1 +
      ' H' +
      rail +
      ' V' +
      (y2 - dir * 14) +
      ' Q' +
      rail +
      ' ' +
      y2 +
      ' ' +
      x2 +
      ' ' +
      y2
    return { d, x1, y1, x2, y2 }
  }
  if (a.balanced && a.id !== 'root') {
    const dir = Math.sign(b.y)
    const x1 = a.x,
      y1 = a.y + dir * (a.h / 2 - 1),
      x2 = b.x,
      y2 = b.y - dir * (b.h / 2 - 1)
    if (b.rail) {
      const side = Math.sign(b.rail),
        x2 = b.x + side * (b.w / 2 - 1),
        y2 = b.y
      const d = `M ${x1} ${y1} C ${x1} ${y1 + dir * 18} ${b.rail} ${y1 + dir * 18} ${b.rail} ${y1 + dir * 34} L ${b.rail} ${y2 - dir * 14} Q ${b.rail} ${y2} ${x2} ${y2}`
      return { d, x1, y1, x2, y2 }
    }
    const mid = y1 + (y2 - y1) * 0.53
    return { d: `M ${x1} ${y1} C ${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`, x1, y1, x2, y2 }
  }
  if (a.vertical) {
    const dir = b.y > a.y ? 1 : -1
    const x1 = a.id === 'root' ? Math.sign(b.x) * 58 : a.x,
      y1 = a.y + dir * (a.h / 2 - 1)
    const x2 = b.x,
      y2 = b.y - dir * (b.h / 2 - 1)
    const mid = (y1 + y2) * 0.5
    return {
      d: 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + mid + ' ' + x2 + ' ' + mid + ' ' + x2 + ' ' + y2,
      x1,
      y1,
      x2,
      y2,
    }
  }
  const side = b.x >= a.x ? 1 : -1
  const main = a.id === 'root'
  const x1 = a.x + side * (a.w / 2 - 1)
  const y1 = a.y + (main ? (b.y >= a.y ? 35 : -35) : 0)
  const x2 = b.x - side * (b.w / 2 - 1),
    y2 = b.y
  const reach = Math.max(22, Math.abs(x2 - x1) * 0.55) * side
  return {
    d:
      'M ' +
      x1 +
      ' ' +
      y1 +
      ' C ' +
      (x1 + reach) +
      ' ' +
      y1 +
      ' ' +
      (x2 - reach) +
      ' ' +
      y2 +
      ' ' +
      x2 +
      ' ' +
      y2,
    x1,
    y1,
    x2,
    y2,
  }
}
export function exportMarkdown(name, nodes, transcript) {
  const lines = ['# ' + name, '', '## ' + nodes[0].label, '', nodes[0].desc]
  for (const id of branches) {
    const node = nodes.find((n) => n.id === id)
    lines.push('', '### ' + node.label, '')
    for (const n of nodes.filter((m) => m.group === id && m.id !== id)) {
      lines.push(
        '- ' +
          n.label.replaceAll('\n', '') +
          (n.id === 'chart' ? '（常规创作 120 分钟，AI 辅助 30 分钟）' : ''),
      )
    }
  }
  lines.push('', '## 访谈记录', '', '示例访谈，人物、内容和图表数据均为虚构。', '')
  for (const line of transcript)
    lines.push('**' + durationLabel(line.at) + ' ' + speakers[line.who] + '**  ' + line.text, '')
  return lines.join('\n')
}

// Arrange leaves in paired rows above and below the topic on square displays.
export function balancedMap(nodes) {
  const result = []
  const root = nodes[0]
  result.push({ ...root, balanced: true })
  for (const [i, group] of branches.entries()) {
    const hub = nodes.find((n) => n.id === group)
    if (!hub) continue
    const side = i % 2 === 0 ? -1 : 1,
      dir = i < 2 ? -1 : 1
    const leaves = nodes.filter((n) => n.group === group && n.id !== group)
    result.push({ ...hub, balanced: true, x: side * (hub.emphasis ? 248 : 232), y: dir * 127 })
    let offset = 199
    const notes = leaves.filter((n) => n.kind === 'text')
    if (leaves.length === 3 && notes.length === 2 && notes.every((n) => n.w <= 214)) {
      const media = leaves.find((n) => n.kind !== 'text')
      const h = notes[0].h + notes[1].h + 16,
        block = Math.max(media.h, h)
      result.push({ ...media, balanced: true, x: side * (260 + media.w / 2), y: dir * (offset + block / 2) })
      let y = dir * (offset + block / 2) - h / 2
      for (const n of notes) {
        result.push({ ...n, balanced: true, rail: side * 244, x: side * (228 - n.w / 2), y: y + n.h / 2 })
        y += n.h + 16
      }
      continue
    }
    for (let j = 0; j < leaves.length; j += 2) {
      const row = leaves.slice(j, j + 2)
      if (row[1] && row[1].w > row[0].w) row.reverse()
      const diff = row.length === 1 ? 0 : row[0].w + row[1].w + 16
      row.forEach((n, k) => {
        const x = row.length === 1 ? 225 : 244 + ((k ? -1 : 1) * (diff - n.w)) / 2
        result.push({ ...n, balanced: true, x: side * x, y: dir * (offset + n.h / 2) })
      })
      offset += Math.max(...row.map((n) => n.h)) + 16
    }
  }
  return result
}

export function boardLayout(w, h) {
  if (w < 540 && h > w * 1.18) return 'portrait'
  if (w < 1170 && h > w * 0.74) return 'balanced'
  return 'landscape'
}
