// All positions are in world coordinates. The projector, controller, replay and
// still export all look at the same graph through a movable camera.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const valid = (n) => Number.isFinite(n)
const tau = Math.PI * 2
const first = (value) => String(value || '').trim()
const letters = (str) => Array.from(first(str)).reduce((v, c) => v + (/[ -~]/u.test(c) ? 0.58 : 1), 0)
const idOf = (node, fallback) => first(node?.id) || fallback
// Long lists of peers share a line through the middle of the paper.
// This is a routing decision only. Never introduce a parent in the data.
const columnSize = 12
function readable(color, night) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color
  const rgb = color
    .slice(1)
    .match(/../g)
    .map((s) => parseInt(s, 16))
  const luma = rgb[0] * 0.213 + rgb[1] * 0.715 + rgb[2] * 0.072
  if ((!night && luma <= 123) || (night && luma >= 155)) return color
  const f = night ? (155 - luma) / (255 - luma) : (luma - 123) / luma
  return (
    '#' +
    rgb
      .map((n) =>
        Math.round(mix(n, night ? 255 : 0, f))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
const defaultColors = ['#7745ae', '#147e76', '#cb5940', '#3467b3', '#b33a72', '#91601b', '#34805b', '#a545a0']
const palettes = {
  ink: ['#12705c', '#b45236', '#385e86', '#866c3c', '#746190', '#3d806c'],
  night: ['#8ee3d4', '#ffc18b', '#c6b0ff', '#9ac5ff', '#ffa3c6', '#bce093'],
  sketch: ['#1d7390', '#c4692f', '#308670', '#ac456d', '#7555af', '#9d651c'],
}
function bounds(items) {
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity
  for (const node of items) {
    const w = node.w / 2,
      h = node.h / 2
    l = Math.min(l, node.x - w)
    t = Math.min(t, node.y - h)
    r = Math.max(r, node.x + w)
    b = Math.max(b, node.y + h)
    if (node.image) {
      l = Math.min(l, node.ix - 158)
      r = Math.max(r, node.ix + 158)
      t = Math.min(t, node.iy - 104)
      b = Math.max(b, node.iy + 104)
    }
  }
  return { x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t }
}
export function layoutContinuousGraph(graph) {
  const nodes = [],
    byId = new Map(),
    links = []
  function put(n) {
    nodes.push(n)
    byId.set(n.id, n)
    if (n.parent) links.push({ from: byId.get(n.parent), to: n })
    return n
  }
  const title = first(graph.title) || '现场记录'
  const root = put({
    id: 'root',
    label: title,
    type: 'root',
    x: 0,
    y: 0,
    w: 514,
    h: 410,
    level: 0,
    side: 0,
    image: null,
    cover: graph.cover,
    emblem: graph.emblem,
  })
  const night = graph.theme === 'night' || graph.dark === true
  const colors = graph.colors?.length
    ? graph.colors
    : night
      ? palettes.night
      : palettes[graph.theme] || defaultColors
  const sides = [[], []]
  const branches = graph.branches || []
  const presentation = graph.presentation === true
  for (const [index, branch] of branches.entries()) {
    const side = branch.side === 1 || branch.side === -1 ? branch.side : index % 2 ? 1 : -1
    const groups = (branch.groups || []).map((group, i) => {
      const items = (group.items || []).map((item, j) => {
        if (typeof item === 'string') item = { text: item }
        const lines = Math.max(1, Math.ceil(letters(item.text) / 13))
        const artOnly = !!item.image && !first(item.text)
        return {
          ...item,
          label: first(item.text),
          artOnly,
          h: artOnly ? 220 : presentation ? Math.max(93, lines * 47 + 32) : Math.max(67, lines * 39 + 25),
          lines,
          j,
        }
      })
      const separate = items.filter((n) => n.image).length > (presentation ? 0 : 1)
      if (separate) for (const n of items) if (n.image) n.h = Math.max(n.h, 220)
      const h = Math.max(
        group.label ? 93 : 65,
        items.reduce((sum, n) => sum + n.h, 0),
        items.some((p) => p.image) ? 220 : 0,
      )
      return { ...group, items, h, i, separate }
    })
    const h = Math.max(153, groups.reduce((a, q) => a + q.h, 0) + Math.max(0, groups.length - 1) * 32)
    sides[side === 1 ? 1 : 0].push({ branch, side, groups, index, h, id: idOf(branch, 'b-' + index) })
  }
  for (const list of sides) {
    const rail = list.length > 8
    let offset = 0
    for (let start = 0; start < list.length; start += columnSize) {
      const column = list.slice(start, start + columnSize)
      const gap = rail ? 64 : presentation ? 119 : 84
      const span = (rows) => rows.reduce((sum, n) => sum + n.h, 0) + Math.max(0, rows.length - 1) * gap
      const split = Math.ceil(column.length / 2)
      let top = rail ? -span(column.slice(0, split)) - gap : -span(column) / 2
      for (const [row, { branch, side, groups, index, h, id }] of column.entries()) {
        if (rail && row === split) top = gap
        const color = graph.colors
          ? readable(colors[index % colors.length], night)
          : colors[index % colors.length]
        const meta = { color, side, branch: id, index, presentation }
        const hub = put({
          ...meta,
          id,
          label: first(branch.label),
          type: 'branch',
          x: side * (576 + offset),
          rail,
          y: top + h / 2,
          w: 392,
          h: 130,
          level: 1,
          parent: root.id,
          icon: branch.icon,
        })
        let y = top
        for (const group of groups) {
          const gl = first(group.label)
          // Keep implicit point IDs when an existing topic becomes a named group.
          const gid = idOf(group, !gl && group.i === 0 ? id : id + '-g-' + group.i)
          let parent = hub
          if (gl) {
            parent = put({
              ...meta,
              id: gid,
              label: gl,
              type: 'group',
              x: side * (1040 + offset),
              y: y + group.h / 2,
              w: 290,
              h: 94,
              level: 2,
              parent: id,
              icon: group.icon,
            })
          }
          const sum = group.items.reduce((a, v) => a + v.h, 0)
          let iy = y + (group.h - sum) / 2
          for (const item of group.items) {
            const x = side * (offset + (gl ? 1560 : 1157))
            const node = put({
              ...meta,
              id: idOf(item, gid + '-p-' + item.j),
              type: 'point',
              parent: parent.id,
              group: gid,
              x,
              y: iy + item.h / 2,
              w: item.artOnly ? 310 : presentation ? 510 : 476,
              h: item.h,
              level: 3,
              label: item.label,
              lines: item.lines,
              image: item.image,
              artOnly: item.artOnly,
              ix: item.artOnly ? x : x + side * 433,
              iy: group.separate || item.artOnly ? iy + item.h / 2 : y + group.h / 2,
              accent: item.accent,
              icon: item.icon,
            })
            iy += node.h
          }
          y += group.h + 32
        }
        top += h + gap
      }
      offset += column.some((b) => b.groups.some((g) => first(g.label))) ? 2120 : 1710
    }
  }
  const world = { nodes, byId, links, root, night, activeId: graph.activeId || null, extent: bounds(nodes) }
  return world
}
export function fitContinuous(world, width = 1920, height = 1080, focusId = null, margin = 0.91) {
  const focus = world.byId.get(focusId)
  let area = world.extent
  if (focus && focus.type !== 'root') {
    const branch = world.byId.get(focus.branch)
    // Preserve the route to the hub. For a long sub-tree, keep neighbours on
    // screen instead of shrinking all its text to fit at once.
    const nearby = world.nodes.filter(
      (n) =>
        n.branch === focus.branch &&
        (n.id === focus.id ||
          n.parent === focus.id ||
          n.id === focus.parent ||
          n.parent === focus.parent ||
          Math.abs(n.y - focus.y) < 270),
    )
    area = bounds(nearby)
    if (area.h > 1160) area = { ...area, y: focus.y, h: 1100 }
    if (branch && Math.abs(branch.y - area.y) < 620) {
      const left = Math.min(branch.x - branch.w / 2, area.x - area.w / 2),
        right = Math.max(branch.x + branch.w / 2, area.x + area.w / 2)
      area = { ...area, x: (left + right) / 2, w: right - left }
    }
    if (Math.abs(area.y) < 330 && area.w < 1920 && Math.abs(branch?.x) <= 576) {
      const edge = Math.max(Math.abs(area.x) + area.w / 2, 760)
      const top = Math.min(-210, area.y - area.h / 2),
        bottom = Math.max(210, area.y + area.h / 2)
      area = { x: (focus.side * (edge - 280)) / 2, w: edge + 280, h: bottom - top, y: (top + bottom) / 2 }
    }
  }
  const ref = Math.min(width / 1920, height / 1080) || 1
  const k = Math.min(
    focus ? 1.31 : 1.5,
    (Math.min(width / Math.max(area.w, 2), height / Math.max(area.h, 2)) * margin) / ref,
  )
  return { x: area.x, y: area.y, k }
}
export function interpolateCamera(a, b, t, travel = true) {
  const f = ease(clamp(t, 0, 1))
  const distance = Math.hypot(b.x - a.x, b.y - a.y) * Math.min(a.k, b.k)
  const pull = travel ? Math.min(0.49, Math.max(0, (distance - 420) / 3800)) : 0
  return {
    x: mix(a.x, b.x, f),
    y: mix(a.y, b.y, f),
    k: Math.exp(mix(Math.log(a.k), Math.log(b.k), f)) * (1 - pull * Math.sin(Math.PI * f)),
  }
}
export function interpolateWorld(prev, next, f) {
  if (f >= 1 || !prev) return next
  const byId = new Map()
  const nodes = next.nodes.map((n) => {
    const p = prev.byId.get(n.id)
    const m = p
      ? {
          ...n,
          x: mix(p.x, n.x, f),
          y: mix(p.y, n.y, f),
          ix: n.image ? mix(p.ix ?? n.ix, n.ix, f) : n.ix,
          iy: n.image ? mix(p.iy ?? n.iy, n.iy, f) : n.iy,
        }
      : { ...n, reveal: f }
    byId.set(m.id, m)
    return m
  })
  return {
    ...next,
    nodes,
    byId,
    links: next.links.map(({ from, to }) => ({ from: byId.get(from.id), to: byId.get(to.id) })),
  }
}
export function continuousScale(view, w, h) {
  return view.k * Math.min(w / 1920, h / 1080)
}
export function hitContinuous(world, point) {
  return world.nodes.findLast(
    (n) =>
      (Math.abs(n.x - point.x) < n.w / 2 && Math.abs(n.y - point.y) < n.h / 2) ||
      (n.image && Math.abs(n.ix - point.x) < 158 && Math.abs(n.iy - point.y) < 105),
  )
}

const bodyFont = '"PingFang SC","Microsoft Yahei","Noto Sans CJK SC",sans-serif'
const titleFont = '"Songti SC","STSong","Noto Serif CJK SC","PingFang SC",serif'
function splitLines(str, count) {
  const chars = Array.from(str)
  if (count < 2 || chars.length < 2) return [str]
  const out = []
  for (let i = count; i > 1; i--) {
    let k = Math.ceil(chars.length / i)
    if (/[a-z0-9]/i.test(chars[k - 1]) && /[a-z0-9]/i.test(chars[k])) {
      let l = k,
        r = k
      while (l > 0 && /[a-z0-9]/i.test(chars[l - 1])) l--
      while (r < chars.length && /[a-z0-9]/i.test(chars[r])) r++
      if (l && r < chars.length) k = k - l < r - k ? l : r
      else if (l || r < chars.length) k = l || r
    }
    if (/^[，、。？！：；…）》」]/u.test(chars[k])) k++
    out.push(chars.splice(0, k).join('').trim())
  }
  return [...out, chars.join('').trim()]
}
function label(ctx, node, px, weight, color, y, maxWidth, lineCount = 1, font = bodyFont) {
  const lines = splitLines(node.label, lineCount)
  let size = px
  ctx.font = weight + ' ' + size + 'px ' + font
  const width = Math.max(1, ...lines.map((s) => ctx.measureText(s).width))
  if (width > maxWidth) size *= maxWidth / width
  ctx.font = weight + ' ' + size + 'px ' + font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  lines.forEach((s, i) => ctx.fillText(s, node.x, y + (i - (lines.length - 1) / 2) * size * 1.13, maxWidth))
}
const circle = (c, x, y, r, fill) => {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
}
const rounded = (c, x, y, w, h, r, fill, stroke, width = 1) => {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = width
    c.stroke()
  }
}
function path(c, p, color, edge, sz = 3) {
  const shape = new Path2D(p)
  if (color) {
    c.fillStyle = color
    c.fill(shape)
  }
  if (edge) {
    c.lineWidth = sz
    c.strokeStyle = edge
    c.stroke(shape)
  }
}
function plotPhoto(c, img, x, y, w, h, radius = 15) {
  if (!(img?.naturalWidth || img?.width)) return
  c.save()
  c.beginPath()
  c.roundRect(x - w / 2, y - h / 2, w, h, radius)
  c.clip()
  const s = Math.min(w / (img.naturalWidth || img.width), h / (img.naturalHeight || img.height))
  const iw = (img.naturalWidth || img.width) * s,
    ih = (img.naturalHeight || img.height) * s
  c.drawImage(img, x - iw / 2, y - ih / 2, iw, ih)
  c.restore()
}
function flower(c, x, y, r, col) {
  c.save()
  c.translate(x, y)
  c.rotate(0.22)
  for (let i = 0; i < 7; i++) {
    c.rotate(tau / 7)
    c.beginPath()
    c.ellipse(0, -0.5 * r, 0.258 * r, 0.56 * r, 0, 0, tau)
    c.fillStyle = col
    c.fill()
  }
  circle(c, 0, 0, r * 0.31, '#efa040')
  c.restore()
}
function sparkle(c, x, y, r, col) {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  path(c, 'M0 -1 Q.11 -.09 .82 0 Q.11 .09 0 1 Q-.11 .09 -.82 0 Q-.11 -.09 0 -1', col)
  c.restore()
}
function emblem(c, purple) {
  c.save()
  c.beginPath()
  c.roundRect(-203, -166, 406, 216, [102, 102, 36, 36])
  c.clip()
  rounded(c, -222, -172, 444, 227, 0, '#f0e7fd')
  circle(c, 64, -80, 62, '#f5aa52')
  path(c, 'M-235 -34 Q-75 -112 29 -43 T217 -55 L240 75 H-232Z', '#b99cdc')
  path(c, 'M-234 -58 Q-130 -111 -36 -32 T214 -18 L206 70 H-239Z', purple)
  path(c, 'M-219 34 Q-38 -55 0 -22 Q79 -75 236 -20 L236 77 H-234Z', '#21877f')
  path(c, 'M38 -36 Q-49 -13 -13 -2 Q82 24 -94 60 H43 Q113 18 34 0 Q-23 -17 38 -36', '#fff2c9')
  path(c, 'M-85 -110 q21 -12 35 7 q3 -19 24 -20 M-36 -137 q14 -6 22 4 q5 -13 17 -13', null, '#31233c', 4)
  c.restore()
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(sign, 1)
    c.translate(156, 54)
    c.rotate(0.18)
    path(c, 'M0 0 Q-10 -38 28 -113', null, '#1c4350', 5)
    for (const [x, y, a, k] of [
      [6, -32, -0.68, 1],
      [12, -55, 0.86, 0.9],
      [20, -88, -0.3, 0.72],
    ]) {
      c.save()
      c.translate(x, y)
      c.rotate(a)
      c.scale(k, k)
      path(c, 'M0 0 Q-39 -31 0 -72 Q29 -30 0 0Z', '#1c4350')
      c.restore()
    }
    flower(c, -14, -19, sign === 1 ? 35 : 25, sign === 1 ? '#df789c' : '#f7c762')
    c.restore()
  }
  sparkle(c, -179, -152, 22, '#bf467a')
  sparkle(c, 185, -126, 18, '#eaa249')
}
function drawHub(c, n, img, night) {
  c.save()
  const dark = night ? '#fffcf4' : '#2c233b'
  const art = img?.naturalWidth || n.emblem
  if (img?.naturalWidth) plotPhoto(c, img, 0, -64, 429, 229, 35)
  else if (n.emblem) emblem(c, '#714398')
  else {
    for (let k = -1; k <= 1; k++) {
      c.beginPath()
      c.ellipse(0, -94, 64, 24, (k * Math.PI) / 3, 0, tau)
      c.strokeStyle = night ? '#c6afe5' : '#7757a4'
      c.lineWidth = 4
      c.stroke()
    }
    circle(c, 0, -94, 15, '#ee9553')
    circle(c, 54, -107, 9, '#2fa493')
  }
  const rows = Math.max(1, Math.ceil(letters(n.label) / 9))
  const size = Math.min(85, rows === 1 ? 85 : 142 / rows)
  label(c, n, size, 720, dark, art ? 118 : 61, 488, rows, titleFont)
  const r = art ? 181 : 151
  path(c, 'M-180 ' + r + ' q108 -16 356 -2 q-103 0 -299 8Z', night ? '#f6b983' : '#eb9b3e')
  c.restore()
}
const railX = (n) => n.x - n.side * 274
function drawRails(c, world) {
  const rails = new Map()
  for (const n of world.nodes) {
    if (!n.rail) continue
    const x = railX(n)
    const rail = rails.get(x) || { l: 10, r: 10, side: n.side, alpha: 0 }
    const end = n.y - Math.sign(n.y - 10) * 43
    rail.l = Math.min(rail.l, end)
    rail.r = Math.max(rail.r, end)
    rail.alpha = Math.max(rail.alpha, n.reveal ?? 1)
    rails.set(x, rail)
  }
  if (!rails.size) return
  c.save()
  c.lineWidth = 8
  c.strokeStyle = world.night ? '#9f9aba' : '#897f9e'
  for (const [x, { l, r, side, alpha }] of rails) {
    c.globalAlpha = alpha
    c.beginPath()
    c.moveTo(230 * side, 10)
    c.lineTo(x, 10)
    c.moveTo(x, l)
    c.lineTo(x, r)
    c.stroke()
  }
  c.restore()
}
function drawWire(c, a, b, hot, night) {
  const d = b.side
  const originX = a.x + d * (a.type === 'root' ? a.w * 0.45 : a.w / 2 - 9)
  const targetX = b.x - d * (b.w / 2 - 6)
  const y1 = a.type === 'root' ? a.y + 10 : a.type === 'group' ? a.y + 35 : a.y
  const y2 = b.artOnly ? b.y : b.type === 'group' ? b.y + 35 : b.type === 'point' ? b.y + b.h / 2 - 8 : b.y
  const bend = b.type === 'branch' ? 0.54 : 0.44
  const x1 = mix(originX, targetX, bend),
    x2 = mix(targetX, originX, bend)
  const s = (b.type === 'branch' ? 16 : b.type === 'group' ? 9 : 4) * (hot ? 1.18 : 1)
  c.save()
  c.globalAlpha *= b.reveal ?? 1
  c.beginPath()
  if (b.rail) {
    const x = railX(b)
    c.moveTo(x, b.y - Math.sign(b.y - 10) * 43)
    c.quadraticCurveTo(x, b.y, x + 43 * d, b.y)
    c.lineTo(targetX, b.y)
  } else {
    c.moveTo(originX, y1)
    c.bezierCurveTo(x1, y1, x2, y2, targetX, y2)
  }
  c.lineWidth = s
  c.strokeStyle = b.color
  if (!hot) c.globalAlpha *= b.type === 'point' ? 0.65 : 0.88
  if (b.reveal != null && b.reveal < 1) {
    const len = Math.abs(y1 - y2) + Math.abs(targetX - originX)
    c.setLineDash([len * b.reveal, len * 2])
  }
  c.stroke()
  c.restore()
}
function paintPoint(c, n, highlight, night) {
  const { x, y, w, h, side, color } = n,
    yy = y + h / 2 - 8
  if (highlight) {
    rounded(c, x - w / 2 - 2, y - h / 2 + 4, w + 4, h - 8, 14, night ? '#ffffff1d' : color + '18')
  }
  label(
    c,
    n,
    n.presentation ? 40 : 33.5,
    highlight || n.accent ? 650 : 490,
    highlight ? color : night ? '#f7f3ff' : '#302b38',
    y - 6,
    w - 34,
    n.lines,
  )
  c.save()
  c.globalAlpha *= highlight ? 0.97 : 0.54
  const x1 = x - (side * w) / 2,
    x2 = x + (side * w) / 2
  c.beginPath()
  c.moveTo(x1, yy - 2.15)
  c.quadraticCurveTo(x, yy - 1.7, x2, yy)
  c.quadraticCurveTo(x, yy + 2.1, x1, yy + 2.15)
  c.closePath()
  c.fillStyle = color
  c.fill()
  c.restore()
  circle(c, x1, yy, highlight ? 7.2 : 4.5, color)
  if (n.image) {
    c.save()
    c.strokeStyle = color
    c.lineWidth = 2.5
    c.globalAlpha *= 0.65
    c.beginPath()
    c.moveTo(x2, yy)
    c.bezierCurveTo(x2 + side * 27, yy, n.ix - side * 183, n.iy, n.ix - side * 148, n.iy)
    c.stroke()
    c.restore()
  }
}
export function paintContinuousGraph(
  c,
  world,
  view,
  {
    width = c.canvas.width,
    height = c.canvas.height,
    images,
    activeId = world.activeId,
    grid = true,
    mark = null,
  } = {},
) {
  const k = continuousScale(view, width, height)
  if (!k || !world) return
  const { night } = world
  const active = world.byId.get(activeId)
  const chain = new Set()
  for (let n = active; n && !chain.has(n.id); n = world.byId.get(n.parent)) chain.add(n.id)
  const color = night ? '#191b2a' : '#fbfaf4'
  c.save()
  c.fillStyle = color
  c.fillRect(0, 0, width, height)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.translate(width / 2 - k * view.x, height / 2 - k * view.y)
  c.scale(k, k)
  const w = width / 2 / k,
    h = height / 2 / k
  if (grid) {
    const gap = 44 * 2 ** Math.floor(Math.log2(38 / k))
    c.beginPath()
    for (let y = Math.floor((view.y - h) / gap) * gap; y <= view.y + h; y += gap) {
      for (let x = Math.floor((view.x - w) / gap) * gap; x <= view.x + w; x += gap)
        c.rect(x, y, 1.42 / k, 1.42 / k)
    }
    c.fillStyle = night ? '#d3d7ee19' : '#7f746425'
    c.fill()
  }
  drawRails(c, world)
  for (const { from, to } of world.links) drawWire(c, from, to, chain.has(to.id), night)
  for (const n of world.nodes) {
    const { x, y, side, type, color } = n
    if (Math.abs(x - view.x) > w + 910 || Math.abs(y - view.y) > h + 530) continue
    const hit = chain.has(n.id),
      light = night ? '#1d1c30' : '#fffdf7'
    c.save()
    if (n.reveal != null && n.reveal < 1) {
      const u = clamp((n.reveal - 0.15) / 0.85, 0, 1)
      c.globalAlpha *= u
      c.translate(side * (u - 1) * 28, 0)
    }
    if (type === 'root') drawHub(c, n, images?.get(n.cover), night)
    if (type === 'branch') {
      if (hit) rounded(c, x - 204, y - 65, 408, 130, 61, null, color + '5c', 5)
      rounded(c, x - 194, y - 54, 388, 108, 50, color)
      const nLines = Math.max(1, Math.ceil(letters(n.label) / 8))
      c.globalAlpha *= n.swap ?? 1
      label(c, n, Math.min(51, 81 / Math.max(1, nLines)), 660, light, y - 1, 352, nLines)
    }
    if (type === 'group') {
      const l = x - side * 145,
        r = x + side * 145
      c.beginPath()
      c.moveTo(l, y + 30)
      c.quadraticCurveTo(x, y + 26, r, y + 32)
      c.lineTo(r, y + 38)
      c.quadraticCurveTo(x, y + 34, l, y + 40)
      c.fillStyle = color
      c.fill()
      label(c, n, 41, 650, color, y - 7, 271, letters(n.label) > 8 ? 2 : 1)
      if (hit) circle(c, r, y + 35, 8, color)
    }
    if (type === 'point' && !n.artOnly) paintPoint(c, n, hit, night)
    if (n.image) {
      const img = images?.get(n.image)
      if (img?.naturalWidth || img?.width) {
        rounded(c, n.ix - 154, n.iy - 101, 308, 202, 26, '#fffbf5', hit ? color : color + '3e', hit ? 5 : 2)
        plotPhoto(c, img, n.ix, n.iy, 298, 192, 21)
      }
    }
    if (mark) mark(c, n, hit)
    c.restore()
  }
  c.restore()
}
export function loadContinuousImages(world, images, invalidate) {
  const incoming = []
  const wanted = new Set()
  for (const n of world.nodes) {
    const key = n.type === 'root' ? n.cover : n.image
    if (!key || typeof key !== 'string') continue
    wanted.add(key)
    if (images.has(key)) continue
    const img = new Image()
    images.set(key, img)
    incoming.push(
      new Promise((resolve) => {
        img.onload = img.onerror = () => {
          img.onload = img.onerror = null
          resolve()
          invalidate?.()
        }
        img.src = key
      }),
    )
  }
  for (const k of images.keys()) if (!wanted.has(k)) images.delete(k)
  return Promise.all(incoming)
}

