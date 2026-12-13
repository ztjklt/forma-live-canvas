// Water occupies the side gutters and only the empty space below the controls.
// Keep the full page width in CSS pixels, and reflect the drawing at the right.
const { PI, sin, cos, min, max, exp } = Math
const unit = (x) => min(1, max(0, x))
const soft = (x) => unit(x) ** 2 * (3 - 2 * unit(x))

export function shoreBounds(width, height, gutter, foot) {
  const room = max(0, foot - 12)
  const span = min(660, width * 0.425, max(gutter * 1.67, width * 0.425 * soft(room / 74)))
  const rise = min(height * 0.66, max(0, gutter - 20) * 0.48 + min(90, room * 0.88))
  // Allow for the outside wing tips and the full extent of the rocking mast.
  // Tall, narrow windows can use the bottom margin instead of the gutter.
  const inGutter = min(soft((gutter - 65) / 205), span / 365)
  const below = min(soft((room - 72) / 100), span / 365, unit((room - rise * 0.81) / 90))
  const details = max(inGutter, below)
  const travel = below > inGutter ? span : min(span, max(0, gutter - 94 * details - 5) / 0.362)
  return { span, rise, details, travel, room }
}

function paint(ctx, path, color) {
  ctx.fillStyle = color
  ctx.fill(new Path2D(path))
}

// A battened sail. The leech flexes with the breeze, the hull rocks about
// the waterline. All measurements here are relative to the mast foot.
function boat(ctx, t, breeze) {
  ctx.save()
  ctx.rotate(0.04 * sin(t * 1.5) - breeze * 0.07)
  const wind = 3 * sin(t * 1.26) + 5 * breeze
  paint(ctx, 'M-1 -72 L1 -72 L0 0 L-2 0Z', '#30483e')
  paint(ctx, `M0 -69 Q-8 ${-72 + wind * 0.45} -18 ${-65 + wind * 0.72} L-8 -66 L0 -65`, '#a84024')
  const sail = ctx.createLinearGradient(0, -62, -4, -12)
  sail.addColorStop(0, '#b84828')
  sail.addColorStop(0.83, '#dc7041')
  sail.addColorStop(1, '#ce5d32')
  paint(ctx, `M-2 -62 Q${-12 - wind} -53 -29 -17 Q-16 -12 -2 -14 Q-6 -38 -2 -62Z`, sail)
  for (let i = 1; i < 6; i++) {
    const u = i / 6,
      y = -62 + 45 * u
    ctx.strokeStyle = '#783d285a'
    ctx.lineWidth = 0.85
    ctx.beginPath()
    ctx.moveTo(-2 - (29 + 0.57 * wind) * u ** 0.78, y)
    ctx.quadraticCurveTo(-10, y + 2 * u, -3, y + 2 * u)
    ctx.stroke()
  }
  paint(ctx, 'M2 -51 Q5 -33 2 -15 L23 -12 Q19 -27 2 -51Z', '#415f52')
  paint(ctx, 'M-40 -8 Q-18 -3 26 -8 L41 -14 L31 -1 Q8 3 -28 0Z', '#193c31')
  paint(ctx, 'M-21 -6 L-17 -11 H-6 L-3 -6Z M5 -7 L8 -13 H17 L23 -6Z', '#28473b')
  paint(ctx, 'M-46 -9 Q-21 -5 30 -9 Q9 -5 -43 -7Z', '#815033')
  ctx.restore()
  // Broken reflection, stretched along the water instead of a mirrored icon.
  for (let i = 0; i < 11; i++) {
    const w = (i < 3 ? 65 - i * 11 : 20 - i) * (0.84 + 0.24 * sin(t * 2 + i * 3.5))
    ctx.fillStyle = i < 3 ? '#183b3260' : '#c5522a5c'
    ctx.fillRect(sin(t * 2.1 + i * 2.4) * 5 - w * 0.5 - (i < 3 ? 0 : 12), 3 + 3 * i, w, 1.3)
  }
}

// Wing tips lag behind the shoulders. Small variations of phase and span
// let the flock bank and glide without moving as one rigid silhouette.
function flock(ctx, t, breeze) {
  const birds = [
    [0, 0, 1],
    [-44, -21, 0.8],
    [48, 14, 0.68],
    [79, -4, 0.51],
    [-79, -14, 0.47],
  ]
  for (const [i, [x, y, s]] of birds.entries()) {
    const beat = 2.8 * t + i * 1.9
    const reach = 0.2 + 0.8 * (0.5 + 0.5 * sin(0.77 * t + i))
    const shoulder = -4 + 5 * sin(beat) * reach
    const tip = -6 + 13 * sin(beat - 0.68) * reach
    ctx.save()
    ctx.translate(x + sin(0.64 * t + i) * 11, y + 5 * sin(t * 1.14 + i) + breeze * (i % 2 ? -12 : 4))
    ctx.scale(s, s)
    ctx.rotate(-0.17 + 0.18 * cos(t * 0.85 + i) + 0.2 * breeze)
    const ink = i < 2 ? '#1e4137' : '#36584c'
    paint(ctx, 'M-7 2 Q-3 -1 3 -1 Q7 -3 8 -1 L11 0 L6 0 Q2 4 -7 2Z', ink)
    paint(
      ctx,
      `M1 2 Q-6 ${shoulder - 5} -18 ${tip} Q-9 ${shoulder - 1} -2 3Z M0 2 Q4 ${shoulder - 7} 18 ${tip - 3} Q8 ${shoulder} 2 3Z`,
      ink,
    )
    ctx.restore()
  }
}

