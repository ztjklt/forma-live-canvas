import { jsonResponse } from './providers.js'
import { artInstruction, directionFor } from '../src/artDirection.js'
// Model output is data. Never inject model-generated markup into an image or the DOM.
const number = (v, max = 1400) => Number.isFinite(v) && Math.abs(v) <= max
export function renderArtwork(result, theme) {
  const { palette } = directionFor(theme)
  const name = (i, allowNone = false) =>
    Number.isInteger(i) && palette[i] ? palette[i] : allowNone ? 'none' : palette[5]
  const tags = []
  for (const shape of Array.isArray(result?.shapes) ? result.shapes.slice(0, 50) : []) {
    if (!Array.isArray(shape)) continue
    const [type, fill, stroke, width, ...a] = shape
    const paint =
      'fill="' +
      name(fill, true) +
      '" stroke="' +
      name(stroke, true) +
      '" stroke-width="' +
      (number(width, 16) ? Math.abs(width) : 0) +
      '"'
    if (fill === -1 && stroke === -1) continue
    if (type === 'C' && a.length === 3 && a.every((v) => number(v)) && a[2] > 0)
      tags.push(`<circle cx="${a[0]}" cy="${a[1]}" r="${a[2]}" ${paint}/>`)
    if (type === 'R' && a.length === 5 && a.every((v) => number(v)) && a[2] > 0 && a[3] > 0)
      tags.push(
        `<rect x="${a[0]}" y="${a[1]}" width="${a[2]}" height="${a[3]}" rx="${Math.abs(a[4])}" ${paint}/>`,
      )
    if (
      type === 'P' &&
      typeof a[0] === 'string' &&
      a[0].length < 800 &&
      /^[Mm][MmLlCcSsVvHhQqTtZzAa0-9., +\-]+$/.test(a[0])
    )
      tags.push(`<path d="${a[0]}" ${paint}/>`)
  }
  if (tags.length < 3) throw Error('图形信息不足，请提供一个更具体的画面描述后再试')
  const sketch = theme === 'sketch'
  const grain = sketch
    ? '<defs><filter id="pen"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" result="ink"/><feDisplacementMap in="SourceGraphic" in2="ink" scale="3" xChannelSelector="R" yChannelSelector="G"/></filter></defs>'
    : ''
  const body = sketch ? '<g filter="url(#pen)" fill-opacity=".68">' + tags.join('') + '</g>' : tags.join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 600 400" stroke-linecap="round" stroke-linejoin="round"><rect width="600" height="400" fill="${name(sketch || theme === 'night' ? 0 : result.bg)}"/>${grain}${body}</svg>`
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
}
export async function illustrate(env, input) {
  const dir = directionFor(input.theme)
  const prompt = [
    artInstruction(input.theme, input.placement),
    dir.vector,
    'Output JSON only. Draw on a 600 × 400 artboard. Keep the focal point inside x=65..535 y=85..315. Palette by index: ' +
      dir.palette.map((color, i) => i + ' ' + color).join(', ') +
      ', -1 none.',
    'Use 12-24 shapes in painter order. Each array begins with type,fill,stroke,strokeWidth, then coordinates. P uses standard SVG path commands in one string. C means circle cx,cy,r. R means rect x,y,w,h,rx. Syntax example {"bg":0,"shapes":[["C",7,-1,0,320,160,63],["P",4,-1,0,"M0 310 Q200 120 600 290 L600 400 H0 Z"],["R",9,6,2,20,200,80,30,4]]}.',
  ].join('\n')
  const result = await jsonResponse(env, 'deepseek', {
    prompt,
    model: 'deepseek-flash',
    max: 2300,
    data: {
      topic: input.title,
      context: typeof input.context === 'string' ? input.context.slice(0, 360) : '',
    },
  })
  return renderArtwork(result, input.theme)
}
