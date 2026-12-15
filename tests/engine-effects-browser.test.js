import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { build } from 'vite'

// Render the production hooks and InfiniteStage in a disposable Chromium
// profile. The HTML, JS, CSS and all image responses are in memory. There
// is no Vite server or API connection, including for the timeout scenario.
const application = `
import React,{useMemo,useRef,useState,useLayoutEffect,createElement as h} from 'react'
import {createRoot} from 'react-dom/client'
import {InfiniteStage} from '../src/InfiniteStage.jsx'
import {useFieldPlan} from '../src/engine/useFieldPlan.js'
import {useAutoArt} from '../src/useAutoArt.js'
import {stageView} from '../src/editorial.js'
import {createShadow} from '../src/engine/adapters.js'
import {projectStage} from '../src/engine/project.js'

const slot=location.search.slice(1)
const id=slot==='audience'?'success':slot
const label='海上风电',text='风机沿海岸排开'
const session={id,theme:'ink',title:'实验记录',writer:'excerpt',artLimit:1,
  records:[{text:text+'。其他文字留在本地。',speaker:'测试讲者'}],
  sources:{[label]:[0]},outline:[{label,topicId:'t1',points:[text]}]}
function Desk(){
  const current=useRef(session)
  const [live,setLive]=useState(session)
  const [message,say]=useState('等待')
  const [theme,changeTheme]=useState('ink')
  const [view,look]=useState(id==='manual'?{fit:true}:null)
  const [field,setFieldArt]=useState(null)
  const journal=useMemo(()=>createShadow(id),[])
  const previous=useRef()
  const update=patch=>{current.current={...current.current,...patch};setLive(current.current)}
  const stage=useMemo(()=>stageView({...live,theme}),[live,theme])
  const projection=useMemo(()=>{
    journal.sync(live.records)
    return projectStage(stage,journal,{},previous.current)
  },[live,stage])
  useLayoutEffect(()=>{previous.current=projection},[projection])
  const running=useAutoArt({stage,current,theme,update,paused:false,say,field})
  const presenter=slot!=='audience'
  const plan=useFieldPlan(projection.graph,{manual:!!view,sessionId:id,setFieldArt,preview:!presenter})
  const button=(title,onClick)=>h('button',{onClick,type:'button'},title)
  return h('main',null,
    h(InfiniteStage,{graph:plan.graph,view,motion:false,onSettled:plan.onSettled,onViewChange:presenter?look:undefined}),
    h('nav',{style:{position:'fixed',zIndex:50}},
      button('换主题',()=>changeTheme('night')),
      button('手动查看',()=>look({fit:true})),
      button('恢复跟随',()=>look(null)),
      button('撤回',()=>update({outline:[],sources:{},records:[]})),
      h('output',{'data-jobs':live.artJobs?.length||0,'data-enabled':live.artLimit,'data-art':!!live.artJobs?.[0]?.src,
        'data-ready':!!field,'data-busy':!!running},message)))
}
createRoot(document.getElementById('app')).render(h(Desk))
`

async function client() {
  const entry = resolve('tests/virtual-effects.jsx')
  const result = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    define: { 'import.meta.env.DEV': 'true' },
    plugins: [
      {
        name: 'effects-test',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? application : null),
      },
    ],
    build: { write: false, rollupOptions: { input: entry }, minify: false },
  })
  return result.output
    .map((a) =>
      a.type === 'chunk'
        ? '<script type="module">' + a.code + '</script>'
        : '<style>' + a.source + '</style>',
    )
    .join('\n')
}

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test(
  'T15–16 · real React, camera, projector and presenter, mocked image transport',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const html = '<!doctype html><meta charset="utf-8"><div id="app"></div>' + (await client())
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 820 } })
    await ctx.clock.install()
    const requests = [],
      errors = []
    const active = ['success', 'theme', 'withdraw', 'failed', 'timeout', 'late']
    let received
    const sent = new Promise((resolve) => (received = resolve))
    ctx.on('weberror', (e) => errors.push(e.error().message))
    await ctx.route('**/*', (route) => {
      const req = route.request(),
        url = new URL(req.url())
      if (url.origin !== 'http://127.0.0.1:8312') return route.abort()
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
      if (url.pathname === '/api/forma/cover') {
        const owner = new URL(req.frame().url()).search.slice(1)
        requests.push({ owner, body: req.postDataJSON(), route })
        if (requests.length === active.length) received()
        return
      }
      return route.abort()
    })
    const pages = {}
    await Promise.all(
      ['success', 'audience', 'manual', 'theme', 'withdraw', 'failed', 'timeout', 'late'].map(async (id) => {
        const p = (pages[id] = await ctx.newPage())
        p.setDefaultTimeout(7000)
        await p.goto('http://127.0.0.1:8312/?' + id)
        await p.locator('.field-node.field-note').waitFor()
        if (id !== 'audience' && id !== 'manual') await p.locator('output[data-ready="true"]').waitFor()
      }),
    )
    await ctx.clock.fastForward(1900)
    await Promise.all(active.map((id) => pages[id].locator('output[data-jobs="1"]').waitFor()))
    await sent
    assert.deepEqual(requests.map((r) => r.owner).sort(), active.slice().sort())
    for (const r of requests)
      assert.deepEqual(r.body, {
        provider: 'openai',
        automatic: true,
        theme: 'ink',
        placement: 'point',
        title: '海上风电，风机沿海岸排开',
      })
    const answer = (id, body = { json: { cover: png } }) =>
      requests.find((r) => r.owner === id).route.fulfill(body)
    const act = (id, name) => pages[id].getByRole('button', { name, exact: true }).click()
    await act('theme', '换主题')
    await act('withdraw', '撤回')
    await act('late', '手动查看')
    await answer('failed', { status: 503, json: { error: '模拟离线' } })
    const point = await pages.success.locator('.field-node.field-note').elementHandle()
    const before = await point.boundingBox()
    for (const id of ['success', 'late', 'theme', 'withdraw']) await answer(id)
    await pages.success.getByText('GPT 示意图', { exact: true }).waitFor()
    await pages.success.locator('output[data-art="true"]').waitFor()
    assert.ok(await point.evaluate((node) => node.isConnected))
    assert.deepEqual(await point.boundingBox(), before)
    for (const id of ['late', 'theme', 'withdraw']) {
      await pages[id].locator('output[data-art="false"]').filter({ hasText: '未采用' }).waitFor()
      assert.equal(await pages[id].locator('.field-art').count(), 0)
    }
    await ctx.clock.fastForward(120100)
    for (const id of ['failed', 'timeout'])
      await pages[id].locator('output[data-enabled="0"][data-art="false"]').waitFor()
    for (const id of ['manual', 'audience']) await pages[id].locator('output[data-jobs="0"]').waitFor()
    await act('manual', '恢复跟随')
    await pages.manual.locator('output[data-ready="true"]').waitFor()
    await ctx.clock.fastForward(1200)
    assert.equal(requests.length, active.length)
    await act('manual', '手动查看')
    await ctx.clock.fastForward(2000)
    assert.equal(requests.length, active.length)
    assert.deepEqual(errors, [])
  },
)
