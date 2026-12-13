import { Resvg } from '@resvg/resvg-js'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const target = 'release'
const iconset = target + '/Zhiyu.iconset'
mkdirSync(iconset, { recursive: true })
// Use the same edge-to-edge artwork for macOS, the launch screen and the toolbar.
const mark = readFileSync('desktop/icons/weave.svg', 'utf8').replace(/<svg[^>]*>|<\/svg>/g, '')
const primary = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="1024" height="1024">
  <defs><filter id="shadow" x="-30%" y="-30%" width="160%" height="180%"><feGaussianBlur stdDeviation="3.5"/></filter></defs>
  <use href="#frame" transform="translate(0 3.75)" filter="url(#shadow)" fill="#0b1742" opacity=".25"/>
  ${mark}
</svg>`
function render(source, width) {
  return new Resvg(source, {
    fitTo: { mode: 'width', value: width },
    font: { defaultFontFamily: 'PingFang SC' },
  })
    .render()
    .asPng()
}
for (const n of [16, 32, 128, 256, 512]) {
  for (const mul of [1, 2]) {
    writeFileSync(
      iconset + '/icon_' + n + 'x' + n + (mul === 2 ? '@2x' : '') + '.png',
      render(primary, n * mul),
    )
  }
}
execFileSync('iconutil', ['-c', 'icns', iconset, '-o', target + '/Zhiyu.icns'])
writeFileSync('previews/zhiyu-icon.png', render(primary, 1024))
let sheet =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1060" height="356"><rect width="1060" height="356" rx="36" fill="#f0f4fa"/><rect x="500" y="188" width="524" height="132" rx="26" fill="#14203d"/>'
function sample(x, y, size) {
  const data = render(primary, size * 2).toString('base64')
  sheet += `<image x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" href="data:image/png;base64,${data}"/>`
}
sample(211, 178, 346)
for (const y of [102, 254]) {
  for (const [x, n] of [
    [588, 128],
    [728, 64],
    [844, 32],
    [954, 16],
  ])
    sample(x, y, n)
}
writeFileSync('previews/zhiyu-icons.png', render(sheet + '</svg>', 1060))
