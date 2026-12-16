import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const read = (file) => readFileSync(new URL('../dist/' + file, import.meta.url))
// Web and desktop fetch the handwriting font only when the sketch theme
// is used. Keep the offline page completely self-contained.
function offlineStyle(path) {
  const css = read(path).toString()
  return (
    '<style>' +
    css.replace(
      /url\(\s*['"]?(\/assets\/[\w-]+\.woff2)['"]?\s*\)/g,
      (_, url) => 'url(data:font/woff2;base64,' + read(url).toString('base64') + ')',
    ) +
    '</style>'
  )
}
let html = read('index.html').toString()
const media = Array.from(html.matchAll(/src="([^"]+\.js)"/g))[0][1]
let js = read(media).toString()
for (const filename of ['muse.png', 'lake.png', 'interview.mp3', 'book-fair.mp3', 'celebrate.gif']) {
  const type = filename.endsWith('mp3') ? 'audio/mpeg' : filename.endsWith('.gif') ? 'image/gif' : 'image/png'
  const url = '/art/' + filename
  if (!js.includes(url)) throw Error('Missing bundled asset ' + url)
  js = js.replaceAll(url, 'data:' + type + ';base64,' + read(url).toString('base64'))
}
// Inline only known packaged artwork, never user-provided URLs.
js = js.replace(
  /\/art\/ink-[a-z0-9-]+\.webp/g,
  (url) => 'data:image/webp;base64,' + read(url.slice(1)).toString('base64'),
)
html = html
  .replace(/^[ \t]*<script[^>]+src="[^"]+\.js"[^>]*><\/script>/m, '')
  .replace(/<link[^>]+href="([^"]+\.css)"[^>]*>/g, (m, path) => offlineStyle(path))
html = html.replace(
  '</body>',
  () => '<script type="module">' + js.replaceAll('</script', '<\\/script') + '</script></body>',
)
if (!html.includes('data:font/woff2;base64,') || /url\(['"]?\/assets\//.test(html))
  throw Error('Standalone font or style asset missing')
const notices = [
  '../src/fonts/OFL.txt',
  '../node_modules/lucide-react/LICENSE',
  '../node_modules/katex/LICENSE',
  '../node_modules/decimal.js/LICENCE.md',
]
  .map((path) => readFileSync(new URL(path, import.meta.url), 'utf8').trim())
  .join('\n\n')
html += '\n<!--\n' + notices.replaceAll('\r\n', '\n').replaceAll('--', '—').replace(/[ \t]+\n/g, '\n') + '\n-->\n'
const voiceDemo = () =>
  writeFileSync(
    new URL('../previews/书展现场·跟随发言.html', import.meta.url),
    html.replace('<html ', '<html data-start="voice" '),
  )
if (process.argv.includes('--voice-only')) {
  voiceDemo()
  process.exit(0)
}
if (process.argv.includes('--explore-only')) {
  const folder = new URL('../previews/观众探索实演/', import.meta.url)
  mkdirSync(folder, { recursive: true })
  writeFileSync(
    new URL('实时画布·离线试演.html', folder),
    html.replace('<html ', '<html data-start="explore" data-field="trial" '),
  )
  process.exit(0)
}
if (process.argv.includes('--field-only')) {
  const folder = new URL('../previews/多核心试演/', import.meta.url)
  mkdirSync(folder, { recursive: true })
  writeFileSync(
    new URL('八项安排·可交互画布.html', folder),
    html.replace('<html ', '<html data-start="engine" data-field="trial" '),
  )
  process.exit(0)
}
voiceDemo()
writeFileSync(new URL('../Forma.html', import.meta.url), html)
if (process.argv.includes('--app-only')) process.exit(0)
writeFileSync(
  new URL('../previews/织语视觉引擎试演.html', import.meta.url),
  html.replace('<html ', '<html data-start="topics" '),
)

writeFileSync(
  new URL('../previews/织语智能编排试演.html', import.meta.url),
  html.replace('<html ', '<html data-start="engine" '),
)

writeFileSync(
  new URL('../previews/织语-连续发言试演.html', import.meta.url),
  html.replace('<html ', '<html data-start="rhythm" '),
)

// The archive view can travel alone. Original audio and full transcripts remain on this Mac.
writeFileSync(
  new URL('../previews/织语四轮实测.html', import.meta.url),
  html.replace('<html ', '<html data-start="archive" '),
)
