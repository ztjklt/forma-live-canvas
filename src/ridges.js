// A vertical slice through the landscape. x runs from the knot out to the
// edge on each side. The three ridges have independent profiles and speeds.
const { sin, cos, exp, PI } = Math
export const ridgeMargin = (width) => Math.min(84, Math.max(48, width * 0.053))
const bell = (x) => exp(-x * x)
const peak = (x, center, width) => {
  const r = (x - center) / width
  return 1 / (1 + r * r)
}
const clamp = (v) => Math.min(1, Math.max(0, v))
const smooth = (v) => clamp(v) ** 2 * (3 - 2 * clamp(v))

function mountain(x, right) {
  return right
    ? 0.77 * peak(x, 0.71, 0.088) +
        0.45 * peak(x, 0.617, 0.075) +
        0.29 * peak(x, 0.817, 0.055) +
        0.36 * peak(x, 0.37, 0.082) +
        0.12 * peak(x, 0.298, 0.039) +
        0.25 * peak(x, 1.07, 0.084)
    : 0.78 * peak(x, 0.545, 0.083) +
        0.34 * peak(x, 0.473, 0.051) +
        0.24 * peak(x, 0.65, 0.074) +
        0.42 * peak(x, 0.839, 0.062) +
        0.21 * peak(x, 0.912, 0.065) +
        0.22 * peak(x, 0.3, 0.062)
}
function texture(x, t) {
  return (
    sin(41 * x + t) * 0.043 + sin(76 * x - t) * 0.034 + sin(144 * x + t) * 0.014 + cos(277 * x + t) * 0.006
  )
}

// A short wave packet. The decay is based on elapsed time, so a slow
// display and a ProMotion display see the same travel distance.
export function echo(x, age) {
  const d = (Math.abs(x) - age * 0.82) / 0.16
  return age < 0 || age > 2
    ? 0
    : sin((PI * clamp(age * 4)) / 2) * bell(d) * cos(d * 3.3) * (1 - smooth((age - 0.8) / 1.2))
}

// Gently compress peaks near the limits, including during rapid clicks.
export function insideFrame(y) {
  if (y < 0.21) return 0.21 - 0.17 * Math.tanh((0.21 - y) / 0.17)
  if (y > 0.79) return 0.79 + 0.17 * Math.tanh((y - 0.79) / 0.17)
  return y
}
function sample(x, side, time, touch, pulses, out, i) {
  const right = side > 0
  const t = time * 0.58,
    phase = right ? 2.05 : 0
  const wind = t + phase
  const envelope = smooth(x * 4.3)
  const terrain = smooth((x - 0.1) * 3.3)
  const distance = side * x - touch.x
  const lift = touch.strength * bell(distance / 0.14)
  let wave = 0
  for (const pulse of pulses) wave += pulse.power * echo(x * side - pulse.x, time - pulse.start)
  const push = lift * (0.124 - touch.y * 0.38) + 0.19 * Math.tanh(wave * 0.62)
  const drift = x + 0.026 * sin(wind + 4 * x) + 0.019 * sin(9 * x - wind * 0.72) + 0.013 * lift
  const ridge = mountain(drift, right)
  const distant = mountain(x + 0.1 * sin(phase + 1.5) + 0.015 * sin(t * 0.53 + 6 * x), !right)
  const crest = ridge * (0.85 + 0.09 * sin(9 * x - wind) + texture(drift, wind * 0.48))
  const base = 0.49 + 0.039 * sin(13 * x - wind * 1.25) + 0.022 * cos(22 * x - wind * 0.81 + phase)
  const tail = (0.094 + 0.035 * cos(wind)) * sin(18 * x - wind * 0.9 + phase)
  const ribbon = (0.115 + 0.02 * sin(t)) * sin(14 * x - wind * 0.9 + phase)
  const low = 0.69 + 0.076 * sin(8 * x - wind + phase) + 0.043 * sin(15 * x + wind * 0.6)
  // Each pair of heights bounds a sheet of sound. Near the mark the
  // edges cross; out towards the margin they resolve into contours.
  out[i] =
    0.49 +
    envelope *
      ((base - 0.49 + ribbon) * (1 - terrain) +
        (0.08 - 0.4 * (distant + texture(x, wind))) * terrain -
        push * 0.43)
  out[i + 1] =
    0.49 +
    envelope *
      ((base - 0.49 - ribbon) * (1 - terrain) + (0.155 + 0.037 * sin(10 * x - wind)) * terrain - push * 0.32)
  out[i + 2] =
    0.49 + envelope * ((base - 0.49 + tail) * (1 - terrain) + (0.18 - crest * 0.54) * terrain - push)
  out[i + 3] = 0.49 + envelope * ((base - 0.49 - tail) * (1 - terrain) + (low - 0.49) * terrain - push * 0.46)
  out[i + 4] =
    0.49 +
    envelope *
      (0.21 * terrain + 0.08 * sin(12 * x + wind) * terrain + 0.064 * sin(16 * x - wind * 1.55) - push * 0.72)
  out[i + 5] =
    0.49 +
    envelope * (0.275 * terrain + 0.05 * cos(13 * x - wind) - 0.04 * sin(24 * x + wind * 0.6) - push * 0.3)
  out[i + 6] = envelope * (0.027 * sin(19 * x - wind * 1.45) + 0.052 * cos(10 * x + wind * 0.77))
}

