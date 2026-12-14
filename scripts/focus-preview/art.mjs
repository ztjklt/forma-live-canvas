// Vector plates are calculated at build time. Every page keeps its own ink,
// paper, source and type, including when opened directly without a renderer.
import { ribbons, seal } from '../../src/signaturePaths.js'
const ink = '#123e36',
  pine = '#27594a',
  persimmon = '#cf4b24',
  cream = '#faf6e9'
const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const f = (x) => +x.toFixed(2)
export const mark =
  '<svg viewBox="63 62 440 445" fill="currentColor" aria-hidden="true">' +
  ribbons.map(([d]) => '<path d="' + d + '"/>').join('') +
  '<path fill="#dc5931" d="' +
  seal +
  '"/></svg>'
const svg = (width, height, body, cls = '') =>
  '<svg xmlns="http://www.w3.org/2000/svg" class="' +
  cls +
  '" viewBox="0 0 ' +
  width +
  ' ' +
  height +
  '" aria-hidden="true">' +
  body +
  '</svg>'
function random(seed) {
  let s = seed
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}
const path = (d, color, attrs = '') => '<path fill="' + color + '" d="' + d + '" ' + attrs + '/>'
const line = (d, color, width = 1, opacity = 1) =>
  path(
    d,
    'none',
    'stroke="' +
      color +
      '" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
      width +
      '" opacity="' +
      opacity +
      '"',
  )
const box = (x, y, w, h, r, c, attrs = '') =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  c +
  '" ' +
  attrs +
  '/>'
