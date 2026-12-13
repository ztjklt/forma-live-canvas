// A subject has an object and an alternate viewpoint. Each plate selects its
// camera, silhouette, medium, surrounding setting and lighting independently.
import {
  repeat,
  path,
  line,
  group,
  ground,
  dot,
  ring,
  rect,
  at,
  roll,
  opacity,
  fade,
  pattern,
  mesh,
  cross,
  stars,
  star,
  frond,
  petals,
  stamp,
} from './localPlates.js'

function rider({ a, b, c, d }, close) {
  const wheel = (x, y, r) =>
    at(
      x,
      y,
      r,
      ring(a, 5, 0, 0, 45) +
        ring(d, 1, 0, 0, 41) +
        repeat(10, (i) => roll(i * 18, line(a, 1, 'M-40 0H40'))) +
        dot(a, 0, 0, 5),
    )
  const bike = wheel(-79, 32, 1) + wheel(79, 32, 1) + frame()
  return close ? at(33, -8, 1.24, bike) : bike
  function frame() {
    return (
      line(a, 5, 'M-27-36-36-53M-51-54H-23M49-25 40-50H56Q66-44 58-40') +
      line(b, 8, 'M-79 32-27-36 49-25 1 32-79 32M-27-36 1 32M46-31 79 32') +
      dot(c, 1, 32, 13) +
      ring(a, 3, 1, 32, 13) +
      line(a, 3, 'M1 32 7 46H15M-1 32-8 18H-18') +
      dot(d, -30, -55, 3) +
      line(a, 2, 'M-116-25H-66M-106-12H-78M-84-39H-51')
    )
  }
}
function chip({ a, b, c, d }, alt) {
  if (alt) {
    const links =
      'M-101-32-55-81-8-31 40-80 106-34 74 43 17 81-36 52-101-32M-55-81-36 52-8-31 74 43 40-80 17 81M-101-32-8-31 106-34'
    return (
      line(a, 3, links) +
      line(b, 4, 'M-101-32-36 52-8-31 74 43') +
      [
        [-101, -32],
        [-55, -81],
        [-36, 52],
        [-8, -31],
        [40, -80],
        [17, 81],
        [106, -34],
        [74, 43],
      ]
        .map(
          ([x, y], i) =>
            dot(i % 2 ? a : b, x, y, i === 3 ? 19 : 10) + dot(i % 2 ? b : c, x - 1, y - 2, i === 3 ? 9 : 5),
        )
        .join('')
    )
  }
  const traces = repeat(4, (i) =>
    roll(
      i * 90,
      line(a, 3, 'M-32-44V-64L-47-79M-9-44V-82M10-44V-63M32-44V-71L47-86') +
        dot(b, -47, -79, 5) +
        dot(a, -9, -82, 3) +
        dot(a, 10, -63, 4) +
        ring(a, 2, 47, -86, 5),
    ),
  )
  return (
    traces +
    rect(a, -52, -52, 104, 104) +
    rect(c, -43, -43, 86, 86) +
    rect(b, -33, -33, 66, 66) +
    path(d, 'M3-29Q5-5 26-2Q1 4-2 28Q-6 4-26 0Q-6-2 3-29Z')
  )
}
function summit({ a, b, c, d }, alt) {
  const side = (x, y, z, k) =>
    at(
      x,
      y,
      z,
      path(k, 'M-103 80 0-49 86 80Z') +
        path(d, 'M-39 2 0-49 32-1 8-12-1 7-12-16Z') +
        path(a, 'M0-49 86 80 31 71 12 43 23 42 6 19 11 15Z'),
    )
  const person = (x, y, k) =>
    at(x, y, k, dot(a, 0, -16, 5) + line(a, 4, 'M0-12 0-2-8 13M0-2 9 9M0-10 10-19M0-10-12-5'))
  return (
    opacity(0.7, side(72, 8, 0.78, b)) +
    side(-63, 21, 0.73, b) +
    side(4, 2, 1, c) +
    line(a, 3, 'M4-46V-101') +
    path(b, alt ? 'M3-100C27-105 44-81 63-91L58-68Q26-85 3-77Z' : 'M3-100 53-89 3-76Z') +
    (alt
      ? person(-48, 0, 1.2) + person(-20, -24, 1.06) + line(a, 2, 'M-37-22L-33-28')
      : person(-28, -18, 0.88) + person(-12, -35, 0.96))
  )
}
function spark({ a, b, c, d }, alt) {
  if (alt)
    return (
      roll(
        34,
        rect(b, -19, -71, 38, 119) +
          rect(a, -19, -71, 10, 119) +
          rect(d, 10, -71, 5, 119) +
          rect(a, -19, -91, 38, 19) +
          rect(c, -19, -71, 38, 11) +
          path(d, 'M-19 48H19L0 85Z') +
          path(a, 'M-7 71H7L0 85Z') +
          line(a, 2, 'M-19 48H19L0 85Z'),
      ) +
      star(a, 53, 27, 1.5) +
      star(b, -57, -37, 1.3) +
      line(a, 3, 'M-49 74C-28 76 51 38 62 53S39 82 16 81')
    )
  const bulb = 'M-23 52Q-26 34-42 19C-76-18-49-68 0-68S76-18 42 19Q25 33 23 52Z'
  return (
    repeat(7, (i) => roll(-90 + i * 30, line(a, 4, 'M0-78V-90'), 0, -7)) +
    path(d, bulb) +
    line(a, 4, bulb) +
    line(a, 4, 'M-10 50V0Q-7-23-22-21Q-37-17-17-8H13Q34-8 29-18Q20-30 12-14L11 50') +
    rect(a, -24, 47, 48, 25) +
    line(c, 3, 'M-24 55H23M-24 64H23') +
    path(b, 'M-18 72H18Q0 94-18 72Z')
  )
}
function secure({ a, b, c, d }, alt) {
  const body = 'M0-85Q31-56 79-55C78 18 52 61 0 86Q-75 50-79-55Q-29-56 0-85Z'
  return alt
    ? line(a, 13, 'M-44-12V-39C-44-102 44-102 44-39V-7') +
        rect(b, -64, -12, 128, 92) +
        line(a, 4, 'M-64-12H64V80H-64Z') +
        dot(d, 0, 23, 15) +
        path(d, 'M-4 23 5 23 10 59H-10Z')
    : path(b, body) +
        path(c, 'M0-85V86Q70 48 79-55Q33-55 0-85Z') +
        line(a, 4, body) +
        line(d, 12, 'M-32 0-7 25 40-23')
}
function pages({ a, b, c, d }, alt) {
  if (alt) {
    const book = (x, y, color) =>
      at(
        x,
        y,
        1,
        path(color, 'M-72-21H82V20H-72C-102 20-102-21-72-21Z') +
          path(d, 'M-66-15H80V14H-66C-84 14-84-15-66-15Z') +
          line(a, 1, 'M-63-5H67M-63 4H72'),
      )
    return (
      book(-9, 51, b) +
      book(12, 9, a) +
      roll(9, book(-11, -46, c)) +
      path(b, 'M-41-50-23-47-27-8-37-24-47-11Z')
    )
  }
  const leaf = 'M0-29Q-34-60-100-49L-107 51Q-33 34 0 67Z'
  const half =
    path(d, leaf) + line(a, 3, leaf) + repeat(4, (i) => line(c, 2.5, `M-81 ${i * 14 - 23}q50-4 68 12`))
  return (
    path(b, 'M-110-36-120 66Q-57 51 0 79Q57 51 120 66L110-36Z') +
    half +
    group('scale(-1 1)', half) +
    path(b, 'M-43-26-27-19-29 21-36 9-45 13Z') +
    star(a, 38, -78, 1.7) +
    star(b, -8, -67, 1.1)
  )
}
function wind({ a, b, c, d }, alt) {
  if (alt)
    return (
      path(b, 'M0-1Q-12-77-89-58Q-77 3 0-1Z') +
      path(c, 'M0 19Q14-63 97-42Q76 34 0 19Z') +
      line(a, 4, 'M-63-43Q0-29 0 20V66M0 35Q21-2 73-29') +
      path(a, 'M-96 76Q0 8 96 76Z') +
      dot(d, 21, -64, 15)
    )
  const turbine = (x, y, size) =>
    at(
      x,
      y,
      size,
      path(a, 'M-4 91-1 0H1L5 91Z') +
        repeat(3, (i) =>
          roll(
            120 * i + 15,
            path(b, 'M-4 1Q-11-33 0-68Q6-49 4 1Z') + line(a, 1.6, 'M-4 1Q-11-33 0-68Q6-49 4 1Z'),
          ),
        ) +
        dot(a, 0, 0, 7) +
        dot(d, -1, -1, 3),
    )
  return (
    turbine(86, 18, 0.68) +
    turbine(-89, 9, 0.59) +
    turbine(1, -19, 1.0) +
    path(c, 'M-137 65Q-99 31 0 62T132 63L119 86H-121Z') +
    line(a, 2, 'M-133 69Q-58 47 13 72T129 70')
  )
}
const subjects = {
  ai: chip,
  bike: rider,
  study: pages,
  environment: wind,
  team: summit,
  creativity: spark,
  privacy: secure,
}

