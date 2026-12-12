import { readFileSync, writeFileSync } from 'node:fs'
const read = (file) => readFileSync(new URL('../dist/' + file, import.meta.url))
let html = read('index.html').toString()
const media = Array.from(html.matchAll(/src="([^"]+\.js)"/g))[0][1]
let js = read(media).toString()
for (const filename of ['muse.png', 'lake.png', 'interview.mp3']) {
  const type = filename.includes('mp3') ? 'audio/mpeg' : 'image/png'
  const url = '/art/' + filename
  if (!js.includes(url)) throw Error('Missing bundled asset ' + url)
  js = js.replaceAll(url, 'data:' + type + ';base64,' + read(url).toString('base64'))
}
html = html
  .replace(/<script[^>]+src="[^"]+\.js"[^>]*><\/script>/, '')
  .replace(/<link[^>]+href="([^"]+\.css)"[^>]*>/g, (m, path) => '<style>' + read(path) + '</style>')
html = html.replace(
  '</body>',
  () => '<script type="module">' + js.replaceAll('</script', '<\\/script') + '</script></body>',
)
writeFileSync(new URL('../Forma.html', import.meta.url), html)
