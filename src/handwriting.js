import { lettering, ribbons, seal } from './signaturePaths.js'

export const signatureTiming = {
  stamp: 1.85,
  title: 1.44,
  end: 3.8,
  replaySpeed: 1.42,
}
const { stamp, title, end } = signatureTiming

const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// Measure once in SVG units. The outline and guide live in the same coordinate
// space, so the nib stays on the leading edge at any window size or pixel ratio.
function measure([outline, route]) {
  const guide = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  guide.setAttribute('d', route)
  return {
    ink: new Path2D(outline),
    route: new Path2D(route),
    length: guide.getTotalLength(),
    point: (d) => guide.getPointAtLength(d),
  }
}
function prepare(canvas, width, height, left = 0, top = 0) {
  const ctx = canvas.getContext('2d')
  const scale = (Math.min(3, Math.max(2, devicePixelRatio || 1)) * canvas.clientWidth) / width
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  ctx.setTransform(scale, 0, 0, scale, -left * scale, -top * scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  return ctx
}
function stroke(ctx, part, amount, width, color) {
  if (amount <= 0) return
  ctx.fillStyle = color
  if (amount >= 1) {
    ctx.fill(part.ink)
    return
  }
  ctx.save()
  ctx.clip(part.ink)
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.setLineDash([amount * part.length, part.length])
  ctx.stroke(part.route)
  ctx.restore()
}
function glow(ctx, { x, y }, size) {
  ctx.save()
  ctx.fillStyle = '#eb8e391f'
  ctx.beginPath()
  ctx.arc(x, y, 2.55 * size, 0, 2 * Math.PI)
  ctx.fill()
  ctx.fillStyle = '#cc5427'
  ctx.beginPath()
  ctx.arc(x, y, size, 0, 2 * Math.PI)
  ctx.fill()
  ctx.restore()
}

function traceKnot(entryX, entryY) {
  const parts = ribbons.map(measure)
  // Between the ribbons only the tip and its hairline wake are visible.
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  let route = `M${entryX} ${entryY} C115 ${entryY} 216 149 361 219`
  const turns = ['Q243 224', 'Q203 361', 'Q342 356', 'Q353 182', 'L', 'Q232 404', 'Q434 368']
  for (const [i, part] of parts.entries()) {
    path.setAttribute('d', route)
    part.start = path.getTotalLength()
    const { x, y } = parts[i + 1]?.point(0) ?? { x: 455, y: 370 }
    route += ribbons[i][1].replace(/^M[\d.]+ [\d.]+/, ' ') + ' ' + turns[i] + ' ' + x + ' ' + y
  }
  path.setAttribute('d', route)
  const travel = new Path2D(route)
  const length = path.getTotalLength()
  const square = new Path2D(seal)
  return (ctx, time, replay) => {
    ctx.clearRect(-446, 42, 1464, 488)
    const progress = clamp(time / stamp)
    const distance = length * (progress * 0.76 + smooth(progress) * 0.24)
    const ink = ctx.createLinearGradient(130, 82, 425, 463)
    ink.addColorStop(0, '#132e28')
    ink.addColorStop(0.52, '#235045')
    ink.addColorStop(1, '#0e2921')
    if (replay && progress < 1) {
      ctx.globalAlpha = 1 - 0.79 * smooth(time / 0.43)
      ctx.fillStyle = ink
      for (const part of parts) ctx.fill(part.ink)
      ctx.fillStyle = '#c9502b'
      ctx.fill(square)
      ctx.globalAlpha = 1
    }
    for (const part of parts) stroke(ctx, part, (distance - part.start) / part.length, 86, ink)
    if (progress < 1) {
      ctx.save()
      const tail = Math.min(distance, 237, length - distance)
      ctx.lineWidth = 6
      ctx.strokeStyle = '#e9984ec7'
      ctx.setLineDash([tail, length + 1])
      ctx.lineDashOffset = tail - distance
      ctx.stroke(travel)
      ctx.restore()
      glow(ctx, path.getPointAtLength(distance), 17)
    } else {
      const u = clamp((time - stamp) / 0.31)
      const side = 0.42 + 0.58 * smooth(u) + 0.35 * Math.sin(Math.PI * u)
      ctx.save()
      ctx.translate(455, 370)
      ctx.scale(side, side)
      ctx.translate(-455, -370)
      ctx.fillStyle = '#c9502b'
      ctx.fill(square)
      ctx.restore()
    }
  }
}

function writeName() {
  const letters = lettering.map((letter) => letter.map(measure))
  const weights = letters.map((parts) => parts.reduce((len, s) => len + s.length, 0))
  const total = weights.reduce((a, b) => a + b)
  return (ctx, time, replay) => {
    ctx.clearRect(0, 0, 656, 104)
    const distance = clamp((time - title) / (end - title)) * total
    ctx.save()
    let start = 0
    for (const [i, parts] of letters.entries()) {
      if (i === 2) ctx.translate(14, 0)
      if (replay && distance < total) {
        ctx.globalAlpha = 1 - 0.73 * smooth((time - title + 0.65) / 0.6)
        ctx.fillStyle = '#162f28'
        for (const part of parts) ctx.fill(part.ink)
        ctx.globalAlpha = 1
      }
      const u = clamp((distance - start) / weights[i])
      let local = (0.44 * smooth(u) + 0.56 * u) * weights[i]
      for (const part of parts) {
        const amount = distance >= total ? 1 : local / part.length
        stroke(ctx, part, amount, 24, '#162f28')
        if (amount > 0 && amount < 1) glow(ctx, part.point(local), 4.6)
        local -= part.length
      }
      start += weights[i]
    }
    ctx.restore()
  }
}

export function createHandwriting(mark, name) {
  let knot
  const words = writeName()
  let emblem, label, last
  function fit(gap, baseline) {
    // The unscaled emblem occupies the middle third of its canvas.
    const units = 1464 / mark.clientWidth
    knot = traceKnot(286 - gap * units, 42 + baseline * units)
    emblem = prepare(mark, 1464, 488, -446, 42)
    label = prepare(name, 656, 104)
    last = -1
  }
  function draw(time, replay) {
    if (time === last || (last >= end && time >= end)) return
    if (last < stamp + 0.31 || time < stamp + 0.31) knot(emblem, time, replay)
    words(label, time, replay)
    last = time
  }
  return { fit, draw }
}
