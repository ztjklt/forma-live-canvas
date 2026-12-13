// All coordinates are in a 500 × 300 print. The middle 220 units also work as a wide photo crop.
const ink = '#112f51'
const cobalt = '#1355bc'
const scarlet = '#f65432'
const gold = '#ffb831'
const paper = '#fff9e8'
const pine = '#095257'
const jade = '#19907e'

const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const shape = (fill, d) => `<path fill="${fill}" d="${d}"/>`
const line = (stroke, width, d, pigment = false) =>
  `<path ${pigment ? 'class="pigment" ' : ''}stroke="${stroke}" stroke-width="${width}" fill="none" d="${d}"/>`
const circle = (fill, x, y, r) => `<circle fill="${fill}" cx="${x}" cy="${y}" r="${r}"/>`
const group = (transform, body) => `<g transform="${transform}">${body}</g>`
const at = (x, y, scale, body) => group(`translate(${x} ${y}) scale(${scale})`, body)
const fade = (opacity, body) => `<g opacity="${opacity}">${body}</g>`
const gradient = (id, a, b) =>
  `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
const sky = (a, b) => gradient('sky', a, b) + shape('url(#sky)', 'M-5-5H505V210H-5Z')
const sun = (x, y, r) =>
  gradient('sun', '#ffca35', '#ff6233') +
  fade(0.2, circle(paper, x, y, r + 13)) +
  circle('url(#sun)', x, y, r)
const cloud = (x, y, size) =>
  at(x, y, size, shape(paper, 'M0 0Q9-6 25-5C29-16 36-19 45-17C58-46 95-31 99-11Q114-13 118-5L151 0Z'))
const gulls = (x, y, size) =>
  at(
    x,
    y,
    size,
    shape(
      ink,
      'M0 5Q8 1 17 5Q23-1 32 0Q23 2 18 9Q10 5 0 5M22 18Q29 15 35 18Q41 12 48 14Q39 16 36 21ZM51-7Q56-9 61-6Q65-9 72-8Q66-7 61-3Z',
    ),
  )
const glint = (x, y, size, color = paper) =>
  at(x, y, size, shape(color, 'M0-16Q1-1 13 0Q1 1 0 16Q-1 1-13 0Q-1-1 0-16'))
const sail = (x, y, size) =>
  at(
    x,
    y,
    size,
    shape(ink, 'M-16 0H16L10 5H-11Z') +
      line(ink, 1.2, 'M1-35V0') +
      shape('#fffdf3', 'M-1-34Q-14-21-14-3H-1Z') +
      shape(scarlet, 'M3-28L13-3H3Z') +
      line(paper, 1.5, 'M-27 5H17M-9 8H5'),
  )
const tree = (x, y, size, fill = pine, side = jade) =>
  at(
    x,
    y,
    size,
    shape(fill, 'M-1 1L-2-10C-15-10-7-58 0-65C5-59 15-15 2-10L2 1Z') +
      shape(side, 'M0-65Q2-42-4-18C-9-25-5-55 0-65'),
  )
const coast = (color) =>
  shape(
    color,
    'M-2 108L64 123L114 121L138 130L170 128L202 137L230 135L274 148L299 145L321 135L350 138L395 119L409 121L438 110L454 113L484 98L502 97V196H-2Z',
  )
const ripples = (y, color) =>
  at(
    0,
    y,
    1,
    line(
      color,
      1.7,
      'M0 7H46M73 13H156M181 9H216M229 5H258M293 10H353M350 3H367M412 6H463M376 21H408M203 22H261M276 26H287M120 30H170M35 25H91M332 40H387M380 43H399M157 51H238M220 58H267M292 48H327M267 66H330M390 67H462M303 73H338M244 82H300M196 85H218M120 76H194',
    ),
  )

function river() {
  const towers =
    shape(
      '#5b95cc',
      'M0 178V103H36V124H54V86H69V64H77V57H83V64H90V116H96V110H134V135H140V93H157V127H165V109H179V139H192V123H203V143H211V134H221V141H229V157H248V178H0Z',
    ) +
    shape(
      '#2258a1',
      'M0 184V114H27V92H51V133H63V102H74V98H87V139H97V79L108 49L120 72V128H128V114H142V149H150V121H164V172H0Z',
    ) +
    shape(
      '#ffcd84',
      'M48 92H54V136H48ZM108 49L122 72V128H110ZM85 98H91V138H85ZM156 93H160V121H156ZM140 114H144V147H140Z',
    ) +
    line(ink, 1.5, 'M108 51V30M80 59V44M168 109V102') +
    line(
      '#92cfe0',
      2,
      'M34 101V128M42 101V135M70 69V98M75 69V96M102 80V131M131 121V146M145 99V113M151 99V113M171 115V139M176 115V131',
    ) +
    shape(
      '#113b79',
      'M0 181V136H26V128H39V148H62V136H72V126H81V136H93V145H103V124H117V156H132V142H147V160H159V139H171V162H190V152H208V179Z',
    )
  const bridge =
    line('#bb4026', 2, 'M72 168Q154 152 190 114Q308 191 384 81Q427 126 501 144') +
    line(
      '#e8542b',
      1.6,
      'M142 166V146M155 165V140M168 165V133M180 164V124M204 164V123M218 163V130M232 162V136M246 161V141M260 160V145M274 159V146M288 158V146M302 157V144M316 156V139M330 155V133M344 154V124M358 153V112M372 152V97M398 150V95M412 150V105M426 149V114M440 148V121M454 147V127M468 146V134',
    ) +
    shape('#b83327', 'M185 190L188 110H192L195 190ZM377 192L381 75H387L391 192Z') +
    shape('#ff8c43', 'M185 190L188 110H190L189 190ZM377 192L381 75H384L382 192Z') +
    shape(ink, 'M103 168L503 143V150L103 173ZM178 193V186H201V193ZM367 195V187H402V195Z') +
    line(scarlet, 4, 'M105 167L503 142')
  return (
    sky('#80ccf1', '#fff1c4') +
    sun(306, 84, 48) +
    cloud(-55, 57, 1) +
    cloud(349, 64, 0.75) +
    cloud(271, 121, 0.63) +
    fade(0.65, shape(paper, 'M128 86L237 82L213 88ZM372 35L505 26V32ZM236 98L289 95L273 99Z')) +
    gulls(185, 57, 0.9) +
    coast('#8fbbd6') +
    shape(
      '#5894b7',
      'M205 185L280 159L302 160L336 144L365 142L382 137L402 138L460 116L481 119L502 109V184Z',
    ) +
    shape('#1e6481', 'M263 185L316 174L348 169L398 167L432 151L463 143L505 132V189Z') +
    gradient('water', '#57dcdf', '#1259c8') +
    shape('url(#water)', 'M-5 178H505V305H-5Z') +
    fade(
      0.56,
      shape(
        '#fffbc2',
        'M269 178H345L322 182H342L285 187L333 188L299 191L329 193L273 198L317 199L296 201L310 204L278 207H296L281 211L245 213L269 208L258 207L277 203L262 202L293 195L275 193L299 188L284 185L313 183Z',
      ),
    ) +
    fade(0.68, ripples(179, '#bcf6ed')) +
    towers +
    bridge +
    shape(
      '#186678',
      'M0 182L142 175Q253 176 236 184Q229 188 118 193L0 221ZM502 168Q475 158 462 168Q427 164 412 181Q303 197 334 212L444 228H502Z',
    ) +
    shape(
      '#86b94f',
      'M502 175Q311 202 366 210Q478 218 483 247H502ZM0 155Q45 136 83 165Q106 156 142 177L205 183L0 183Z',
    ) +
    shape('#0c4970', 'M0 189Q232 184 200 201Q144 222 77 227Q10 238 87 246L0 276Z') +
    shape('#37a479', 'M0 177Q77 159 132 187Q170 185 200 197Q181 203 108 206L0 226Z') +
    line(paper, 2.7, 'M0 197Q132 175 199 197M502 180Q302 207 361 215Q469 228 415 249L299 305') +
    shape('#58a464', 'M502 217Q473 212 419 217Q500 232 403 256L319 305H502Z') +
    sail(251, 234, 1.28) +
    sail(316, 222, 0.56) +
    shape(
      pine,
      'M0 207Q19 193 46 209Q69 209 97 229Q150 231 172 251Q244 257 275 307H0ZM325 307Q359 266 415 264Q467 231 505 233V305Z',
    ) +
    shape('#f8bc53', 'M-10 200Q71 205 111 239Q137 261 250 300H210Q126 263 99 241Q58 210-10 206Z') +
    tree(56, 226, 1.41, ink) +
    tree(76, 229, 1.05) +
    tree(140, 259, 0.91, ink) +
    tree(466, 272, 1.72, ink) +
    tree(437, 271, 1.24) +
    tree(409, 289, 0.81, ink) +
    shape(
      ink,
      'M-5 237Q21 212 46 253Q70 245 83 272Q138 262 151 305H-5ZM360 305Q378 274 409 283Q435 256 458 271Q471 236 504 255V305Z',
    ) +
    shape(
      '#baca46',
      'M13 305Q23 279 5 257Q31 268 31 299Q39 254 61 254L46 295Q73 272 92 286L52 305ZM446 305Q431 282 421 282Q442 282 454 297Q465 270 488 272Q474 287 476 305Z',
    )
  )
}

function bike() {
  const wheel = (x) =>
    at(
      x,
      188,
      1,
      line(
        '#687e88',
        1.1,
        repeat(10, (i) => {
          const t = (i * Math.PI) / 10
          const a = Math.round(52 * Math.cos(t))
          const b = Math.round(52 * Math.sin(t))
          return `M${a} ${b}L${-a} ${-b}`
        }),
      ) +
        '<circle r="54" stroke="#132e43" stroke-width="9" fill="none"/><circle r="49" stroke="#fff6d8" stroke-width="3" fill="none"/>' +
        circle(ink, 0, 0, 7),
    )
  return (
    sky('#80d0e8', '#fff4ce') +
    sun(108, 88, 36) +
    cloud(32, 106, 0.65) +
    cloud(377, 79, 1) +
    gulls(151, 52, 0.72) +
    coast('#98bace') +
    shape(
      '#498199',
      'M-2 165V119L30 129L61 131L96 148L171 156L241 148L270 152L322 135L390 133L451 104L502 102V176Z',
    ) +
    shape('#fff1c5', 'M387 159V138H407V132H423V143H431V122L439 109L447 122V133H471V127H502V161Z') +
    line(
      '#53578a',
      2.6,
      'M392 144V150M399 144V150M412 138V144M419 138V144M439 126V131M454 139V146M461 139V146M479 133V140M486 133V140',
    ) +
    shape(
      '#de5930',
      'M386 138L392 132H406L408 126H419L425 133H406V139ZM430 122L439 95L448 122ZM445 134L453 126H471L481 119H502V127H471V134Z',
    ) +
    shape('#179ca9', 'M-5 158H505V226H-5Z') +
    fade(0.54, ripples(156, '#c2f4e3')) +
    sail(67, 182, 0.87) +
    sail(448, 173, 0.48) +
    shape('#ffd08c', 'M-5 208H505V305H-5Z') +
    line(paper, 6, 'M-5 209H505') +
    shape('#c48865', 'M109 247L161 243H367L422 251H282L309 259H235L215 249Z') +
    line(ink, 5, 'M0 188H500M26 188V208M473 188V208') +
    wheel(158) +
    wheel(348) +
    line(
      ink,
      4,
      'M98 122L157 188L218 104L204 72M98 122H179L187 131M176 123L157 188M329 132L355 99M303 95Q319 120 325 157Q328 172 348 188',
    ) +
    line(scarlet, 7, 'M158 188L245 196L211 96H308L245 196M158 188L216 106M298 77L325 152Q332 180 348 188') +
    line('#ffaf56', 1.7, 'M211 94H308M165 186L215 108M216 99L245 188M248 189L309 95M306 96L319 131') +
    line(ink, 4, 'M103 158A63 63 0 0 1 215 161M291 162A63 63 0 0 1 395 146') +
    shape(ink, 'M182 73C183 67 194 68 214 72Q239 73 232 80Q225 82 215 81Q182 91 182 73') +
    line(ink, 6, 'M307 96L295 61L271 61L266 53') +
    line('#994224', 9, 'M267 53L271 61H283') +
    line(ink, 2.3, 'M276 62Q310 72 323 94Q329 112 318 128M158 180L245 178M158 196L245 213') +
    circle(ink, 245, 196, 18) +
    circle('#ffc245', 245, 196, 12) +
    line(ink, 5, 'M258 169L245 196L231 223M221 223H241M248 169H268') +
    shape(
      pine,
      'M346 99Q309 88 309 55Q324 60 341 79Q331 49 342 44Q357 55 354 80Q378 52 387 59Q386 82 357 99Z',
    ) +
    circle(scarlet, 333, 69, 12) +
    circle(gold, 360, 58, 10) +
    circle(paper, 353, 79, 12) +
    circle('#ed4030', 373, 73, 10) +
    circle(gold, 352, 78, 4) +
    shape('#d28a3b', 'M317 83H385L378 117H324Z') +
    line(
      '#ffe2a3',
      2.7,
      'M323 91H380M325 100H379M326 109H377M332 84L337 116M345 84L347 116M359 84L357 116M373 84L367 116',
    ) +
    line(ink, 3.5, 'M317 83H385M324 117H378') +
    shape(
      pine,
      'M-5-5H96Q77 28 44 30Q42 56 18 58Q14 82-5 90ZM505-5H411Q413 25 452 31Q454 65 483 59Q482 84 505 86ZM-5 300V226Q24 234 34 269Q63 243 85 270Q94 258 112 279Q146 274 159 305ZM505 305H380Q399 279 425 278Q430 255 461 261Q459 225 505 204Z',
    ) +
    shape(
      '#80b446',
      'M4 301L-2 246Q21 253 24 286Q43 256 57 272Q39 279 36 299ZM468 303Q449 277 436 284Q443 270 469 282Q461 248 494 228Q472 263 487 289L503 274V305Z',
    )
  )
}

const field = (color) => shape(color, 'M-5-5H505V305H-5Z')
const sparks = (color) =>
  glint(91, 96, 1.25, color) +
  glint(385, 129, 0.89, color) +
  glint(411, 64, 0.6, color) +
  glint(134, 199, 0.74, color) +
  glint(368, 229, 1.1, color) +
  shape(
    color,
    'M60 168h4v4h-4zM163 72h5v5h-5zM205 30h3v3h-3zM399 180h3v3h-3zM324 61h4v4h-4zM35 59h3v3h-3zM420 256h5v5h-5zM72 233h5v5h-5zM460 116h5v5h-5z',
  )
function ai() {
  const profile =
    'M159 277Q197 246 196 213C196 190 151 175 151 121C151 19 315 1 331 101L333 121L352 153Q354 159 336 163Q342 173 332 178Q338 184 331 189Q331 215 313 215L281 214Q275 248 321 277Z'
  return (
    field('#dceaff') +
    circle('#96caff', 253, 150, 134) +
    gradient('face', '#2579ed', '#10257d') +
    shape('url(#face)', profile) +
    shape('#0a3288', 'M281 214L217 181Q233 224 295 253Q276 230 281 214Z') +
    shape('#53cddd', 'M308 105L333 121L352 153Q354 159 336 163L315 154L335 150ZM283 113L323 103L323 111Z') +
    shape(paper, 'M314 130L302 124H317V137Z') +
    fade(
      0.54,
      line(
        '#86e0ff',
        1.8,
        repeat(12, (i) => `M109 ${i * 15 + 47}Q154 ${i * 15 + 48} 220 123T305 ${i * 8 + 39}`),
      ),
    ) +
    line(
      '#56c7f5',
      2,
      'M-5 172H128L173 116L216 94L250 133L189 161L173 116H77M216 94L228 51L285 83L250 133L275 176L189 161L154 206H80M189 161L216 94',
    ) +
    circle(paper, 173, 116, 7) +
    circle(scarlet, 128, 172, 9) +
    circle(paper, 250, 133, 6) +
    circle(paper, 285, 83, 5) +
    circle(scarlet, 189, 161, 8) +
    circle('#54ebfa', 275, 176, 6) +
    circle(cobalt, 80, 206, 6) +
    glint(216, 94, 2.1) +
    glint(228, 52, 0.72) +
    line(cobalt, 1.6, 'M155 129C-135 362 482 156 435 59Q415 25 319 65M331 88Q464 63 462 96Q453 148 299 202') +
    circle(scarlet, 410, 139, 11) +
    circle(gold, 97, 197, 7) +
    glint(397, 71, 1.4, cobalt) +
    glint(79, 116, 1.1, cobalt) +
    glint(367, 218, 0.93, scarlet)
  )
}

function team() {
  const ridge =
    shape('#a0c4de', 'M-5 146L47 94L81 128L125 93L185 166L257 148L364 180L421 115L475 157L505 145V305H-5Z') +
    shape(
      paper,
      'M13 130L47 94L68 115L49 107L41 121L41 112ZM88 123L125 93L160 135L128 114L118 128L118 111ZM389 150L421 115L452 141L423 132L414 138L415 128Z',
    ) +
    shape(
      '#4979af',
      'M-5 159L42 132L110 171L146 158L181 178L220 167L348 206L415 174L434 178L505 130V305H-5Z',
    ) +
    shape(
      ink,
      'M-5 237L56 220L98 225L149 203L205 196L225 204L262 147L290 144L345 121L383 133L420 186L485 205L505 215V305H-5Z',
    ) +
    shape(
      '#235991',
      'M-5 237L56 220L98 225L149 203L205 196L225 204L262 147L290 144L345 121L314 155L310 186L276 208L247 263L249 219L175 247L128 305H-5Z',
    ) +
    shape(
      '#faa247',
      'M-5 237L56 220L98 225L149 203L205 196L225 204L262 147L290 144L345 121L285 155L267 157L230 213L194 205L137 214L96 234L64 226Z',
    )
  const hikers =
    line(
      ink,
      8,
      'M322 130L298 110L278 111L272 144M132 208L151 192L158 168L178 175L170 200M196 194L210 178L215 152L235 158L233 184',
    ) +
    line(ink, 5, 'M132 210H141M170 200H180M197 194H205M233 184H240M272 144H278M322 130H330') +
    line(scarlet, 12, 'M299 110L275 88') +
    line(scarlet, 7, 'M276 88L256 114L232 125M278 93L298 89L307 66') +
    line(gold, 12, 'M215 154L211 131') +
    line(gold, 7, 'M212 133L231 125M210 132L181 146') +
    line('#53d5ca', 12, 'M158 168L147 149') +
    line('#53d5ca', 7, 'M147 149L164 149L181 146M148 151L132 171') +
    line(ink, 9, 'M286 81L303 99M198 128L200 148M135 149L142 167') +
    circle(ink, 265, 79, 10) +
    circle(ink, 207, 117, 9) +
    circle(ink, 141, 136, 9)
  return (
    sky('#8ed6f1', '#fbdfb4') +
    sun(235, 106, 66) +
    cloud(10, 80, 0.92) +
    cloud(346, 85, 0.65) +
    gulls(104, 52, 0.93) +
    ridge +
    hikers +
    line(ink, 3.5, 'M348 126V45') +
    shape(scarlet, 'M350 46Q364 40 378 46Q393 52 407 43L396 58L404 67Q395 75 379 69Q365 63 350 69Z') +
    shape('#0c213f', 'M310 305L366 239L392 235L420 186L485 205L505 215V305Z')
  )
}

function creativity() {
  const ribbon =
    'M-35 230C115 169 175 97 132 81C65 55-14 241 141 231C266 223 339 205 323 160C309 125 221 166 225 201C229 247 361 296 535 155'
  return (
    field('#fff0d3') +
    circle('#ffcd4f', 257, 144, 109) +
    line('#1b47b1', 35, ribbon, true) +
    line('#24bbbd', 25, ribbon, true) +
    line('#ffac38', 17, ribbon, true) +
    line(scarlet, 9, ribbon, true) +
    group(
      'translate(193 214) rotate(-41)',
      shape('#162e70', 'M2 1L60-19H247Q261-19 261-5V15Q259 29 244 29H60Z') +
        shape(paper, 'M0 0L60-24L74 0L60 24Z') +
        shape(ink, 'M0 0L24-10Q29 0 24 10Z') +
        shape(scarlet, 'M60-24H210V24H60L68 8L59 0L68-8Z') +
        shape('#fa9e37', 'M60-24H210V-7H68Z') +
        shape('#b31c37', 'M68 8H210V24H60Z') +
        shape('#19397d', 'M209-24H236V24H209Z') +
        line('#baccef', 3, 'M215-23V23M227-23V23') +
        shape('#ff8a81', 'M236-24H251Q263-24 263-12V12Q263 24 251 24H236Z'),
    ) +
    glint(193, 214, 1.18) +
    glint(158, 147, 1.47, ink) +
    glint(228, 65, 1.85, paper) +
    glint(268, 87, 0.85, scarlet) +
    glint(421, 154, 2.17, cobalt) +
    glint(447, 126, 0.82, scarlet) +
    circle(scarlet, 77, 54, 11) +
    circle(ink, 392, 92, 6) +
    circle(ink, 186, 73, 5) +
    circle(gold, 418, 256, 9)
  )
}

function privacy() {
  const trace =
    line(
      '#88bdd4',
      3,
      'M-5 104H66L96 74H178M-5 125H94L119 100H136M-5 189H57L91 223H142L166 247H210M-5 168H49L83 202H101M-5 147H32',
    ) +
    circle(jade, 178, 74, 5) +
    circle(cobalt, 136, 100, 6) +
    circle(jade, 32, 147, 6) +
    circle(cobalt, 101, 202, 5) +
    circle(jade, 210, 247, 6)
  return (
    field('#dff5f1') +
    circle('#aadee3', 250, 148, 127) +
    trace +
    group('rotate(180 250 150)', trace) +
    shape(ink, 'M62 153Q250-52 438 153Q250 338 62 153Z') +
    shape(paper, 'M80 153Q250-17 420 153Q250 305 80 153Z') +
    circle('#2775d8', 250, 149, 78) +
    at(
      250,
      149,
      1,
      repeat(16, (i) => group('rotate(' + i * 22.5 + ')', line('#76dbdd', 4, 'M0 65V72'))),
    ) +
    circle('#102b60', 250, 149, 59) +
    line(paper, 11, 'M224 144V128A26 26 0 0 1 276 128V144', true) +
    shape(gold, 'M210 141Q210 136 215 136H285Q290 136 290 141V190Q290 196 285 196H215Q210 196 210 190Z') +
    shape('#f58c28', 'M210 182Q241 188 290 145V190Q290 196 285 196H215Q210 196 210 190Z') +
    circle(ink, 250, 159, 10) +
    shape(ink, 'M247 160H253L257 181H243Z') +
    glint(309, 99, 1.5) +
    glint(192, 180, 0.64) +
    glint(139, 59, 0.9, scarlet) +
    glint(365, 228, 1.25, jade) +
    line(ink, 3, 'M227 43L222 21M248 41V14M269 43L275 22M231 254L225 274M251 257V283M271 254L276 274')
  )
}

function study() {
  const pages =
    shape('#e44333', 'M250 238Q190 214 79 246L112 179L250 190Z') +
    shape('#faba5b', 'M250 234Q186 206 90 236L121 166L250 172Z') +
    shape('#c8dcea', 'M250 227Q208 196 101 223L127 150L250 164Z') +
    shape(paper, 'M250 221Q204 191 111 210L133 135Q212 124 250 163Z') +
    shape('#fee6ac', 'M250 222Q220 169 169 165Q208 159 250 176Z') +
    line('#a0bbd1', 2, 'M114 214Q185 196 216 207M105 226Q142 216 177 215')
  return (
    gradient('night', '#121e57', '#1464b7') +
    field('url(#night)') +
    circle('#244995', 250, 164, 137) +
    shape('#153373', 'M-10 149L85 204L102 197L170 235L300 220L404 216L505 139V305H-5Z') +
    shape(ink, 'M-5 226L105 246L150 241L227 256L316 243L391 250L505 221V305H-5Z') +
    sparks('#ffdd88') +
    circle('#ffc649', 180, 97, 30) +
    circle('#244995', 193, 86, 27) +
    pages +
    group('translate(500) scale(-1 1)', pages) +
    shape('#f65432', 'M251 205Q256 191 292 179L306 241L297 233L290 243L282 186Z') +
    line(gold, 3, 'M251 223V163Q251 112 292 95') +
    shape('#efa137', 'M223 80L347 48L304 127L281 103L268 118L263 95Z') +
    shape(paper, 'M223 80L347 48L263 95ZM272 96L347 48L304 127Z') +
    shape('#507bc6', 'M263 95L347 48L272 96L268 118Z') +
    glint(296, 143, 0.9) +
    glint(218, 127, 0.7) +
    glint(237, 42, 0.62) +
    glint(399, 192, 0.67, gold) +
    glint(67, 213, 0.58, paper)
  )
}

function environment() {
  const turbine = (x, y, s) =>
    at(
      x,
      y,
      s,
      shape('#d0e1eb', 'M-6 0L-2-98H2L6 0Z') +
        shape(paper, 'M-6 0L-2-98H0V0Z') +
        at(
          0,
          -98,
          1,
          repeat(3, (i) =>
            group(
              'rotate(' + (i * 120 - 18) + ')',
              shape(paper, 'M-2 0Q-10-27 0-75Q4-72 4-19L3 0Z') + shape('#afcfd8', 'M0-75Q6-57 4-18L2 0H0Z'),
            ),
          ),
        ) +
        circle(ink, 0, -98, 7) +
        circle(paper, -1, -99, 4),
    )
  return (
    sky('#279fcb', '#ffe4a1') +
    sun(155, 106, 51) +
    cloud(-18, 77, 0.8) +
    cloud(354, 80, 1.27) +
    gulls(175, 56, 0.59) +
    coast('#77acac') +
    shape('#319990', 'M-5 146Q41 122 123 155Q204 184 286 165L417 128L505 131V243H-5Z') +
    turbine(116, 181, 0.68) +
    turbine(411, 176, 0.68) +
    shape('#76bc65', 'M-5 187Q121 150 221 184T505 148V303H-5Z') +
    tree(345, 189, 0.71) +
    tree(364, 187, 0.51) +
    tree(375, 180, 0.63) +
    turbine(254, 219, 1.08) +
    shape('#c7d948', 'M-5 202Q60 171 197 204Q369 244 505 164V305H-5Z') +
    shape('#4caa55', 'M-5 277Q95 189 203 205Q104 180-5 202Z') +
    shape('#108375', 'M-5 270C130 163 272 262 505 136V305H-5Z') +
    line(
      '#a6cf53',
      4,
      'M10 289C156 188 275 279 505 151M59 301C197 226 355 283 505 179M154 305Q413 273 505 211',
    ) +
    shape(pine, 'M-5 245Q65 222 145 254T336 305H-5ZM309 305Q393 260 505 251V305Z') +
    tree(72, 242, 1.04) +
    tree(52, 244, 0.8, ink) +
    tree(425, 276, 1.19) +
    tree(453, 279, 1.58, ink)
  )
}

const entries = [
  [
    'river',
    river,
    '滨水城市与大桥',
    '滨水 江边 滨江 沿江 江岸 河畔 河岸 河道 江景 城市 天际线 公园 步道 大桥 桥梁 滨河 滨海',
  ],
  ['bike', bike, '河畔骑行', '骑行 单车 自行车 骑车 通勤 绿道 慢行 骑手 骑游 车道 短途'],
  ['ai', ai, '人工智能与思考', '人工智能 大模型 机器学习 深度学习 神经网络 算法 模型 推理 智能体 生成式'],
  ['team', team, '结伴登顶', '协作 共同 团队 合作 共创 伙伴 攀登 登山 目标 配合 携手 协同'],
  ['creativity', creativity, '灵感与创作', '创意 想象 创造力 灵感 创作 构思 绘画 画画 设计 初稿 草图 海报'],
  [
    'privacy',
    privacy,
    '隐私与保护',
    '隐私 数据安全 保密 加密 防护 信息安全 保护 账号 安全 泄露 权限 密码 身份认证',
  ],
  ['study', study, '书页上的远行', '学习 阅读 读书 知识 课堂 教育 课程 学生 教师 学校 校园 教材 书籍'],
  [
    'environment',
    environment,
    '风起青山',
    '环境 环保 可持续 生态 能源 低碳 减排 清洁 风电 风能 碳中和 发电 气候 绿色',
  ],
]

// Keep an opaque page under the ink so exported canvases look the same on dark backgrounds.
function print(draw, sketch = false) {
  const texture = `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="3" stitchTiles="stitch"/></filter>`
  const pen = `<filter id="pen"><feTurbulence type="fractalNoise" baseFrequency=".055" numOctaves="3" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="4" xChannelSelector="R" yChannelSelector="G"/></filter>
    <style>path:not([stroke]),circle:not([stroke]){stroke:#223347;stroke-width:1.2;fill-opacity:.43}path[stroke]:not(.pigment){stroke:#34445c}.pigment{opacity:.78}</style>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300" width="1000" height="600" stroke-linecap="round" stroke-linejoin="round">
    <defs>${texture}${sketch ? pen : ''}</defs>
    <rect width="500" height="300" fill="#fff8e6"/>
    <g${sketch ? ' filter="url(#pen)"' : ''}>${draw()}</g>
    <rect width="500" height="300" opacity="${sketch ? 0.18 : 0.11}" filter="url(#grain)"/>
  </svg>`
  return 'data:image/svg+xml;base64,' + btoa(svg)
}

export const artworks = entries.map(([id, draw, caption, keywords]) => ({
  id,
  src: print(draw),
  caption,
  tags: keywords.split(' '),
  minimum: 2,
}))

// Sketches are only encoded when requested. User photos pass through unchanged.
const sketches = new Map(artworks.map(({ src }, index) => [src, { draw: entries[index][1] }]))
export function sketchSrc(src) {
  const sketch = sketches.get(src)
  if (!sketch) return src
  return (sketch.src ??= print(sketch.draw, true))
}
