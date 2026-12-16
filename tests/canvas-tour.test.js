import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { tourStops } from '../src/useCanvasTour.js'
import { layoutField } from '../src/fieldLayout.js'
import { insideFrame, resolveFieldView } from '../src/fieldCamera.js'

const sample = {
  title: '城市漫步',
  theme: 'ink',
  engineVersion: 2,
  revision: 1,
  activeId: 'lake',
  branches: [
    {
      id: 'lake',
      label: '公共空间',
      groups: [
        {
          items: [
            { id: 'shore', text: '把河岸留给步行的人' },
            { id: 'seat', text: '让街角有地方坐下' },
          ],
        },
      ],
    },
    { id: 'park', label: '社区关系', groups: [{ items: [{ id: 'garden', text: '一起照料小花园' }] }] },
  ],
}

test('导览依照公开内容组织镜头，窄屏和长段分别聚焦，空画布不播放', () => {
  assert.deepEqual(tourStops({ branches: [] }), [])
  const graph = structuredClone(sample)
  const ids = (narrow) => tourStops(graph, narrow).map((stop) => stop.id)
  assert.deepEqual(ids(false), ['lake', 'park'])
  assert.deepEqual(ids(true), ['lake', 'shore', 'seat', 'park'])
  graph.cover = '/art/example.png'
  graph.branches[0].groups.push({
    id: 'group',
    label: '社区',
    items: [{ id: 'number', text: '邻里互助', detail: '留意独居老人' }],
  })
  assert.deepEqual(ids(false), ['root', 'lake', 'shore', 'seat', 'group', 'number', 'park'])
  for (const version of [1, 2]) {
    const world = layoutField({ ...graph, engineVersion: version })
    for (const [w, h] of [
      [1280, 720],
      [375, 812],
    ]) {
      for (const focusId of ids(w < 760)) {
        const view = resolveFieldView(world, { focusId, tour: true }, w, h)
        assert.ok(insideFrame(world.byId.get(focusId), view, w, h))
      }
    }
  }
})

const bin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  '导览实点播放、暂停、续播、切换全屏工具、手动接管、收音和撤回',
  {
    skip: !existsSync(bin) && 'Set CHROME_BIN for the tour browser test',
    timeout: 30000,
  },
  async (t) => {
    const entry = resolve('tests/virtual-tour.jsx')
    const client = `
    import React, { useRef, useState } from 'react'
    import { createRoot } from 'react-dom/client'
    import { useCanvasTour } from '../src/useCanvasTour.js'
    import { InfiniteStage, CanvasTools, CanvasTourButton } from '../src/InfiniteStage.jsx'
    function Presenter() {
      const apiRef = useRef(null)
      const [graph, change] = useState(window.graph)
      const [view, move] = useState({ fit: true })
      const [compact, present] = useState(false)
      const [recording, record] = useState(false)
      const [modal, pause] = useState(false)
      const tour = useCanvasTour({ apiRef, graph, view, sessionId: 'demo', enabled: !recording, paused: modal })
      Object.assign(window, { apiRef, tour, change, present, record, pause, view })
      return <>
        <InfiniteStage graph={graph} apiRef={apiRef} motion={true} view={view} onViewChange={move} />
        <nav style={{position:'fixed', bottom:4, left:4}}>
          {compact ? <CanvasTourButton tour={tour} compact /> :
            <CanvasTools apiRef={apiRef} graph={graph} view={view} tour={tour} />}
        </nav>
      </>
    }
    createRoot(document.querySelector('#app')).render(<Presenter />)
  `
    const bundle = await build({
      configFile: false,
      envFile: false,
      logLevel: 'error',
      plugins: [
        {
          name: 'tour-test',
          resolveId: (id) => (id === entry ? id : null),
          load: (id) => (id === entry ? client : null),
        },
      ],
      build: { write: false, rollupOptions: { input: entry } },
    })
    const browser = await chromium.launch({ executablePath: bin })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(3500)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => route.abort())
    await page.clock.install()
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><div id="app"></div>',
    )
    await page.evaluate((graph) => (window.graph = graph), sample)
    for (const file of bundle.output) {
      if (file.type === 'asset' && file.fileName.endsWith('.css'))
        await page.addStyleTag({ content: file.source })
      if (file.type === 'chunk') await page.addScriptTag({ type: 'module', content: file.code })
    }
    const button = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    const mode = () => page.evaluate(() => window.apiRef.current.current.mode)
    const wait = (id) => page.waitForFunction((id) => window.view?.focusId === id, id)

    assert.equal(await button('上一个取景').isDisabled(), true)
    await click('播放导览')
    await wait('lake')
    await page.clock.fastForward(2100)
    await click('暂停导览')
    await page.clock.fastForward(10000)
    assert.equal((await mode()).focusId, 'lake')
    await click('继续导览')
    await page.evaluate(() => window.present(true))
    await page.setViewportSize({ width: 1440, height: 900 })
    await button('暂停导览').waitFor()
    await page.clock.fastForward(3600)
    await wait('park')
    await page.clock.fastForward(9000)
    await page.waitForFunction(() => window.view.fit)
    await page.evaluate(() => window.present(false))
    assert.equal(await button('上一个取景').isDisabled(), true)
    await click('播放导览')
    await click('框选切片')
    assert.equal(await button('取消框选').getAttribute('aria-pressed'), 'true')
    await page.clock.fastForward(9000)
    assert.equal((await mode()).focusId, 'lake')
    await click('取消框选')
    await click('继续导览')
    await page.evaluate(() => window.apiRef.current.select())
    await button('取消框选').waitFor()
    await click('继续导览')
    assert.equal(await button('框选切片').getAttribute('aria-pressed'), 'false')
    await click('跟随发言')
    await page.clock.fastForward(9000)
    assert.equal(await mode(), null)
    await click('播放导览')
    await page.evaluate(() => window.pause(true))
    await page.waitForFunction(() => !window.tour.playing)
    await page.clock.fastForward(10000)
    assert.equal((await mode()).focusId, 'lake')
    await page.evaluate(() => window.pause(false))
    await click('继续导览')
    await page.evaluate(() => window.record(true))
    await page.waitForFunction(() => !window.tour && window.view === null)
    await page.evaluate(() => window.record(false))
    await click('播放导览')
    await page.mouse.move(500, 350)
    await page.mouse.wheel(0, -45)
    await page.waitForFunction(() => !!window.view?.k)
    const manual = await mode()
    await page.clock.fastForward(10000)
    assert.deepEqual(await mode(), manual)
    await click('播放导览')
    await page.evaluate(() =>
      window.change({ ...window.graph, revision: 2, branches: window.graph.branches.slice(1) }),
    )
    await page.waitForFunction(() => window.view?.fit)
    await page.clock.fastForward(10000)
    assert.deepEqual(await mode(), { fit: true })
    assert.deepEqual(errors, [])
  },
)