export function study(id, family, { page, primary, secondary, surface, ink, extra, accent }) {
  const draw = subjects[id]
  if (family === 'night')
    return (
      ground(page) +
      stars(ink, 19) +
      fade('sky', page, '#204b89') +
      rect('url(#sky)', 0, 87, 500, 214) +
      repeat(4, (i) => opacity(0.16 + i * 0.06, ring(primary, 1.1, 250, 165, 116 + i * 17))) +
      path('#132944', 'M0 174 77 207 162 183 282 248 399 201 448 217 501 182V302H0Z') +
      at(249, 145, 1.02, draw({ a: primary, b: extra, c: surface, d: ink }, true)) +
      star(accent, 122, 105, 1) +
      star(ink, 329, 66, 0.8) +
      star(extra, 411, 188, 1.3)
    )
  if (family === 'cyanotype')
    return (
      ground(page) +
      mesh(primary) +
      pattern('h', primary, 5) +
      line(primary, 1, 'M52 52H448V248H52ZM96 16V284M390 16V284M14 150H486') +
      cross(ink, 52, 52) +
      cross(ink, 448, 52) +
      cross(ink, 52, 248) +
      cross(ink, 448, 248) +
      repeat(24, (i) => line(primary, 1, `M${104 + i * 12} 248v${i % 4 ? 4 : 9}`)) +
      at(245, 154, 0.98, draw({ a: ink, b: primary, c: page, d: secondary }, false)) +
      dot(secondary, 286, 111, 4) +
      line(secondary, 1.5, 'M286 111H350L394 72H425') +
      repeat(4, (i) => line(primary, 1, 'M394 ' + (206 + i * 6) + 'h' + (28 - i * 4)))
    )
  if (family === 'woodcut')
    return (
      ground(page) +
      pattern('h', ink, 4) +
      opacity(0.11, dot(primary, 225, 150, 123)) +
      opacity(0.23, path(extra, 'M0 165 76 105 156 182 264 207 389 168 500 63V316H0Z')) +
      dot(secondary, 353, 88, 35) +
      frond(extra, 59, 273, -34, 0.68) +
      at(234, 155, 1.16, draw({ a: ink, b: primary, c: 'url(#h)', d: surface }, false)) +
      stamp(secondary, page) +
      opacity(0.62, line(primary, 2, 'M123 252H358M171 259H309'))
    )
  if (family === 'screenprint')
    return (
      ground(page) +
      fade('orb', secondary, accent, primary) +
      dot('url(#orb)', 259, 154, 125) +
      pattern('h', page, 5, true) +
      opacity(0.24, dot('url(#h)', 259, 154, 125)) +
      ring(primary, 1.2, 259, 154, 131) +
      repeat(20, (i) => rect(page, 60, 204 + i * 4, 330, i * 0.14 + 1)) +
      at(251, 149, 1, draw({ a: page, b: ink, c: primary, d: page }, false)) +
      star(ink, 100, 158, 1.27) +
      star(secondary, 375, 70, 0.74)
    )
  if (family === 'gouache')
    return (
      ground(page) +
      opacity(0.26, dot(accent, 257, 168, 114)) +
      frond(extra, 361, 296, 13, 1.17) +
      frond(extra, 134, 291, -46, 0.9) +
      at(
        247,
        146,
        1,
        roll(id === 'bike' ? -3 : -9, draw({ a: ink, b: secondary, c: primary, d: surface }, true)),
      ) +
      petals([primary, '#bf9fed'], 376, 211, 0.94) +
      petals([accent, '#ffd9b7'], 143, 230, 0.7) +
      petals([secondary, '#fe88b2'], 104, 194, 0.76) +
      star(primary, 357, 80, 1.1) +
      star(accent, 92, 119, 1.43)
    )
  if (family === 'graphite')
    return (
      ground(page) +
      pattern('h', ink, 5) +
      pattern('m', ink, 4, true) +
      dot(primary, 201, 151, 99) +
      rect('url(#m)', 281, 64, 119, 173) +
      at(253, 147, 1.04, roll(-14, draw({ a: ink, b: 'url(#h)', c: ink, d: surface }, true))) +
      rect(primary, 340, 247, 73, 8) +
      dot(accent, 415, 63, 12) +
      rect(ink, 58, 41, 42, 8)
    )
  return (
    ground(page) +
    dot(accent, 313, 104, 62) +
    path(extra, 'M0 138Q48 86 201 152T500 127V315H0Z') +
    path(primary, 'M0 184Q106 113 255 189Q363 224 500 172V311H0Z') +
    at(249, 133, 1.18, draw({ a: ink, b: secondary, c: extra, d: surface }, false)) +
    star(surface, 135, 185, 0.96) +
    star(ink, 335, 46, 0.87)
  )
}