export function createShore(canvas, gutter, foot, ratio) {
  const { clientWidth: width, clientHeight: height } = canvas
  const ctx = canvas.getContext('2d')
  const { span, rise, details, travel, room } = shoreBounds(width, height, gutter, foot)
  canvas.width = Math.ceil(width * ratio)
  canvas.height = Math.ceil(height * ratio)
  if (!ctx || rise < 6 || span < 30) return () => {}
  const steps = Math.ceil(span / 3)
  const amplitude = new Float32Array(steps + 1)
  const ink = ctx.createLinearGradient(0, 0, span, 0)
  ink.addColorStop(0, '#1c4b3e')
  ink.addColorStop(0.5, '#42685cde')
  ink.addColorStop(0.86, '#50716169')
  ink.addColorStop(1, '#50716100')
  const warm = ctx.createLinearGradient(0, 0, span, 0)
  warm.addColorStop(0, '#ad693aab')
  warm.addColorStop(0.43, '#c44b21cc')
  warm.addColorStop(1, '#c9934500')
  // Leave room for labels even in a short window with settings expanded.
  const scaleAt = (x) => min(rise, room + max(0, gutter - 12 - x * span) * 0.72)
  function bank(right, t, touch, pulses) {
    const phase = right ? 2.3 : 0
    const wind = t * 0.8 + phase
    const x0 = (right ? width - touch.x : touch.x) / span
    const hover = touch.strength * soft((1 - x0) * 2) * soft(touch.y / height)
    let push = 0
    for (const p of pulses) {
      const age = t - p.start
      push += p.power * exp(-(((age - 1.18) / 0.42) ** 2))
    }
    push = Math.tanh(push)
    const breeze = min(1, hover + push * 0.68)
    // The near edge of the water and the vessel sample the same wave.
    const surface = (x) =>
      height -
      scaleAt(x) *
        (0.44 -
          0.38 * x +
          0.105 * sin(9 * x - wind + phase) +
          0.041 * cos(16 * x + wind * 0.61) +
          0.12 * hover * exp(-(((x - x0) / 0.18) ** 2)) +
          0.068 * push * cos(14 * x - 4 * wind))
    for (let i = 0; i <= steps; i++) amplitude[i] = surface(i / steps)
    const lines = Math.round(12 + 20 * soft(rise / 130))
    for (let j = 0; j <= lines; j++) {
      const k = j / lines
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) {
        const x = i / steps
        const dy =
          k *
          scaleAt(x) *
          (0.49 + 0.2 * cos(9 * x + wind - k * 3.7) + 0.14 * sin(13 * x - wind * 0.8 + k * 5))
        ctx.lineTo(x * span, amplitude[i] + dy)
      }
      ctx.strokeStyle = ink
      ctx.globalAlpha = 0.35 * (1 - k * 0.68)
      ctx.lineWidth = j === 0 ? 1.16 : 0.74
      ctx.stroke()
    }
    // Long, loose strands crossing the denser wave. The glints lift as
    // the pulse from the knot reaches the outer margins.
    for (let j = 0; j < 13; j++) {
      const k = j / 12
      const wave = (x) =>
        height -
        scaleAt(x) *
          (0.4 +
            0.22 * cos(8 * x + wind * 0.71 + k * 2.3) +
            0.11 * sin(15 * x - wind * 0.4) -
            0.39 * x -
            0.24 * k +
            0.14 * breeze)
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) ctx.lineTo((i * span) / steps, wave(i / steps))
      ctx.globalAlpha = j === 2 ? 0.78 : 0.17
      ctx.strokeStyle = j === 2 ? warm : ink
      ctx.lineWidth = j === 2 ? 1.18 : 0.68
      ctx.stroke()
      const u = (t * 0.07 + phase * 0.3 + j * 0.617) % 1
      const x = u * 0.81
      const y =
        wave(x) -
        sin(PI * u) * (j % 2 ? 0 : 7 + scaleAt(x) * (0.28 + 0.28 * breeze) * (0.5 + 0.5 * cos(5 * j)))
      ctx.globalAlpha = sin(PI * u) * (0.58 + 0.36 * breeze)
      ctx.fillStyle = j % 3 ? '#bc5524' : '#ae803c'
      ctx.beginPath()
      ctx.arc(
        x * span,
        max(height - scaleAt(x), y),
        (j % 4 === 2 ? 2.35 : 1.4) * (0.6 + 0.4 * details),
        0,
        PI * 2,
      )
      ctx.fill()
    }
    if (hover > 0.01 && x0 > 0 && x0 < 1) {
      // Small wakes fade out before the cursor reaches the centre panel.
      const x = x0 * span
      const y = surface(x0)
      for (let n = 0; n < 3; n++) {
        const u = (t * 0.65 + n / 3) % 1
        ctx.globalAlpha = hover * 0.78 * sin(PI * u) * (1 - u)
        ctx.strokeStyle = n === 0 ? '#b8582a' : '#264d43'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.ellipse(x, y + 6 + u * 5, 64 * u, 10 * u, 0, 0, 2 * PI)
        ctx.stroke()
      }
    }
    if (details < 0.3) return
    const x = travel * (0.29 + 0.052 * sin(t * 0.33 + phase) + 0.02 * breeze)
    const y = surface(x / span)
    ctx.save()
    ctx.globalAlpha = soft(details * 2)
    const altitude = min(height - 42, rise * 0.81 + details * (11 + 23 * breeze + 6 * sin(0.9 * t)))
    ctx.translate(x, right ? height - altitude : y)
    ctx.scale(details * 0.84, details * 0.84)
    if (right) flock(ctx, t, breeze)
    else boat(ctx, t, breeze)
    ctx.restore()
  }
  return (t, touch, pulses) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    for (const right of [false, true]) {
      ctx.save()
      if (right) {
        ctx.translate(width, 0)
        ctx.scale(-1, 1)
      }
      bank(right, t, touch, pulses)
      ctx.restore()
    }
  }
}
