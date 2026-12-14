// For directions on a venue map a small, local pictogram carries the
// whole message. For an actual scene keep the illustration candidate.
import { directionFor } from './artDirection.js'
import { symbolFor } from './visuals.js'

const icons = [
  [
    'bus',
    /末班车|公交车?|巴士|接驳车/,
    'M26 67V28Q26 20 34 20H66Q74 20 74 28V67Q74 73 68 73H32Q26 73 26 67ZM26 50H74M26 32H74M34 61H38M62 61H66M34 73V80M66 73V80',
  ],
  ['water', /饮用水|饮水|取水点/, 'M50 15Q26 44 26 57A24 24 0 0 0 74 57Q74 44 50 15ZM38 58Q38 66 47 69'],
  [
    'parking',
    /停车场|停车位|车位/,
    'M22 27Q22 21 28 21H72Q78 21 78 27V73Q78 79 72 79H28Q22 79 22 73ZM42 66V35H53A9 9 0 0 1 53 53H42',
  ],
  [
    'wheelchair',
    /轮椅/,
    'M46 15A6 6 0 1 0 46 27A6 6 0 1 0 46 15ZM46 34V55H65L74 73L82 70M46 42H59M34 45A19 19 0 1 0 60 66',
  ],
  [
    'lamp',
    /照明|路灯/,
    'M50 18V24M24 28L29 33M76 28L71 33M38 60Q24 39 50 32Q76 39 62 60L59 65H41L38 60ZM42 73H58M46 81H54',
  ],
]

export function signFor(text) {
  if (
    !/位于|设在|设置在|安排在|在[^，。]{1,6}(?:口|门|侧|边|旁|站|层)|开放时间|可用|提供|领取|租借|开放$|免费$/u.test(
      text,
    )
  )
    return
  const matches = icons.filter(([, pattern]) => pattern.test(text))
  if (matches.length !== 1) return
  const [symbol, pattern, path] = matches[0]
  return { symbol, caption: text.match(pattern)[0], path }
}

export function signArtwork(sign, label, theme) {
  // Branch headings already use a Lucide SVG for some subjects.
  if (symbolFor(label) === sign.symbol) return null
  const [page, surface, , , primary, ink, , accent] = directionFor(theme).palette
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="-30 0 160 100" stroke-linecap="round" stroke-linejoin="round">
    <rect x="-30" width="160" height="100" fill="${page}"/>
    <circle cx="50" cy="50" r="44" fill="${surface}"/>
    <circle cx="100" cy="23" r="5" fill="${accent}"/>
    <path d="M-5 73H7M-2 80H2M99 59H113M106 52V66" fill="none" stroke="${primary}" stroke-width="2"/>
    <path d="${sign.path}" fill="none" stroke="${ink}" stroke-width="4"/>
  </svg>`
  return 'data:image/svg+xml;base64,' + btoa(svg)
}