function wash(ctx, length, stops, origin = 0) {
  const gradient = ctx.createLinearGradient(origin, 0, origin + length, 0)
  for (const [position, color] of stops) gradient.addColorStop(position, color)
  return gradient
}

export function createLandscape(ctx, width, height, ratio, stage = '') {
  const center = width / 2
  const gap = stage ? 0 : ridgeMargin(width)
  const length = Math.max(1, center - gap)
  const steps = Math.ceil(length / 2.5)
  const dx = length / steps
  const columns = new Float32Array((steps + 1) * 7)
  const line = new Float32Array(steps + 1)
  const scale = Math.min(1, height / 205, length / 420)
  const density = Math.max(0.38, scale) * (stage ? 0.82 : 1)
  const sunSize = Math.max(4.5, (stage ? 15 : 13) * scale)
  const ink = wash(ctx, length, [
    [0, '#304c3f00'],
    [0.16, '#355f52b3'],
    [0.52, '#153d32'],
    [1, '#2a5144cb'],
  ])
  const copper = wash(ctx, length, [
    [0, '#ba512700'],
    [0.19, '#c85a31c2'],
    [0.48, '#a06a4bca'],
    [0.71, '#244a40'],
    [1, '#163e35cc'],
  ])
  const gold = wash(ctx, length, [
    [0, '#b3542000'],
    [0.4, '#bf5224'],
    [0.76, '#b77937'],
    [1, '#b37c3850'],
  ])

  function drawSun(time, touch) {
    const x = length * (stage ? 0.492 : 0.402) + scale * (3 * sin(time * 0.3) - touch.strength * touch.x * 6)
    const y =
      height * (stage ? 1 - 0.714 * stage.rise : 0.248) +
      scale * (3 * cos(time * 0.42) - touch.y * touch.strength * 7)
    ctx.save()
    if (stage) ctx.globalAlpha = stage.sun
    ctx.translate(x, y)
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, sunSize * 3.4)
    glow.addColorStop(0, '#d45b2925')
    glow.addColorStop(1, '#d45b2900')
    ctx.fillStyle = glow
    ctx.fillRect(-4 * sunSize, -4 * sunSize, 8 * sunSize, 8 * sunSize)
    const paint = ctx.createLinearGradient(0, -sunSize, 0, sunSize)
    paint.addColorStop(0, '#ba4024')
    paint.addColorStop(0.65, '#d86134')
    paint.addColorStop(1, '#e7874788')
    ctx.fillStyle = paint
    ctx.beginPath()
    ctx.arc(0, 0, sunSize, 0, PI * 2)
    ctx.fill()
    ctx.clip()
    ctx.fillStyle = '#fff8d657'
    for (let i = 1; i < 135; i++) {
      ctx.fillRect(sunSize * sin(134 * i), sunSize * cos(214 * i), 1.3 * scale, 0.8 * scale)
    }
    ctx.restore()
  }
  // Thin copper glints run just behind a passing impulse, tracing a
  // handful of existing contours. They vanish completely between interactions.
  function glint(side, time, pulse, phase) {
    const age = time - pulse.start - phase * 0.12
    if (age <= 0 || age >= 2) return
    const from = pulse.x * side
    for (const sign of [-1, 1]) {
      const tip = from + sign * age * 0.82
      const end = tip - sign * 0.16
      if (Math.max(tip, end) <= 0 || Math.min(tip, end) >= 1) continue
      const a = Math.round(clamp(tip) * steps),
        b = Math.round(clamp(end) * steps)
      const energy =
        smooth(age / 0.21) *
        (1 - smooth((age - 0.68) / 1.1)) *
        smooth(tip / 0.14) *
        (1 - smooth((tip - 0.9) / 0.22))
      if (!energy || a === b) continue
      ctx.globalAlpha = Math.min(0.92, pulse.power * energy * (1 - 0.52 * phase))
      ctx.strokeStyle = wash(
        ctx,
        (end - tip) * length,
        [
          [0, '#cd4a23'],
          [0.28, '#d88a38cf'],
          [1, '#c9762900'],
        ],
        tip * length,
      )
      ctx.lineWidth = 1.45 * density
      ctx.beginPath()
      for (let k = a; sign * (k - b) > 0; k -= sign) ctx.lineTo(k * dx, line[k])
      ctx.stroke()
      if (phase === 0 || phase > 0.6) {
        ctx.beginPath()
        ctx.fillStyle = '#d96229'
        ctx.arc(a * dx, line[a], 2.3 * density, 0, PI * 2)
        ctx.fill()
      }
    }
  }
  function sheet(layer, count, time, color, side, opacity, pulses = []) {
    const offset = layer * 2
    for (let j = 0; j <= count; j++) {
      const v = j / count
      const fold = 4 * v * (1 - v)
      const bend = fold * (layer === 1 ? 0.96 : 0.4)
      const weight = smooth(v)
      const depth = 0.75 * v + 0.25 * weight
      ctx.beginPath()
      for (let k = 0; k <= steps; k++) {
        const i = k * 7
        const vHeight = insideFrame(
          columns[i + offset] * (1 - depth) + columns[i + offset + 1] * depth + columns[i + 6] * bend,
        )
        // The home waves meet at the knot. On stage, lower the centre
        // into a valley and leave the upper field clear for the speaker.
        const y =
          height *
          (stage ? 1 - stage.rise * (0.21 - (vHeight - 0.49) * (0.54 + (0.82 * k) / steps)) : vHeight)
        line[k] = y
        ctx.lineTo(dx * k, y)
      }
      const accent = layer === 2 && j === 2
      ctx.strokeStyle = accent ? gold : color
      ctx.lineWidth = (accent ? 1.15 : j === 0 ? 1.04 : 0.76) * (0.73 + 0.27 * scale)
      ctx.globalAlpha = accent ? 0.73 : opacity * (0.96 - 0.78 * v) * (j === 0 ? 1.24 : 1)
      ctx.stroke()
      if (layer === 1 && j % 8 === 0) for (const pulse of pulses) glint(side, time, pulse, v)
      if (accent || (layer === 1 && j === Math.floor(count * 0.36))) {
        const progress =
          (time * (accent ? 0.103 : 0.082) + (side === 1 ? 0.32 : 0.04) + (accent ? 0 : 0.49)) % 1
        const k = progress * steps,
          idx = Math.floor(k)
        const y = line[idx] + (k - idx) * (line[idx + 1] - line[idx])
        const x = progress * length
        ctx.fillStyle = accent ? '#bf4721' : '#305448'
        ctx.globalAlpha = 0.88 * sin(PI * progress)
        ctx.beginPath()
        ctx.arc(x, y, (accent ? 2.5 : 1.8) * density, 0, PI * 2)
        ctx.fill()
      }
    }
  }
  return (time, touch, pulses = []) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(center + gap * side, 0)
      ctx.scale(side, 1)
      if (side === 1 && (!stage || stage.sun > 0.01)) drawSun(time, touch)
      for (let k = 0; k <= steps; k++) sample(k / steps, side, time, touch, pulses, columns, k * 7)
      const color = side === 1 ? copper : ink
      sheet(0, Math.round(19 * density), time, ink, side, 0.22)
      sheet(1, Math.round(39 * density), time, color, side, 0.58, pulses)
      sheet(2, Math.round(16 * density), time, ink, side, 0.36)
      ctx.restore()
    }
  }
}
export function ridgePosition(x, width) {
  const distance = x - width / 2
  const gap = ridgeMargin(width)
  return Math.sign(distance) * clamp((Math.abs(distance) - gap) / Math.max(1, width / 2 - gap))
}
