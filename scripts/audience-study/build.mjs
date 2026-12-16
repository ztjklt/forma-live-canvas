import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resourceEntry } from '../../src/engine/enrichment.js'
import { isFormulaTree } from '../../server/mapProtocol.js'
import '../blind-study/core.js'
import './core.js'
const dir = new URL('./', import.meta.url)
const folder = new URL('../../previews/观众探索盲测包/', dir)
const read = (path) => readFileSync(new URL(path, dir), 'utf8')
const save = (name, value) => writeFileSync(new URL(name, folder), value)
mkdirSync(folder, { recursive: true })
const routes = read('../../src/fieldWires.js').replace(/^export /gm, '')
const student = read('../../server/mapViewer.js').replace(
  "import { directional, routeConnections } from './fieldWires.js'",
  () => `const { directional, routeConnections } = (() => {
${routes}
return { directional, routeConnections }
})()`,
)
const bridge = `
${isFormulaTree.toString()}
// Offline adapter. The observer receives only task actions and the current
// target. Parent messages contain the approved map, never executable HTML.
function connectMap({onMap,onStatus}){
 const notify=(action,id)=>parent.postMessage({action,id},'*')
 let previous
 const changed=()=>{
   const selected=document.querySelector('#world button.selected')?.dataset.id
   if(selected && selected!==previous)notify('open',selected)
   previous=selected
 }
 new MutationObserver(changed).observe(document.getElementById('world'),{subtree:true,childList:true,attributes:true,attributeFilter:['class']})
 document.addEventListener('click',event=>{
   if(event.target.closest('a'))event.preventDefault()
   if(event.target.closest('#follow')){
     const active=document.querySelector('#world button.active')?.dataset.id
     if(active)notify('return',active)
   }
 })
 addEventListener('message',event=>{
   if(event.source!==parent||event.data?.action!=='map')return
   onMap(event.data.map,1,()=>notify('painted'))
   onStatus('live')
 })
 notify('ready')
}
`
const script = student.replace(
  /^import\s*\{\s*connectMap,\s*isFormulaTree\s*\}\s*from\s*['"].\/mapProtocol\.js['"];?/u,
  bridge,
)
if (script === student) throw Error('请核对当前观众协议')
const viewerHTML = read('../../server/mapViewer.html').replace(
  /<script type="module" src="\/mapViewer\.js"><\/script>/u,
  () => '<script>' + script + '</script>',
)
if (!viewerHTML.includes("notify('ready')")) throw Error('无法装载观众页面')
const original = JSON.parse(read('pilot.json'))
const testAudio = {}
const scenes = original.map(({ speech, ...s }, i) => {
  const card = resourceEntry(i ? 'sysu' : 'asr')
  const audio = 'demo-' + i + '.mp3'
  testAudio[audio] = 'data:audio/mpeg;base64,' + readFileSync(new URL(audio, dir)).toString('base64')
  return {
    ...s,
    startMs: 0,
    switchMs: 15000,
    durationMs: 30300,
    audio,
    card: {
      name: card.name,
      fullName: card.fullName,
      icon: i ? 'campus' : 'term',
      detail: card.summary,
      source: card.source.title,
      href: card.source.url,
      example: card.example,
    },
  }
})
const pilot = { schema: 'explore-1', simulation: true, volume: 0.8, scenes }
const runtime = { viewerHTML, pilot, testAudio }
const javascript = [
  read('../blind-study/core.js'),
  read('core.js'),
  read('export.js'),
  'Object.assign(globalThis,' + JSON.stringify(runtime) + ')',
  read('app.js'),
].join('\n;\n')
save(
  'index.html',
  read('index.html').replace(
    '<!-- runtime -->',
    () => '<script>' + javascript.replaceAll('</script>', '<\\/script>') + '</script>',
  ),
)
const blank = {
  schema: 'explore-1',
  simulation: false,
  version: '',
  display: '',
  volume: 0.8,
  frozenAt: '',
  scenes: ExploreStudy.categories.map((category) => ({
    category,
    authorized: false,
    approved: false,
    unseen: false,
    enrolledAt: '',
    audio: '',
    startMs: null,
    switchMs: 15000,
    title: '',
    term: '',
    termLabel: '',
    context: '',
    observation: '',
    shift: '',
    decision: '',
    prompt: '',
    claim: '',
    card: { name: '', icon: 'term', fullName: '', detail: '', source: '', href: '' },
    key: Object.fromEntries(ExploreStudy.fields.map((k) => [k, ''])),
  })),
}
save('四场清单.json', JSON.stringify(blank, null, 2) + '\n')
save('操作手册.md', read('README.md'))
const zip = fileURLToPath(new URL('../观众探索盲测包.zip', folder))
execFileSync(
  'python3',
  [
    '-c',
    `import sys,zipfile
with zipfile.ZipFile(sys.argv[1],"w",compression=zipfile.ZIP_DEFLATED) as package:
 for name in ["index.html","四场清单.json","操作手册.md"]: package.write(name)
with zipfile.ZipFile(sys.argv[1]) as package:
 assert package.testzip() is None
 print("  ".join(package.namelist()))`,
    zip,
  ],
  { cwd: folder, stdio: 'inherit' },
)
