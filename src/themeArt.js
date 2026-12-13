import { plates } from './inkArt.js'
import { rootAsset, lakeAsset } from './model.js'
import { nativeTheme } from './visualIdentity.js'
import { artworks, sketchSrc } from './art.js'
import { systemFor } from './visualSystem.js'
import {
  landscape,
  star,
  stars,
  repeat,
  path,
  line,
  ground,
  dot,
  ring,
  rect,
  at,
  opacity,
  fade,
  pattern,
  roll,
  mesh,
  cross,
  petals,
  frond,
  woodcut,
} from './localPlates.js'
import { study } from './localStudies.js'

const bySource = new Map(artworks.map(({ src, id }) => [src, id]))
const paper = {
  studio: {
    page: '#edf4ff',
    surface: '#fff',
    ink: '#132e6a',
    primary: '#2258e2',
    secondary: '#e95336',
    accent: '#86baff',
    extra: '#2da18a',
  },
  sketch: {
    page: '#fff6df',
    surface: '#fffaf2',
    ink: '#2b3b47',
    primary: '#4e7ea0',
    secondary: '#b95d2b',
    accent: '#efc274',
    extra: '#79ab92',
  },
  night: {
    page: '#091834',
    surface: '#183263',
    ink: '#e6f8ff',
    primary: '#8eb9ff',
    secondary: '#9c90ff',
    accent: '#ffd18a',
    extra: '#53efc6',
  },
}
function artSystem(theme) {
  const spec = systemFor(theme)
  if (spec) return [spec.art, spec.colors]
  return Object.hasOwn(paper, theme) ? [theme, paper[theme]] : ['studio', paper.studio]
}

function motif(family, c, s) {
  const { page, primary, secondary, ink, accent, extra, surface } = c
  const tilt = s - 13
  if (family === 'night') {
    const disk = fade('orb', extra, '#132363', '#4064bb') + dot('url(#orb)', 250, 143, 86)
    const rings = repeat(
      4,
      (i) =>
        `<ellipse rx="${152 + i * 11}" ry="${22 + i * 5}" cx="250" cy="143" stroke="${i ? primary : ink}" fill="none" stroke-width="${i ? 1 : 3}"/>`,
    )
    return (
      ground(page) +
      stars(primary, s * 3) +
      star(accent, 130, 70, 1) +
      star(ink, 407, 99, 0.73) +
      roll(tilt / 2 - 16, rings, 250, 143) +
      disk +
      roll(
        tilt / 2 - 16,
        `<g clip-path="url(#bottom)">${rings}</g>` + dot(accent, 399, 158, 7) + dot(extra, 91, 121, 6),
        250,
        143,
      ) +
      star(ink, 326, 97, 0.8) +
      dot(secondary, 110, 241, 15)
    )
  }
  if (family === 'woodcut') return woodcut(c, tilt * 2)
  if (family === 'graphite')
    return (
      ground(page) +
      pattern('h', ink, 6) +
      roll(
        -14,
        at(
          243,
          149,
          1,
          dot(primary, 21, -5, 117) +
            repeat(6, (i) => rect(ink, -149 + i * 39, -76 + i * 28, 39, 199 - i * 28)) +
            path('url(#h)', 'M-168-48 65 123H-169Z') +
            rect(secondary, -159, 135, 316, 7) +
            dot(accent, 147, -104, 18 + s / 3),
        ),
      )
    )
  if (family === 'gouache')
    return (
      ground(page) +
      opacity(0.5, dot('#ffd99f', 250, 154, 118)) +
      frond(extra, 273, 271, 31, 1.28) +
      frond(primary, 200, 260, -65, 0.96) +
      roll(tilt, petals([secondary, primary, '#d596f9', '#ffc1e6'], 217, 124, 2.3, 8), 217, 124) +
      petals([accent, '#ffb985'], 318, 198, 1.32, 5) +
      petals([secondary, '#ffbfd7'], 122, 227, 0.72) +
      star(extra, 351, 63, 1.2) +
      star(primary, 83, 142, 0.78)
    )
  if (family === 'cyanotype') {
    const plate = (x, y, z) =>
      at(
        x,
        y,
        1,
        path(page, 'M-90 0V13L0 58 90 13V0L0-45Z') +
          path('url(#h)', 'M-90 0V13L0 58V45Z') +
          line(ink, 1.8, 'M-90 0 0-45 90 0 0 45ZM-90 0V13L0 58 90 13V0M0 45V58') +
          line(primary, 1.6, 'M-74 0 0-37 74 0 0 37Z') +
          `<ellipse rx="37" ry="18" stroke="${z}" stroke-width="3" fill="none"/>`,
      )
    return (
      ground(page) +
      mesh(primary) +
      pattern('h', primary, 5) +
      line(primary, 1, 'M85 41V258M404 41V258M250 40V264M70 68H428M70 235H428') +
      plate(229, 195, primary) +
      plate(239, 137, primary) +
      plate(249, 79, secondary) +
      line(secondary, 1.6, `M249 79H327L358 ${35 + s}H403`) +
      dot(secondary, 249, 79, 4) +
      cross(ink, 85, 68) +
      cross(ink, 404, 235) +
      ring(secondary, 2, 404, 35 + s, 4)
    )
  }
  if (family === 'screenprint') {
    const glow = fade('light', secondary, accent, primary)
    return (
      ground(page) +
      glow +
      dot('url(#light)', 249, 149, 108) +
      dot(page, 224 - s, 132 - s / 2, 104) +
      ring(primary, 1.2, 249, 149, 117) +
      ring(accent, 0.75, 249, 149, 128) +
      repeat(16, (i) => rect(page, 156 + i, 170 + i * 6, 218, i * 0.24 + 1)) +
      star(ink, 165, 79, 1.43) +
      star(primary, 411, 164, 0.94) +
      star(secondary, 86, 184, 0.8) +
      roll(-26, line(primary, 1, 'M35 149H455') + dot(secondary, 435, 149, 6), 249, 149)
    )
  }
  if (family === 'sketch')
    return (
      ground(page) +
      repeat(14, (i) => opacity(0.28, line(primary, 0.9, 'M22 ' + (20 + i * 20) + 'H480'))) +
      opacity(0.46, dot(accent, 228, 138, 91)) +
      at(
        51,
        19,
        1,
        roll(
          -7,
          path(surface, 'M111 119 324 38 245 197 195 165 174 190 167 143Z') +
            path(extra, 'M167 143 324 38 195 165 174 190Z') +
            line(
              ink,
              3,
              'M111 119 324 38 245 197 195 165 174 190 167 143ZM166 142 322 38 191 155 243 197M192 156 175 188',
            ) +
            line(ink, 2, 'M14 211C6 60 176 199 61 202S45 93 109 119'),
          220,
          100,
        ),
      ) +
      star(secondary, 356, 193, 1) +
      star(ink, 146, 66, 0.92)
    )
  return (
    ground(page) +
    dot(accent, 330 + s, 93, 58) +
    dot(secondary, 174, 68, 16) +
    repeat(38, (i) =>
      line(
        i % 7 ? primary : extra,
        i % 7 ? 2.1 : 4,
        `M-10 ${163 + i * 3}C83 ${267 - i * 4} 127 ${31 + i * 5} 246 ${67 + i * 4}S422 ${280 - i * 3} 512 ${119 - i}`,
      ),
    ) +
    star(ink, 141, 149, 0.91) +
    star(surface, 338 + s, 89, 1.1)
  )
}

