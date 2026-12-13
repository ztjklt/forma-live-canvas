// Local illustration plates. Everything is drawn in 500 x 300 world units and
// all path sources are constants. Repeated elements are deterministic on a projector.
export const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
export const path = (fill, d) => `<path fill="${fill}" d="${d}"/>`
export const line = (stroke, w, d) => `<path fill="none" stroke="${stroke}" stroke-width="${w}" d="${d}"/>`
export const dot = (fill, x, y, r) => `<circle fill="${fill}" cx="${x}" cy="${y}" r="${r}"/>`
export const ring = (color, w, x, y, r) =>
  `<circle fill="none" stroke="${color}" stroke-width="${w}" cx="${x}" cy="${y}" r="${r}"/>`
export const rect = (fill, x, y, w, h) =>
  `<rect fill="${fill}" x="${x}" y="${y}" width="${w}" height="${h}"/>`
export const opacity = (a, s) => `<g opacity="${a}">${s}</g>`
export const group = (transform, s) => `<g transform="${transform}">${s}</g>`
export const at = (x, y, scale, s) => group(`translate(${x} ${y}) scale(${scale})`, s)
export const roll = (degrees, s, x = 0, y = 0) => group(`rotate(${degrees} ${x} ${y})`, s)
export const ground = (color) => rect(color, 0, 0, 500, 300)
export const fade = (id, a, b, c) =>
  `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/>${c ? `<stop offset=".62" stop-color="${c}"/>` : ''}<stop offset="1" stop-color="${b}"/></linearGradient>`
export const pattern = (id, fill, size, half = false) =>
  `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">${half ? dot(fill, size / 2, size / 2, size / 4.4) : line(fill, 1, 'M0 ' + size + ' ' + size + ' 0')}</pattern>`
export const star = (c, x, y, s) => at(x, y, s, path(c, 'M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10'))
const gulls = (color, x, y, s) =>
  at(
    x,
    y,
    s,
    path(
      color,
      'M0 0Q11-1 18 5Q27-6 36-6Q25-2 18 10Q10 3 0 0M33 19Q40 17 44 22Q49 14 61 13Q51 16 45 26Q39 20 33 19M51-5Q54-6 60-3Q66-8 73-8Q65-5 61 0Z',
    ),
  )
const ripples = (c, x, y, length, n = 18) =>
  repeat(n, (i) =>
    rect(c, x + ((i * 81) % length) - length / 2, y + ((i * 43) % 68), 3 + ((i * 13) % 32), i % 3 ? 1 : 2),
  )
export const stars = (c, s = 0) =>
  repeat(56, (i) =>
    opacity(
      0.25 + (i % 6) * 0.12,
      dot(c, (i * 151 + s) % 500, (i * i * 97 + i * 17) % 178, i % 4 ? 0.8 : 1.7),
    ),
  )
export const mesh = (color) =>
  opacity(
    0.14,
    repeat(19, (i) => line(color, 0.8, `M0 ${i * 16}H500`)) +
      repeat(32, (i) => line(color, 0.8, `M${i * 16} 0V300`)),
  )
export const cross = (c, x, y) => at(x, y, 1, line(c, 1.2, 'M-6 0H6M0-6V6'))
export const stamp = (c, paper) =>
  rect(c, 431, 53, 17, 26) +
  line(paper, 1.2, 'M434 56V65H444V57H438V61H444M435 70H439V76H434V72M442 69V75H445V69')
const pine = (c, x, y, scale) =>
  at(
    x,
    y,
    scale,
    path(c, 'M-4 1-1-45-12-63 0-52 1-68 4-52 21-70 5-49 3-25 20-40 2-20 5 0Z') +
      repeat(7, (i) =>
        at(
          (i % 2 ? 1 : -1) * (i + 1) * 1.8,
          -65 + i * 6,
          0.5 + i * 0.14,
          path(c, 'M-20 1-11-4-12-6-6-6 0-12 5-8 10-9 13-4 20-1 11-2 5 2 0-2-6 0Z'),
        ),
      ),
  )
