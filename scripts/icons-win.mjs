import { Resvg } from '@resvg/resvg-js'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'

// Windows uses .ico for window/taskbar icons. An .ico is a small container
// holding several PNG-encoded images, so no native Windows tool is required.
const target = 'release'
mkdirSync(target, { recursive: true })
const mark = readFileSync('desktop/icons/weave.svg', 'utf8').replace(/<svg[^>]*>|<\/svg>/g, '')
const artwork = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs><filter id="soft" x="-30%" y="-30%" width="160%" height="180%"><feGaussianBlur stdDeviation="3"/></filter></defs>
  <use href="#frame" transform="translate(0 3)" filter="url(#soft)" fill="#0b1742" opacity=".22"/>
  ${mark}
</svg>`
const render = (size) =>
  new Resvg(artwork, {
    fitTo: { mode: 'width', value: size },
    font: { defaultFontFamily: 'Microsoft YaHei' },
  })
    .render()
    .asPng()

const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = sizes.map((size) => ({ size, data: render(size) }))
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
const dir = Buffer.alloc(images.length * 16)
let offset = 6 + dir.length
images.forEach(({ size, data }, i) => {
  const o = i * 16
  dir[o] = size === 256 ? 0 : size
  dir[o + 1] = size === 256 ? 0 : size
  dir[o + 2] = 0
  dir[o + 3] = 0
  dir.writeUInt16LE(1, o + 4)
  dir.writeUInt16LE(32, o + 6)
  dir.writeUInt32LE(data.length, o + 8)
  dir.writeUInt32LE(offset, o + 12)
  offset += data.length
})
const ico = Buffer.concat([header, dir, ...images.map(({ data }) => data)])
writeFileSync(target + '/Zhiyu.ico', ico)
console.log('已生成', target + '/Zhiyu.ico', '(' + sizes.join('/') + ')')
