const { sin, cos, min, max, floor } = Math
export function ease(a, b, t) {
  const v = max(0, min(1, (t - a) / (b - a)))
  return v * v * (3 - 2 * v)
}

// Remove the paper from the colour field. Specks keep the positions and
// colours of the print so they can land precisely on its lines.
export function pigment(pixels, w, h, seed) {
  let state = Math.imul(seed + 1, 2654435761)
  const unit = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const specks = []
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2]
    const alpha = pixels[i + 3] * ease(5, 96, 255 - min(r, g, b))
    pixels[i + 3] = alpha
    if (alpha > 40 && unit() < min(0.044, 560 / (w * h))) {
      specks.push({
        x: (((i / 4) % w) + unit()) / w,
        y: (floor(i / (4 * w)) + unit()) / h,
        color: 'rgb(' + r + ',' + g + ',' + b + ')',
        radius: 0.35 + unit() ** 3 * 0.77,
        wind: unit() - 0.5,
        drift: unit() - 0.5,
        delay: unit() * 0.26,
      })
    }
  }
  return specks
}

// Backtrace the soft colour through a moving eddy. Curled bands narrow as
// the rotation unwinds, leaving a soft, undistorted image beneath the print.
export function flow(source, w, h, seed, t, dest, feather = 0, contour) {
  const air = 1 - ease(0.12, 0.85, t)
  const phase = seed * 2.4
  const cx = 0.5 + air * (0.21 * cos(phase) + 0.45 * (t - 0.45))
  const cy = 0.5 + air * 0.122 * sin(phase + 3 * t)
  const twist = (seed % 2 ? 1 : -1) * air * (2.2 + 0.84 * sin(phase))
  const separation = (w / h) * 0.37 * cos(phase + 0.5)
  const ripple = phase + 5 * t
  const aspect = w / h
  const condense = ease(0.25, 0.68, t)
  let k = 0
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) / h
    const dy = y - cy
    const alt = (dy - 0.12) ** 2
    for (let i = 0; i < w; i++, k += 4) {
      const x = (i + 0.5) / w
      const dx = (x - cx) * aspect
      const angle =
        twist / (1 + 18 * (dx * dx + dy * dy)) - (twist * 0.58) / (1 + 31 * ((dx + separation) ** 2 + alt))
      const c = cos(angle),
        s = sin(angle)
      const u = dx * c - dy * s,
        v = dy * c + dx * s
      const wave = sin(6.5 * u + ripple + sin(v * 9 + phase))
      const fold = v + air * (0.14 * wave + 0.045 * sin(u * 15 + v * 9 + ripple))
      const px = cx + (u + 0.17 * air * sin(9 * fold - phase - 4 * t)) / aspect
      const py = cy + fold
      const a = max(0, min(w - 1, floor(w * px)))
      const b = max(0, min(h - 1, floor(h * py)))
      const idx = 4 * (a + b * w)
      const thread = fold * 49 + 2.4 * sin(6 * u + ripple) + phase
      const strand = 0.5 + 0.5 * cos(thread)
      const plume = 1 / (1 + 17 * fold * fold)
      const smoke = plume * (0.53 + 0.16 * sin(0.46 * thread) + 0.64 * strand ** 4)
      const veil = min(1, 8 * x, 8 * (1 - x), 6 * y, 6 * (1 - y))
      dest[k] = source[idx]
      dest[k + 1] = source[idx + 1]
      dest[k + 2] = source[idx + 2]
      const edge = feather ? ease(0, feather, min(i, w - 1 - i, j, h - 1 - j)) : 1
      const haze = min(255, source[idx + 3] * 1.75) * (1 - air + air * smoke * veil)
      // The fine edge resolves in streaks, each carried by the same
      // eddies as the diffuse pigment. The DOM supplies its final shape.
      const rim = contour ? contour[idx + 3] * condense * (0.16 + strand * 0.55) : 0
      dest[k + 3] = (haze + rim) * edge
    }
  }
}