const hill = (c, d, opacityValue) => opacity(opacityValue, path(c, d))
export function woodcut({ page, primary, ink, secondary, extra }, s = 0, river = false) {
  const sun = dot(secondary, 328 + s, 84, 38)
  const far =
    'M0 120 46 101 55 108 84 75 90 78 127 34 140 57 152 57 173 83 194 73 209 88 220 89 242 111 285 117 308 103 320 112 370 59 385 65 402 43 422 66 436 62 485 100 500 91V187H0Z'
  const mid =
    'M0 54 23 68 31 62 44 82 61 78 76 93 112 81 127 95 140 92 153 117 158 113 170 121 186 126 214 137 243 139 325 151 360 123 367 129 382 115 416 102 448 67 460 71 474 59 500 43V191H0Z'
  const ledge =
    'M0 179 65 149 79 153 99 147 120 154 132 165 146 164 179 183 191 185 215 195 0 200ZM345 195 370 185 393 170 419 167 433 153 459 146 466 139 500 129V195Z'
  const land =
    'M0 108Q28 119 53 168L85 171 109 193 125 194 173 220 194 223 214 231 0 244ZM500 213 446 225 427 229 391 250 350 264 365 265 250 300H500Z'
  const raft = at(
    273,
    219,
    1,
    path(ink, 'M-37-6Q0 1 39-5L26 0H-24ZM-7-5-5-19H-1L3-6ZM-9-20-3-24 3-20Z') +
      line(ink, 1, 'M-3-14Q20-30 30-2M-1-11 11-15') +
      line(extra, 1.3, 'M-28 3H18M10 6H43M-5 9H14'),
  )
  const reflection = opacity(
    0.33,
    repeat(17, (i) =>
      path(secondary, `M${326 + s + ((i * 3) % 19)} ${188 + i * 4}h${14 - (i % 10)}l-8 1h-21Z`),
    ),
  )
  return (
    ground(page) +
    sun +
    hill(extra, far, 0.26) +
    opacity(0.39, line(page, 4, 'M16 94H124M46 98H257M319 107H468')) +
    hill(primary, mid, 0.32) +
    opacity(0.6, line(page, 2, 'M201 149H393M259 154H448M288 143H456')) +
    path(page, 'M0 152Q298 182 500 135V300H0Z') +
    hill(primary, ledge, 0.69) +
    repeat(26, (i) =>
      pine(primary, 11 + i * 4.3, 170 - 14 * Math.sin(i * 0.113), 0.18 + ((i * 7) % 11) * 0.009),
    ) +
    repeat(22, (i) => pine(primary, 403 + i * 5.5, 180 - i * 1.8, 0.17 + (i % 8) * 0.012)) +
    (river ? reflection + raft : gulls(ink, 198 + s, 134, 0.78)) +
    opacity(0.38, ripples(primary, 245, 193, 427, 23)) +
    opacity(
      0.2,
      repeat(13, (i) => line(primary, 1.3, `M${(i * 21) % 117} ${228 + i * 6}q116 3 201 -1`)),
    ) +
    path(ink, land) +
    opacity(
      0.49,
      repeat(19, (i) =>
        line(
          extra,
          1,
          `M${i * 8} ${180 + i * 3}l${31 + (i % 7) * 4} 13M${326 + i * 13} ${286 - i * 3}l-23 10`,
        ),
      ),
    ) +
    pine(ink, 65, 192, 1.78) +
    pine(ink, 108, 207, 0.95) +
    pine(ink, 445, 243, 1.68) +
    pine(ink, 481, 237, 2.38) +
    pine(ink, 394, 263, 0.94) +
    gulls(ink, 235 + s, 74, 0.59) +
    stamp(secondary, page)
  )
}