// Zoom about a world point under the cursor, including between two fingers.
export function zoomContinuous(view, w, h, at, factor) {
  const k = clamp(view.k * factor, 0.003, 12)
  const change = 1 / continuousScale(view, w, h) - 1 / continuousScale({ k }, w, h)
  return { x: view.x + (at.x - w / 2) * change, y: view.y + (at.y - h / 2) * change, k }
}
export function bindContinuousGestures(canvas, current, change, tap) {
  const points = new Map()
  const before = canvas.style.touchAction
  canvas.style.touchAction = 'none'
  function xy(e) {
    const r = canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const size = () => [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)]
  function zoom(e) {
    e.preventDefault()
    e.stopPropagation()
    const [w, h] = size()
    change(
      zoomContinuous(
        current(),
        w,
        h,
        xy(e),
        Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -200, 200) * 0.0028),
      ),
    )
  }
  let drag = false,
    origin = null
  const avg = (a, b) => (b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a)
  const gap = (a, b) => (b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1)
  function down(e) {
    if (e.button > 0 || points.size >= 2) return
    e.stopPropagation()
    if (!points.size) {
      drag = false
      origin = xy(e)
    } else drag = true
    points.set(e.pointerId, xy(e))
    canvas.setPointerCapture?.(e.pointerId)
  }
  function move(e) {
    if (!points.has(e.pointerId)) return
    e.stopPropagation()
    const p = xy(e),
      prev = [...points.values()]
    if (!drag && Math.hypot(p.x - origin.x, p.y - origin.y) < 3) return
    drag = true
    points.set(e.pointerId, p)
    const now = [...points.values()]
    const a = avg(...prev),
      b = avg(...now),
      [w, h] = size()
    const v = zoomContinuous(current(), w, h, a, gap(...now) / gap(...prev))
    const k = continuousScale(v, w, h)
    change({ ...v, x: v.x + (a.x - b.x) / k, y: v.y + (a.y - b.y) / k })
  }
  function up(e) {
    if (!points.delete(e.pointerId)) return
    e.stopPropagation()
    if (!drag && e.type === 'pointerup' && tap) {
      const [w, h] = size(),
        v = current(),
        p = xy(e),
        k = continuousScale(v, w, h)
      tap({ x: v.x + (p.x - w / 2) / k, y: v.y + (p.y - h / 2) / k })
    }
  }
  const handlers = {
    wheel: zoom,
    pointerdown: down,
    pointermove: move,
    pointerup: up,
    pointercancel: up,
    lostpointercapture: up,
  }
  for (const [name, fn] of Object.entries(handlers)) canvas.addEventListener(name, fn, { passive: false })
  return () => {
    canvas.style.touchAction = before
    for (const [name, fn] of Object.entries(handlers)) canvas.removeEventListener(name, fn)
  }
}
export function mountContinuousCanvas(canvas, { motion = true, onViewChange, interactive = true } = {}) {
  const c = canvas.getContext('2d'),
    images = new Map()
  let world,
    cam = { x: 0, y: 0, k: 1 },
    target,
    from,
    old,
    manual = null,
    start = 0,
    duration = 0,
    raf = 0,
    disposed = false
  function auto() {
    return fitContinuous(world, canvas.width, canvas.height, world.activeId)
  }
  function request() {
    if (!disposed && !raf) raf = requestAnimationFrame(draw)
  }
  function draw(now) {
    raf = 0
    if (!world || disposed) return
    const t = duration ? clamp((now - start) / duration, 0, 1) : 1
    cam = t >= 1 ? target : interpolateCamera(from, target, t)
    paintContinuousGraph(c, interpolateWorld(old, world, ease(Math.min(1, t * 1.65))), cam, { images })
    if (t < 1) request()
    else old = null
  }
  function goto(view, animate = true) {
    if (!world) return
    from = cam
    target = view?.fit ? fitContinuous(world, canvas.width, canvas.height) : view || auto()
    start = performance.now()
    const delta = Math.hypot(target.x - from.x, target.y - from.y)
    duration = motion && animate ? Math.min(1600, 650 + delta * 0.32) : 0
    if (!duration) cam = target
    request()
  }
  function resize() {
    const scale = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.max(1, Math.round(canvas.clientWidth * scale)),
      h = Math.max(1, Math.round(canvas.clientHeight * scale))
    if (canvas.width === w && canvas.height === h) return
    canvas.width = w
    canvas.height = h
    goto(manual, false)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function setView(view, animate = false, report = false) {
    if (view && (![view.x, view.y, view.k].every(valid) || view.k <= 0)) return
    manual = view || null
    goto(manual, animate)
    if (report) onViewChange?.(manual)
  }
  const unbind = interactive
    ? bindContinuousGestures(
        canvas,
        () => cam,
        (v) => setView(v, false, true),
        (point) => {
          if (!world) return
          const n = hitContinuous(world, point)
          if (n)
            setView(
              {
                ...fitContinuous(world, canvas.width, canvas.height, n.type === 'root' ? null : n.id),
                fit: n.type === 'root',
              },
              true,
              true,
            )
        },
      )
    : () => {}
  return {
    update(graph) {
      const next = layoutContinuousGraph(graph)
      const changed =
        !world ||
        next.activeId !== world.activeId ||
        next.nodes.length !== world.nodes.length ||
        next.nodes.some((n) => {
          const p = world.byId.get(n.id)
          return !p || n.x !== p.x || n.y !== p.y || n.label !== p.label || n.image !== p.image
        })
      if (changed) old = world
      world = next
      loadContinuousImages(world, images, request)
      if (changed) goto(manual, !!old)
      else request()
    },
    setView: (view) => setView(view),
    fit() {
      if (world) setView({ ...fitContinuous(world, canvas.width, canvas.height), fit: true }, true, true)
    },
    follow() {
      setView(null, true, true)
    },
    destroy() {
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      unbind()
      images.clear()
    },
  }
}