// Data URLs are generated only for the active plate. No speaker names, titles,
// prompts, script, user paths or network references are interpolated into the SVG.
const cache = new Map()
function print(key, family, paperColor, draw) {
  if (cache.has(key)) return cache.get(key)
  const loose = ['woodcut', 'sketch', 'gouache'].includes(family)
  const grain = loose || family === 'graphite' || family === 'screenprint'
  const defs = `<defs>
  <clipPath id="bottom"><rect x="0" y="143" width="500" height="157"/></clipPath>
  ${loose ? '<filter id="wobble"><feTurbulence type="fractalNoise" baseFrequency=".078" numOctaves="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="4" xChannelSelector="R" yChannelSelector="G"/></filter>' : ''}
  ${grain ? '<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" stitchTiles="stitch"/></filter>' : ''}
 </defs>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300" width="1000" height="600" stroke-linecap="round" stroke-linejoin="round">${defs}${ground(paperColor)}<g${loose ? ' filter="url(#wobble)"' : ''}>${draw()}</g>${grain ? '<rect width="500" height="300" opacity=".14" filter="url(#grain)"/>' : ''}</svg>`
  const url = 'data:image/svg+xml;base64,' + btoa(svg)
  if (cache.size >= 72) cache.delete(cache.keys().next().value)
  cache.set(key, url)
  return url
}
export function themePattern(title, theme) {
  const [family, colors] = artSystem(theme)
  const s = Array.from(String(title)).reduce((n, c) => (n * 31 + c.codePointAt(0)) % 29, 1)
  return print('cover:' + theme + ':' + s, family, colors.page, () => motif(family, colors, s))
}
// Keep original IDs in saved sessions. Only resolve the local print at display time.
export function printFor(src, theme) {
  if (nativeTheme(theme) === 'ink') {
    if (src === rootAsset) return plates.ai
    if (src === lakeAsset) return plates.lake
    return plates[bySource.get(src)] || src
  }
  return themeArt(src, theme)
}

export function themeArt(src, theme) {
  const id = bySource.get(src)
  if (!id) return src
  const [family, colors] = artSystem(theme)
  if (family === 'studio') return src
  if (family === 'sketch' && id !== 'river') return sketchSrc(src)
  return print('art:' + theme + ':' + id, family, colors.page, () =>
    id === 'river' ? landscape[family](colors) : study(id, family, colors),
  )
}