function nightRiver({ page, primary, ink, accent, extra }) {
  const skyline = repeat(24, (i) => {
    const x = i * 22 - 6,
      y = 123 + ((i * i * 5) % 49) - (i === 16 ? 39 : 0)
    return (
      rect(i % 3 ? page : '#14345d', x, y, 22, 190 - y) +
      repeat(5, (j) =>
        rect((i + j) % 4 ? '#4483ae' : accent, x + ((i * j * 3) % 13) + 4, y + 6 + ((j * 5) % 23), 2.4, 2),
      )
    )
  })
  const trail = repeat(28, (i) =>
    rect(i % 3 ? extra : accent, 319 - ((i * 53) % 82), 191 + i * 3.2, 11 + ((i * 29) % 47), 1.6),
  )
  return (
    fade('twilight', page, '#c787b7', '#24499c') +
    rect('url(#twilight)', 0, 0, 500, 190) +
    stars(ink) +
    star(ink, 157, 80, 1) +
    star(extra, 315, 62, 0.6) +
    star(ink, 421, 95, 0.8) +
    opacity(0.45, line(extra, 1, 'M378 13 306 54M176 53 148 69')) +
    path('#fff3bc', 'M281 50A39 39 0 1 0 310 101A32 32 0 0 1 281 50Z') +
    hill(
      '#1e4b87',
      'M0 121 43 116 84 131 106 120 131 134 176 127 238 140 285 135 325 110 361 125 424 100 500 141V195H0Z',
      0.75,
    ) +
    skyline +
    fade('water', '#295e99', page) +
    rect('url(#water)', 0, 189, 500, 111) +
    opacity(0.6, trail) +
    opacity(0.55, ripples(primary, 242, 193, 481, 20)) +
    path('#0b1e3e', 'M0 75H40V131H67V46H118V129H137V90H175V151H198V180H0Z') +
    path('#203c79', 'M67 46 86 36V146L67 159ZM137 90 153 80V152L137 150Z') +
    line(primary, 1.5, 'M67 145V46L86 36H100M138 123V89L153 80H163M92 37V16') +
    repeat(
      8,
      (i) =>
        rect(i % 3 ? accent : extra, 92, 55 + i * 11, 18, 1.6) +
        rect(i % 3 ? primary : accent, 157, 99 + i * 6, 12, 1.5),
    ) +
    dot(accent, 92, 16, 2.3) +
    path('#0b203f', 'M0 157Q151 151 204 185Q176 203 0 218ZM500 166Q406 189 373 211Q422 214 500 222Z') +
    line(extra, 2, 'M13 161Q119 149 204 182M500 171Q415 191 373 210') +
    path(page, 'M0 244Q144 214 230 307H0ZM500 223Q371 214 292 307H500Z') +
    path(page, 'M247 225 282 231 319 225 308 237 263 237Z') +
    path('#9fd8ff', 'M283 226 283 170Q256 187 254 221ZM288 183Q303 195 308 221H288Z') +
    line(extra, 1.5, 'M272 241H313M245 246H284M276 251H301') +
    star(accent, 282, 170, 1.2)
  )
}
function sunBridge({ page, ink, primary, secondary, accent }) {
  const steel = 'M-10 60Q35 132 111 125L153 109 189 105 270 120 297 122 366 80 406 104 434 91 510 89V300H-10Z'
  const arch = 'M-30 210V146Q256 66 535 70V210H467Q438 96 296 114Q138 130 126 252H77Q72 182-30 210Z'
  return (
    ground(page) +
    fade('amber', secondary, accent, primary) +
    dot('url(#amber)', 241, 170, 145) +
    pattern('h', accent, 5, true) +
    opacity(0.7, dot('url(#h)', 241, 170, 145)) +
    ring(primary, 1, 241, 170, 157) +
    ring(primary, 0.6, 241, 170, 167) +
    hill(page, steel, 0.21) +
    path(page, arch) +
    line(primary, 2.5, 'M-10 136Q255 61 521 65M136 214Q174 112 299 121Q424 128 460 202') +
    repeat(45, (i) => line(page, 3, `M${i * 12 - 8} ${135 - 3.33 * i + 0.04 * i * i}v-15`)) +
    line(page, 3, 'M-10 120Q255 45 521 49') +
    rect(page, 0, 218, 500, 82) +
    repeat(17, (i) =>
      line(i % 5 ? primary : ink, i % 3 ? 2 : 1, `M${122 + i * 6} ${219 + i * 4}h${249 - i * 12}`),
    ) +
    path(
      page,
      'M253 218H226L223 210 288 213 297 207 304 211 296 218ZM237 211 268 150V210ZM273 170 292 209H273Z',
    ) +
    path(secondary, 'M247 203 265 168 258 203Z') +
    gulls(page, 184, 137, 0.56) +
    gulls(ink, 399, 46, 0.48) +
    path(page, 'M0 223 167 221 42 249 182 260 215 305H0ZM500 205 332 249 369 256 244 308H500Z')
  )
}
function blueprint({ page, ink, primary, secondary, extra }) {
  const station = (x, y, height, size) =>
    at(
      x,
      y,
      size,
      line(ink, 2, 'M-13 12H13L9-45 4-' + height + 'H-4L-9-45ZM-9-45H9M-8-63H8M-14 14H15') +
        line(primary, 1, 'M-4-87V-9M4-87V-9M-13-47H12') +
        rect(primary, -16, 14, 32, 3),
    )
  const cable = (x, y, span) =>
    at(
      x,
      y,
      1,
      repeat(9, (i) =>
        line(
          primary,
          1.2,
          `M0 ${-106 + 7 * i}L${(span * (i - 10)) / 10} 0M0 ${-106 + 7 * i}L${(span * (10 - i)) / 10} 0`,
        ),
      ),
    )
  const dimension = line(
    ink,
    1,
    'M43 218H457M43 212V224M457 212V224M152 207V226M350 207V226M125 63H180M123 186H145M122 60V185M120 69 122 62 124 69M120 177 122 184 124 177',
  )
  const plate = at(
    396,
    70,
    0.77,
    ring(primary, 1.6, 0, 0, 45) +
      ring(primary, 0.8, 0, 0, 40) +
      cross(secondary, 0, 0) +
      line(
        ink,
        1.4,
        'M-55 0H-17M17 0H55M0-55V-13M0 13V55M-24-22H24V19H-24ZM-18-16V14H18V-16ZM-32-14H-12M12-14H32',
      ),
  )
  return (
    ground(page) +
    mesh(primary) +
    pattern('h', primary, 6) +
    opacity(0.48, rect('url(#h)', 36, 189, 90, 16) + rect('url(#h)', 370, 189, 90, 16)) +
    line(primary, 0.8, 'M36 42V258H464V42ZM70 250H103M73 244H121M390 245H433M390 249H421') +
    cross(ink, 36, 42) +
    cross(ink, 464, 42) +
    cross(ink, 464, 258) +
    cross(ink, 36, 258) +
    cable(152, 173, 99) +
    cable(350, 173, 99) +
    station(152, 173, 118, 1) +
    station(350, 173, 118, 1) +
    line(ink, 3, 'M41 173H460M41 178H460') +
    line(secondary, 1.4, 'M48 171H453') +
    repeat(40, (i) => line(ink, 1, `M${47 + i * 10} 173v-4`)) +
    repeat(5, (i) => line(primary, 1, `M${123 + 7 * i} ${191 + i * 3}h${260 - 13 * i}`)) +
    dimension +
    plate +
    line(secondary, 1, 'M259 138V107H302L356 70') +
    repeat(3, (i) => dot(secondary, [152, 350, 259][i], [56, 56, 138][i], 3.2)) +
    dot(extra, 43, 218, 2) +
    dot(extra, 457, 218, 2)
  )
}
export function petals(c, x, y, r, count = 6) {
  return at(
    x,
    y,
    r,
    repeat(count, (i) =>
      roll((360 / count) * i, path(c[i % c.length], 'M0 0C-19-8-25-36 0-42C19-38 23-10 0 0Z')),
    ) +
      dot('#ffe7a9', 0, 0, 11) +
      dot('#f7a45d', 1, 2, 6),
  )
}
export function frond(color, x, y, angle, scale) {
  return at(
    x,
    y,
    scale,
    roll(
      angle,
      line(color, 2.4, 'M0 0Q-17-117 54-159') +
        repeat(5, (i) =>
          at(
            2 - 2 * i + i * i * 2.8,
            -30 - i * 25,
            1 - i * 0.08,
            roll(i * 6, path(color, 'M0 0Q-43-4-42-47Q-9-40 0 0M0-6Q33-10 46-46Q10-45 0-6')),
          ),
        ),
    ),
  )
}
function spring({ page, primary, secondary, accent, extra, ink }) {
  return (
    fade('air', page, '#ffdbac') +
    ground('url(#air)') +
    dot('#ffd673', 222, 80, 43) +
    opacity(
      0.78,
      path(
        '#fffcf0',
        'M275 57Q283 45 301 49C317 14 355 29 360 46Q385 44 395 60ZM44 85Q69 55 97 72Q135 72 151 85Z',
      ),
    ) +
    hill(
      primary,
      'M-10 96C68 13 133 79 186 108C235 143 263 144 313 100C377 20 463 48 511 72V254H-10Z',
      0.52,
    ) +
    hill(extra, 'M-10 149C33 68 151 97 222 134C314 181 398 42 510 106V284H-10Z', 1) +
    path('#bcdbeb', 'M0 127Q150 158 310 138Q457 121 500 155V300H0Z') +
    path(
      primary,
      'M0 154Q184 120 136 164Q124 175 84 174Q-4 175 0 200ZM500 136Q431 111 301 150Q233 160 379 168Q506 181 289 213Q263 222 244 241H500Z',
    ) +
    path(
      '#f5b9cf',
      'M0 161Q145 136 133 164Q26 172 0 208ZM500 148Q416 133 300 152Q456 149 485 175Q500 200 326 237L284 295H500Z',
    ) +
    ripples('#fff8dd', 241, 154, 225, 17) +
    path(ink, 'M164 187Q206 195 251 187Q246 199 224 199H183Z') +
    line(ink, 2, 'M190 186 207 199M189 177V184') +
    dot(secondary, 192, 173, 5) +
    line('#fff8f1', 2, 'M163 201H237M205 205H254') +
    path(ink, 'M0 229Q115 171 240 288Q406 194 500 194V300H0Z') +
    frond(primary, 109, 310, -32, 1.05) +
    frond(extra, 116, 316, 8, 0.7) +
    frond(extra, 400, 309, 11, 1.2) +
    petals([secondary, '#f184aa', '#ffbfd8'], 81, 181, 0.95) +
    petals(['#fcce65', accent], 397, 218, 1.05) +
    petals([page, '#ffdaef'], 130, 234, 0.72) +
    petals(['#ffa6c3', secondary], 444, 264, 0.93) +
    petals(['#ffc571', '#fff1ab'], 198, 267, 0.53) +
    petals([extra, '#9ae6cd'], 320, 258, 0.58) +
    gulls(ink, 249, 64, 0.64)
  )
}
function press({ page, ink, primary, accent }) {
  const spans = 'M-22 62 533 196V220L-20 105Z'
  const city = 'M-10 224V119H38V90H85V136H112V82H144V129H170V155H198V178H231V221Z'
  return (
    ground(page) +
    dot(primary, 288, 135, 108) +
    pattern('m', ink, 4, true) +
    pattern('h', ink, 6) +
    path('url(#m)', city) +
    path(ink, 'M27 70H81V221H27ZM114 59 135 35V223H114ZM161 114H175V220H161Z') +
    path(page, 'M135 35 146 61V221H135Z') +
    repeat(13, (i) => rect(page, 33, 99 + i * 9, 36, 2)) +
    path(ink, spans) +
    line(ink, 4, 'M-4 34 526 190M204 200 238 27H253L293 236M266 229 250 28M404 229 421 121H429L442 229') +
    repeat(17, (i) => line(ink, 1.6, `M${239 + i * 0.85} ${29 + i * 1.6}L${25 + i * 24} ${72 + i * 5.7}`)) +
    line(page, 3, 'M-5 88 520 211') +
    path(ink, 'M-4 230 512 214V228L-5 253ZM-22 263 498 231 309 303H-10Z') +
    path('url(#h)', 'M140 260 518 225V303H431Z') +
    rect(primary, 32, 246, 172, 11) +
    dot(accent, 430, 71, 12) +
    gulls(ink, 347, 59, 0.83)
  )
}
// A different viewpoint on the park. Offset washes stop shy of the pen,
// with a low stone bridge, a rowboat and reeds in the near foreground.
function sketchShore({ page, ink, primary, secondary, extra, accent, surface }) {
  const outline =
    'M25 171Q206 112 476 139L472 185L420 184Q413 145 340 151Q274 152 279 193L206 191Q203 154 161 160Q112 161 109 184L24 181Z'
  const twig = (x, y, angle, z) =>
    at(
      x,
      y,
      z,
      roll(
        angle,
        line(ink, 1.7, 'M0 0Q4-42 14-61M5-19Q7-34 39-48M7-38Q4-57-12-73') +
          path(
            extra,
            'M14-58Q4-73 28-91Q25-61 14-58M12-29Q26-52 47-44Q40-31 12-29M-2-53Q-22-59-18-86Q-8-73-2-53',
          ),
      ),
    )
  const tree = (x, y, z) =>
    at(
      x,
      y,
      z,
      opacity(
        0.58,
        path(
          extra,
          'M-26-28Q-34-50-12-50C-26-83 18-92 16-68Q45-53 26-33Q44-14 20-11Q-1-8-23-15Q-40-24-26-28Z',
        ),
      ) +
        line(
          ink,
          1.75,
          'M-26-31Q-35-51-10-55C-28-78 21-89 16-67Q43-52 26-36M29-30Q37-18 21-12Q-13-7-20-15M0-60 2 4M-19-41 2-24 16-50',
        ),
    )
  const boat = at(
    208,
    225,
    1,
    roll(
      5,
      path(secondary, 'M-51-14Q13-5 62-18L46 0H-33Z') +
        line(ink, 2, 'M-52-16Q13-5 62-18L46 0H-33ZM-44-8 53-11M4-28 43 12M18-15 33-20') +
        line(ink, 3, 'M32 1 43 12'),
    ),
  )
  return (
    ground(page) +
    opacity(0.47, dot(accent, 206, 93, 46)) +
    opacity(
      0.36,
      path(
        primary,
        'M-5 149 90 91 133 120 173 110 208 122 254 99 303 113 354 83 375 95 390 77 500 112V230H0Z',
      ),
    ) +
    line(
      ink,
      1.25,
      'M29 131 89 89 135 120M151 111 175 110 211 126 260 99 304 115 350 83M380 91 392 78 461 99',
    ) +
    opacity(0.38, path(primary, 'M0 179Q310 163 514 171L503 249 368 246 226 261 0 245Z')) +
    tree(37, 162, 1.06) +
    tree(72, 170, 1.24) +
    tree(114, 154, 0.62) +
    tree(406, 148, 0.8) +
    tree(446, 158, 1.35) +
    opacity(0.87, path(surface, outline)) +
    opacity(0.44, path(accent, 'M34 167Q250 111 491 145L434 166Q311 122 249 159L209 177Q157 146 34 180Z')) +
    line(ink, 2.3, outline) +
    line(
      ink,
      1.4,
      'M14 162Q190 103 483 131M28 168Q220 108 471 137M115 190Q110 167 163 164Q194 164 200 193M290 190Q283 158 346 155Q405 152 416 189',
    ) +
    repeat(29, (i) => line(ink, 1.15, `M${31 + i * 15} ${158 - i * 4 + 0.107 * i * i}v10`)) +
    repeat(17, (i) => line(ink, 0.92, `M${210 + i * 3} ${164 - (i % 3)}l9 22`)) +
    opacity(0.53, ripples(primary, 230, 184, 376, 35)) +
    opacity(0.78, ripples(surface, 260, 199, 448, 19)) +
    boat +
    line(ink, 1, 'M172 232H236M160 227H203M219 236H255M269 229H311') +
    twig(101, 305, -46, 1.39) +
    twig(88, 299, 16, 0.89) +
    twig(37, 314, -3, 0.81) +
    twig(415, 310, 36, 1.61) +
    twig(411, 301, -19, 0.89) +
    gulls(ink, 276, 59, 0.91) +
    gulls(secondary, 113, 54, 0.52)
  )
}
function naturalShore({ page, primary, ink, secondary, extra, accent, surface }) {
  return (
    ground(page) +
    dot(accent, 186, 103, 53) +
    opacity(0.72, path(extra, 'M-5 100 64 65 96 91 113 85 230 145 322 77 366 98 443 61 505 106V189H0Z')) +
    path(primary, 'M-5 88Q114 92 212 171Q295 124 364 138Q400 80 500 90V180H0Z') +
    rect(extra, 0, 176, 500, 125) +
    path(
      ink,
      'M0 134Q104 144 151 170Q113 189 199 203Q132 237 0 202ZM500 126Q310 191 369 202Q476 241 321 286L300 304H500Z',
    ) +
    line(secondary, 3, 'M17 147Q74 145 106 96Q219 209 343 107Q393 150 453 150') +
    repeat(13, (i) => {
      const t = i / 12,
        u = 1 - t,
        y = u * u * 96 + 2 * u * t * 209 + t * t * 107
      return rect(secondary, u * u * 106 + 2 * u * t * 219 + t * t * 343, y, 1.8, 164 - y)
    }) +
    rect(ink, 20, 163, 428, 6) +
    line(secondary, 6, 'M106 90V180M343 101V178') +
    path(surface, 'M213 227H290L276 238H231ZM251 153V224H222ZM256 165V224H278Z') +
    ripples(surface, 222, 190, 321) +
    gulls(ink, 248, 56, 0.86)
  )
}

export const landscape = {
  sketch: sketchShore,
  natural: naturalShore,
  night: nightRiver,
  woodcut: (c) => woodcut(c, 0, true),
  cyanotype: blueprint,
  screenprint: sunBridge,
  graphite: press,
  gouache: spring,
}