const circle = (x, y, r, c) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"/>'
const group = (spec, k) => '<g transform="' + spec + '">' + k + '</g>'
function sun(x, y, r, rand) {
  return (
    circle(x, y, r, '#de572a') +
    many(Math.ceil(r * 1.25), () => {
      const a = rand() * 6.283,
        d = rand() * 0.975 * r
      return (
        '<circle cx="' +
        f(x + d * Math.cos(a)) +
        '" cy="' +
        f(y + d * Math.sin(a)) +
        '" r="' +
        f(rand() * 1.6 + 0.13) +
        '" fill="#fff1b0" opacity=".21"/>'
      )
    })
  )
}
function birds(x, y, scale, color = ink) {
  return group(
    'translate(' + x + ' ' + y + ') scale(' + scale + ')',
    [
      [0, 0, 0.86, -15],
      [54, -27, 0.56, 11],
      [83, 20, 1.07, 8],
      [129, -5, 0.45, -7],
      [-38, 31, 0.43, 8],
    ]
      .map(([x, y, k, a]) =>
        group(
          'translate(' + x + ' ' + y + ') scale(' + k + ') rotate(' + a + ')',
          path('M-24 -9 Q-5 -8 0 1 Q6 -6 20 -5 Q5 -3 0 7 Q-9 -4 -24 -9Z', color),
        ),
      )
      .join(''),
  )
}
function boat(x, y, k) {
  const hull =
    path('M-46 -7 Q-13 0 56 -8 L39 1 L-31 3Z', ink) +
    line('M4 -96V-2', ink, 1.8) +
    path('M0 -88 Q-17 -39 -41 -14 L0 -9Z', persimmon) +
    path('M8 -71 L37 -14 L8 -10Z', cream) +
    line('M7 -76L39 -13L8 -10', '#9c5b31', 1.1) +
    path('M4 -96 l-22 4 22 3Z', ink)
  const wake = many(9, (i) =>
    line(
      'M' +
        f(4 - Math.cos(i * 4) * 8 - 47 / (1 + i * 0.28)) +
        ' ' +
        (7 + i * 4.5) +
        ' l' +
        f((63 - 3 * i) * (1 + Math.cos(i * 2) * 0.4)) +
        ' 0',
      i % 3 ? '#c36438' : ink,
      1.6,
      0.45,
    ),
  )
  return group('translate(' + x + ' ' + y + ') scale(' + k + ')', hull + wake)
}
// A panoramic valley. The irregular shore is continuous across the whole
// scene, so the two subjects can meet without either becoming a parent.
export function valley(
  w,
  h,
  seed,
  {
    sx = 0.52,
    sy = 0.28,
    sr = 0.092,
    horizon = 0.65,
    boatX = 0.53,
    boatY = 0.82,
    boatScale = 1,
    birdX = 0.28,
    birdY = 0.23,
    birdScale = 1,
    sky = true,
    trees = true,
    mountains = 1,
  } = {},
) {
  const rand = random(seed)
  const band = (width) => Math.min(w * width, h)
  let out = (sky ? box(0, 0, w, h, 0, '#f6edd9') : '') + sun(w * sx, h * sy, band(sr), rand)
  const y0 = h * horizon
  const gaussian = (x, k) => Math.exp(-x * x * k)
  function coast(layer, t) {
    const p = layer * 0.91 + seed
    const hump =
      gaussian(t - 0.12 - 0.055 * Math.sin(layer * 1.3), 68) * (0.25 + 0.12 * Math.cos(3 * p)) +
      gaussian(t - 0.83 - 0.06 * Math.cos(layer), 65) * (0.23 + 0.11 * Math.sin(3 * p))
    const noise =
      0.025 * Math.sin(t * 47 + p) +
      0.017 * Math.sin(t * 104 + p * 2) +
      0.008 * Math.cos(t * 238 + p * 3) +
      0.006 * Math.sin(t * 770 + p * 4)
    const strength = 0.06 + 0.36 * Math.pow(Math.abs(t - 0.49) * 2, 1.86) + hump + noise
    return y0 + h * mountains * (0.057 * layer - 0.138 - strength * (1 - layer * 0.084))
  }
  // Horizon, letterpress ridges and paper cut promontories.
  for (let l = 0; l < 4; l++) {
    const tint = ['#dedec4', '#bdd0ba', '#83aca0', '#538475'][l]
    const d = many(
      351,
      (i) => (i ? ' L' : 'M') + f((i / 350) * w) + ' ' + f(coast(l, i / 350) + (rand() - 0.5) * 1.9),
    )
    out += path(d + ' V' + (y0 + 1) + 'H0Z', tint)
    for (let n = 1; n <= 5; n++)
      out += line(
        many(105, (i) => (i ? ' L' : 'M') + f((i / 104) * w) + ' ' + f(coast(l, i / 104) + n * 3)),
        cream,
        0.9,
        0.17,
      )
  }
  out += box(0, y0, w, h - y0, 0, '#c9dbcc')
  out += path('M0 ' + y0 + 'H' + w + 'V' + h + 'H0Z', cream, 'opacity=".4"')
  for (let j = 0; j < 230; j++) {
    const x = rand() * w,
      dy = rand(),
      len = (rand() * 0.15 + 0.004) * (dy + 0.4) * w
    out += line(
      'M' + f(x) + ' ' + f(y0 + dy * (h - y0)) + 'h' + f(Math.min(w - x, len)),
      j % 3 ? cream : '#3a7569',
      f(0.4 + dy * 1.6),
      f(0.12 + rand() * 0.39),
    )
  }
  for (let n = 0; n < 44; n++) {
    const u = n / 44,
      v = w * (0.01 + 0.13 * u)
    out += line(
      'M' +
        f(w * sx - v / 2 + v * 0.35 * (rand() - 0.5)) +
        ' ' +
        f(y0 + (h - y0) * u) +
        ' h' +
        f(v * (0.3 + rand() * 0.8)),
      n % 5 ? '#fff8d7' : '#df874f',
      f(rand() * 3 + 0.8),
      0.72,
    )
  }
  function shore(x, base, length, rise, right, c, forest) {
    rise *= Math.min(1, 0.45 + mountains * 0.72)
    const top = (t) =>
      -(
        Math.pow(1 - t, 1.08) *
        rise *
        (0.9 + 0.14 * Math.sin(t * 8 + seed) + 0.073 * Math.sin(t * 31) + 0.034 * Math.cos(t * 72))
      )
    let d = path(
      many(130, (i) => (i ? ' L' : 'M') + f((i / 129) * length) + ' ' + f(top(i / 129) - rand() * 1.8)) +
        ' H0Z',
      c,
    )
    if (forest && trees)
      for (let j = 0; j < 65; j++) {
        const t = rand() * 0.994,
          ht = rise * (0.08 + rand() * 0.52) * Math.pow(1 - t, 0.6)
        d += group(
          'translate(' + f(length * t) + ' ' + f(top(t) + 2) + ') scale(' + f(ht / 90) + ')',
          path(
            'M0 -96 L-9 -66 -4 -68 -15 -43 -8 -47 -19 -22 -12 -24 -22 1 21 0 13 -21 18 -18 9 -47 14 -44 5 -70 10 -67Z',
            c,
          ),
        )
      }
    for (let j = 0; j < 12; j++)
      d += line(
        'M0 ' + f(3 + j * 2) + ' H' + f(length * (rand() * 0.49 + 0.58) * (1 - j * 0.058)),
        c,
        1.3,
        0.28,
      )
    return group('translate(' + x + ' ' + base + ') scale(' + (right ? -1 : 1) + ' 1)', d)
  }
  out += shore(0, y0 + 3, w * 0.44, h * 0.19, false, '#47786c', true)
  out += shore(w, y0 + 7, w * 0.388, h * 0.26, true, '#35665c', true)
  out += shore(0, y0 + 0.154 * h, w * 0.269, h * 0.253, false, '#194c41', true)
  out += shore(w, y0 + 0.232 * h, w * 0.22, h * 0.273, true, ink, true)
  if (boatScale) out += boat(w * boatX, h * boatY, boatScale)
  if (birdScale) out += birds(w * birdX, h * birdY, birdScale)
  return out
}
export function scene(width, height, theme, settings = {}) {
  return svg(width, height, valley(width, height, theme, settings), 'vista')
}
export function clock(before, after) {
  const diff = before - after
  const marks = many(before, (i) => {
    const hot = i < diff,
      big = i % 10 === 0
    return group(
      'rotate(' + f((360 * (i + 0.5)) / before) + ' 370 370)',
      line(
        'M370 ' + (hot ? 8 : big ? 12 : 21) + 'V' + (hot ? 60 : 48),
        hot ? persimmon : ink,
        hot ? 7 : big ? 5 : 2.2,
        hot ? 1 : big ? 1 : 0.62,
      ),
    )
  })
  const view = valley(600, 600, 15, {
    sy: 0.327,
    sx: 0.53,
    sr: 0.112,
    boatScale: 0.97,
    boatY: 0.84,
    birdScale: 0.58,
    birdX: 0.25,
    birdY: 0.25,
  })
  return svg(
    740,
    740,
    '<defs><clipPath id="watch"><circle cx="370" cy="370" r="299"/></clipPath></defs>' +
      circle(370, 370, 315, 'none').replace('/>', ' stroke="#204e3c" stroke-opacity=".35" />') +
      '<g clip-path="url(#watch)">' +
      group('translate(70 70)', view) +
      '</g>' +
      marks,
  )
}
export function phone() {
  const inner = valley(365, 679, 9, {
    sx: 0.5,
    sy: 0.38,
    sr: 0.16,
    horizon: 0.7,
    boatY: 0.85,
    boatScale: 0.65,
    birdScale: 0.5,
    birdY: 0.23,
  })
  const plate =
    '<defs><clipPath id="screen"><rect width="365" height="679" x="24" y="25" rx="44"/></clipPath></defs>' +
    box(-4, 0, 416, 733, 61, '#779380') +
    box(1, -2, 411, 732, 61, ink) +
    box(10, 7, 393, 712, 56, '#092e2b') +
    '<g clip-path="url(#screen)">' +
    group('translate(24 25)', inner) +
    '</g>' +
    box(147, 40, 115, 27, 19, ink) +
    box(135, 685, 143, 6, 3, cream)
  const ripples = many(
    11,
    (i) =>
      '<ellipse cx="390" cy="735" rx="' +
      (208 + 16 * i) +
      '" ry="' +
      (20 + i * 5) +
      '" fill="none" stroke="' +
      pine +
      '" opacity="' +
      (0.57 - 0.037 * i) +
      '" stroke-width="1.5"/>',
  )
  return svg(806, 850, ripples + group('translate(253 5) rotate(10 0 0)', plate) + birds(139, 247, 0.78))
}
export function challenge(kind) {
  const pocket = kind === 'pocket'
  const phone =
    box(113, 29, 149, 274, 20, ink) +
    box(120, 37, 135, 258, 15, '#ebdfc2') +
    box(165, 43, 43, 8, 6, ink) +
    circle(190, 102, 29, persimmon) +
    path('M120 163L164 112 207 167 232 133 255 160V230H120Z', '#99b6a1')
  const front =
    path('M58 127H314L300 283L186 332L70 283Z', pine) +
    line('M70 156H302L290 275L186 319L82 275Z', cream, 2, 0.9).replace(
      'opacity=',
      'stroke-dasharray="5 6" opacity=',
    ) +
    box(58, 126, 256, 19, 4, ink) +
    box(250, 145, 18, 35, 2, persimmon)
  const apps =
    box(87, 38, 185, 292, 27, ink) +
    box(97, 48, 165, 272, 19, '#ebdfc2') +
    box(154, 56, 50, 9, 7, ink) +
    many(9, (i) =>
      i === 2
        ? ''
        : box(
            112 + (i % 3) * 48,
            101 + 55 * Math.floor(i / 3),
            39,
            39,
            10,
            [pine, '#be9469', '#92ad95'][i % 3],
          ),
    ) +
    box(147, 300, 62, 6, 3, ink) +
    line('M222 118Q252 104 263 70', persimmon, 2).replace('opacity=', 'stroke-dasharray="6 7" opacity=') +
    group('translate(240 3) rotate(9 35 35)', box(0, 0, 73, 73, 17, persimmon) + line('M20 36H53', cream, 7))
  return svg(
    370,
    350,
    circle(182, 184, 154, '#e6e5d1') + (pocket ? group('rotate(-13 190 190)', phone) + front : apps),
  )
}
export function shares(percent) {
  const rand = random(74)
  const flock = many(100, (i) => {
    const x = 38 + (i % 10) * 60,
      y = 32 + Math.floor(i / 10) * 54
    const live = i < percent
    return group(
      'translate(' + x + ' ' + y + ') rotate(' + f(rand() * 12 - 6) + ')',
      path('M-21 -8 C-10 -8 -3 -5 0 0 Q8 -9 22 -6 Q7 -3 0 9 Q-8 -4 -21 -8Z', live ? '#f4d699' : '#4d7269'),
    )
  })
  return svg(620, 556, flock)
}
// A second visual grammar for the thought experiment. Paper cutout, negative
// space and a flock leaving the portrait replace the map entirely.
export function thoughts() {
  const rand = random(126)
  const profile =
    'M93 681 Q137 628 142 524 Q139 491 104 490 Q54 491 61 444 L66 417 Q66 411 53 403 Q44 394 59 381 Q42 370 51 355 L58 340 Q49 336 29 332 Q6 325 19 303 Q73 234 72 214 C58 143 122 56 206 36 C357 -1 501 87 503 247 Q498 326 446 393 Q389 461 407 540 Q422 617 493 681Z'
  const cut = '<defs><clipPath id="thought-mask">' + path(profile, ink) + '</clipPath></defs>'
  const sky = sun(519, 179, 113, rand)
  const layers =
    path(profile, ink) +
    '<g clip-path="url(#thought-mask)">' +
    group(
      'translate(-150 86) rotate(-12 320 195)',
      many(6, (i) =>
        path(
          'M-90 ' +
            (110 + 42 * i) +
            ' Q105 ' +
            (300 + 55 * i) +
            ' 272 ' +
            (168 + 57 * i) +
            ' T700 ' +
            (101 + 36 * i) +
            ' V760H-90Z',
          ['#adc0a5', '#83aa98', '#538877', '#306959', '#194d42', ink][i],
        ),
      ),
    ) +
    many(23, (i) =>
      line(
        'M0 ' +
          (395 + i * 8) +
          ' Q142 ' +
          (239 + i * 13) +
          ' 277 ' +
          (338 + i * 9) +
          ' T670 ' +
          (260 + i * 7),
        '#e9d9a1',
        1.05,
        0.48,
      ),
    ) +
    '</g>'
  const escape = group(
    'translate(189 162)',
    many(29, (i) => {
      const t = i / 29,
        x = t * 447 + rand() * 14,
        y = -99 * Math.sin(Math.PI * t * 0.78) + 111 * (rand() - 0.48) + Math.cos(t * 18) * 12
      return group(
        'translate(' +
          f(x) +
          ' ' +
          f(y) +
          ') rotate(' +
          f(rand() * 52 - 26) +
          ') scale(' +
          f(0.34 + rand() * 0.58) +
          ')',
        path('M-20 -9 Q-7 -9 0 0 Q7 -8 21 -7 Q6 -2 0 8 Q-8 -5 -20 -9Z', x < 212 ? cream : ink),
      )
    }),
  )
  const hair = group(
    'translate(105 62) rotate(-10)',
    many(25, (i) => line('M' + (95 + i * 5) + ' 20 q-160 25 -143 176', cream, 0.92, 0.45)),
  )
  return svg(
    684,
    700,
    cut +
      sky +
      layers +
      '<g clip-path="url(#thought-mask)">' +
      hair +
      '</g>' +
      escape +
      birds(566, 335, 0.71),
  )
}
