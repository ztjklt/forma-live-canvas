import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'

// A single live canvas with real pointer capture, playback events and PNG
// downloads. The synthetic graph is local. Build in memory and block network IO.
async function client() {
  const entry = resolve('tests/virtual-spatial.jsx')
  const fixture = `
    import React,{useRef,useState} from 'react'
    import {createRoot} from 'react-dom/client'
    import {InfiniteStage, CanvasTools, saveInfinitePoster, saveInfiniteSlice} from '../src/InfiniteStage.jsx'
    import {stabilizeField} from '../src/fieldLayout.js'

    function Stage(){
      const ref=useRef(null)
      const [view,setView]=useState(null)
      const [playing,play]=useState(null)
      const [graph,update]=useState(()=>stabilizeField(window.sample))
      window.api=ref
      window.publish=next=>update(stabilizeField(next,graph))
      window.exportAll=()=>saveInfinitePoster(graph,ref.current)
      window.exportSlice=()=>saveInfiniteSlice(graph,ref.current)
      return <>
        <InfiniteStage apiRef={ref} graph={graph} view={view} motion={false}
          playing={playing} onAudio={play} onViewChange={setView}
          onSettled={data=>window.projected=data}/>
        <nav style={{position:'fixed',bottom:0,right:0}}>
          <CanvasTools apiRef={ref} graph={graph} view={view}/>
        </nav>
      </>
    }
    createRoot(document.getElementById('app')).render(<Stage/>)
  `
  const bundle = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'spatial-test',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? fixture : null),
      },
    ],
    build: { write: false, rollupOptions: { input: entry }, minify: false },
  })
  return bundle.output
}
const bin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const sample = {
  engineVersion: 2,
  revision: 1,
  title: '演示',
  activeId: 'p0',
  branches: [
    {
      id: 'a',
      label: '活动时长',
      groups: [
        {
          items: [
            {
              id: 'p0',
              text: '时长从120分钟降至114分钟',
              cue: 10,
              visual: 'pair',
              mark: { kind: 'pair', a: 120, b: 114, unit: '分钟' },
              deltaLabel: '减少6分钟',
              detail: '调整活动流程后缩短了六分钟。',
            },
            { id: 'p1', text: '入口先开放', cue: 12, visual: 'step', visualLabel: '前一步' },
            { id: 'p2', text: '观众开始入场', cue: 14, visual: 'step', visualLabel: '后一步' },
          ],
        },
      ],
    },
    {
      id: 'b',
      label: '安全离场',
      groups: [
        {
          items: [
            { id: 'p3', text: '出口照明巡检', cue: 20, role: 'action' },
            { id: 'p4', text: '完成率64%', visual: 'percent', mark: { kind: 'percent', value: 64 } },
          ],
        },
      ],
    },
    {
      id: 'c',
      label: '人员分工',
      groups: [
        {
          items: [
            {
              id: 'p5',
              text: '东门12人，南门18人，北门24人',
              cue: 30,
              visual: 'series',
              mark: {
                kind: 'series',
                values: [
                  { label: '东门', count: 12, unit: '人' },
                  { label: '南门', count: 18, unit: '人' },
                  { label: '北门', count: 24, unit: '人' },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
  links: [
    { from: 'a', to: 'b', kind: 'purpose', label: '共同目的' },
    { from: 'p1', to: 'p2', kind: 'progress', label: '递进' },
  ],
}

test(
  'T10–13 · real cross-core pointer selection, in-place audio, late art, manual hold and public PNGs',
  { skip: !existsSync(bin) && 'Set CHROME_BIN to run Chromium interactions', timeout: 30000 },
  async (t) => {
    const bundle = await client()
    const browser = await chromium.launch({ executablePath: bin })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true })
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => r.abort())
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><div id="app"></div>',
    )
    await page.evaluate((g) => {
      window.sample = g
    }, sample)
    for (const file of bundle)
      if (file.type === 'asset' && file.fileName.endsWith('.css'))
        await page.addStyleTag({ content: file.source })
    for (const file of bundle)
      if (file.type === 'chunk') await page.addScriptTag({ type: 'module', content: file.code })
    await page.waitForFunction(() => window.projected?.focusId === 'p0')
    const state = () => page.evaluate(() => window.projected)
    const settled = () =>
      page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))),
          ),
      )
    const click = async (name) => {
      await page.getByRole('button', { name, exact: true }).click()
      await settled()
    }
    const primary = page.locator('[data-id="p0"]')
    const font = (locator) =>
      locator.evaluate(
        (el) =>
          (parseFloat(getComputedStyle(el).fontSize) * el.getBoundingClientRect().width) / el.offsetWidth,
      )
    await primary.evaluate((el) => {
      window.first = el
    })
    assert.ok((await font(primary.locator('strong'))) >= 32)
    assert.deepEqual(
      await primary.locator('.field-comparison i').evaluateAll((els) => els.map((el) => el.style.width)),
      ['100%', '95%'],
    )
    assert.equal(await primary.locator('.field-delta').textContent(), '减少6分钟')
    assert.deepEqual(
      await page.locator('.field-series i').evaluateAll((els) => els.map((el) => el.style.width)),
      ['50%', '75%', '100%'],
    )
    await click('查看全图')
    const title = page.locator('[data-id="a"] strong')
    // Titles scale with their actual cards. A minimum screen font would
    // displace them over neighbouring notes when the map is dense.
    const titleScale = await title.evaluate((el) => {
      const layer = el.closest('.field-layer')
      return (
        parseFloat(getComputedStyle(el).fontSize) * new DOMMatrixReadOnly(getComputedStyle(layer).transform).a
      )
    })
    assert.ok(Math.abs((await font(title)) - titleScale) < 0.5)
    assert.ok(titleScale > 0)
    assert.equal(await page.locator('[data-caption="progress"]').count(), 1)
    const inspectWholeMap = async (fit) => {
      const stats = await page.evaluate(() => {
        const { world } = api.current.current
        const layer = document.querySelector('.field-layer')
        const scale = new DOMMatrixReadOnly(getComputedStyle(layer).transform).a
        const pane = layer.parentElement.getBoundingClientRect()
        const cards = [...layer.querySelectorAll('.field-node')]
        const visible = (el) =>
          el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          el.getBoundingClientRect().height > 0
        const media = [
          ...layer.querySelectorAll(
            'strong, .field-series, .field-comparison, .field-quote, .field-art, [data-caption]',
          ),
        ]
        const invalid = cards.filter((card) => {
          const r = card.getBoundingClientRect()
          const n = world.byId.get(card.dataset.id)
          return (
            card.dataset.read !== 'detail' ||
            !visible(card) ||
            Math.abs(r.width - n.w * scale) > 1 ||
            Math.abs(r.height - n.h * scale) > 1 ||
            r.left < pane.left - 1 ||
            r.top < pane.top - 1 ||
            r.right > pane.right + 1 ||
            r.bottom > pane.bottom + 1
          )
        })
        return {
          count: cards.length,
          expected: world.nodes.length,
          invalid: invalid.map((card) => card.dataset.id),
          hidden: media.filter((el) => !visible(el)).map((el) => el.outerHTML.slice(0, 100)),
          fill: Math.max((scale * world.extent.w) / pane.width, (scale * world.extent.h) / pane.height),
          lens: layer.dataset.lens,
          positions: cards.map((el) => [el.dataset.id, el.style.left, el.style.top]),
        }
      })
      assert.equal(stats.count, stats.expected)
      assert.equal(stats.count, (await state()).visibleIds.length)
      assert.deepEqual(stats.invalid, [])
      assert.deepEqual(stats.hidden, [])
      assert.equal(stats.lens, undefined)
      if (fit) assert.ok(Math.abs(stats.fill - 1) < 0.001)
      else assert.ok(stats.fill < 0.5)
      return stats.positions
    }
    const firstPositions = await inspectWholeMap(true)
    await page.evaluate(() => api.current.zoom(0.25))
    await settled()
    assert.deepEqual(await inspectWholeMap(false), firstPositions)
    await click('查看全图')
    await page.setViewportSize({ width: 390, height: 780 })
    await settled()
    assert.deepEqual(await inspectWholeMap(true), firstPositions)
    await page.setViewportSize({ width: 1920, height: 1080 })
    await settled()
    assert.deepEqual(await inspectWholeMap(true), firstPositions)
    const limits = await page.evaluate(() => {
      const rect = (id) => document.querySelector('[data-id="' + id + '"]').getBoundingClientRect()
      const a = rect('p0'),
        b = rect('p3')
      return [
        Math.min(a.left, b.left) + 8,
        Math.min(a.top, b.top) + 8,
        Math.max(a.right, b.right) - 8,
        Math.max(a.bottom, b.bottom) - 8,
      ]
    })
    await click('框选切片')
    await page.mouse.move(limits[0], limits[1])
    await page.mouse.down()
    await page.mouse.move(limits[2], limits[3], { steps: 5 })
    await page.mouse.up()
    await settled()
    assert.ok((await state()).mode.region)
    await click('跟随内容')
    const anchored = await state()
    assert.ok(['p0', 'p3'].every((id) => anchored.mode.anchor.ids.includes(id)))
    await click('固定区域')
    assert.ok((await state()).mode.region)
    await click('上一个取景')
    assert.deepEqual((await state()).mode, anchored.mode)
    await page.evaluate(() => api.current.focus('p0'))
    await settled()
    const before = await state()
    await page.locator('[data-sound="p0"]').click()
    await settled()
    assert.deepEqual((await state()).view, before.view)
    assert.ok(await primary.evaluate((el) => el.classList.contains('is-speaking')))
    await click('查看全图')
    await click('上一个取景')
    assert.deepEqual((await state()).view, before.view)
    await page.setViewportSize({ width: 960, height: 720 })
    await settled()
    assert.equal((await state()).focusId, 'p0')
    await page.setViewportSize({ width: 1920, height: 1080 })
    await settled()
    assert.deepEqual((await state()).view, before.view)
    const picture =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const next = structuredClone(sample)
    Object.assign(next.branches[0].groups[0].items[1], { image: picture, generated: true, visual: 'image' })
    next.revision++
    await page.evaluate((g) => publish(g), next)
    await page.waitForFunction(() => projected.graphRevision === 2)
    assert.deepEqual((await state()).view, before.view)
    assert.equal(await page.getByText('GPT 示意图', { exact: true }).count(), 1)
    for (const [fn, title] of [
      ['exportAll', '全图'],
      ['exportSlice', '切片'],
    ]) {
      const file = page.waitForEvent('download')
      await page.evaluate((fn) => window[fn](), fn)
      const output = await file
      assert.equal(output.suggestedFilename(), '演示-' + title + '.png')
      const image = readFileSync(await output.path())
      assert.deepEqual([...image.subarray(1, 4)], [80, 78, 71])
      assert.equal(image.readUInt32BE(16) === 3840 && image.readUInt32BE(20) === 2160, title === '切片')
      assert.deepEqual((await state()).view, before.view)
    }
    await page.mouse.move(900, 600)
    await page.mouse.down()
    await page.mouse.move(1170, 450, { steps: 5 })
    await page.mouse.up()
    await settled()
    const manual = await state()
    assert.ok(manual.mode.k)
    for (let i = 1; i <= 5; i++) {
      await page.evaluate((g) => publish(g), { ...next, revision: i + 2, activeId: 'p' + i })
      await settled()
      assert.deepEqual((await state()).view, manual.view)
    }
    await click('跟随发言')
    assert.equal((await state()).focusId, 'p5')
    assert.ok(await primary.evaluate((el) => el === window.first))
    await click('查看全图')
    const lots = structuredClone(next)
    lots.revision = 8
    for (let branch = 0; branch < 5; branch++) {
      lots.branches.push({
        id: 'topic' + branch,
        label: '会场准备' + branch,
        groups: [
          {
            items: Array.from({ length: 6 }, (_, index) => ({
              id: 'more-' + branch + '-' + index,
              text: '第' + index + '项安排',
              detail: '请各组负责人逐项核对入口指引，并将每次变更同步给下一班志愿者。',
            })),
          },
        ],
      })
    }
    await page.evaluate((g) => publish(g), lots)
    await page.waitForFunction(() => projected.graphRevision === 8)
    const grown = await inspectWholeMap(true)
    assert.ok(grown.length > 40)
    await page.evaluate(() => api.current.zoom(0.2))
    await settled()
    assert.deepEqual(await inspectWholeMap(false), grown)
    await click('查看全图')
    await page.evaluate((g) => publish(g), { ...next, revision: 9 })
    await page.waitForFunction(() => projected.graphRevision === 9)
    assert.equal((await inspectWholeMap(true)).length, firstPositions.length)
    // Delay a decode on the cloned poster while the source is withdrawn.
    // The old poster must never start a download, even after decoding finishes.
    await page.evaluate(() => {
      const decode = HTMLImageElement.prototype.decode
      HTMLImageElement.prototype.decode = function () {
        if (this.closest('[inert]')) return new Promise((resolve) => (window.release = resolve))
        return decode.call(this)
      }
      window.pending = exportAll().then(
        () => false,
        () => true,
      )
    })
    await page.waitForFunction(() => window.release != null)
    await page.evaluate((g) => publish(g), {
      ...next,
      revision: 10,
      branches: next.branches.slice(1),
      activeId: 'p5',
    })
    await page.waitForFunction(() => projected.graphRevision === 10)
    assert.equal(await page.locator('[inert]').count(), 0)
    assert.ok(
      await page.evaluate(() => {
        release()
        return pending
      }),
    )
    assert.equal(await primary.count(), 0)
    assert.equal(await page.locator('.field-art').count(), 0)
    assert.equal(await page.locator('[inert]').count(), 0)
    assert.deepEqual(errors, [])
  },
)

test(
  'An equation keeps its canvas button and cue as a formula gains inputs, changes values and is removed',
  { skip: !existsSync(bin) && 'Set CHROME_BIN to run Chromium interactions', timeout: 30000 },
  async (t) => {
    const browser = await chromium.launch({ executablePath: bin })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, offline: true })
    page.setDefaultTimeout(6000)
    const item = {
      id: 'expression',
      text: '转化率 = 成交订单数 ÷ 访问人数',
      cue: 12,
      visual: 'formula',
      formula: {
        lhs: '转化率',
        latex: String.raw`\text{转化率} = \frac{\text{成交订单数}}{\text{访问人数}}`,
        variables: ['成交订单数', '访问人数'],
        values: {},
        result: null,
        central: false,
      },
    }
    const graph = {
      engineVersion: 2,
      revision: 1,
      title: '公式',
      activeId: item.id,
      branches: [{ id: 'original', label: '业绩', groups: [{ items: [item] }] }],
    }
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><div id="app"></div>',
    )
    await page.evaluate((g) => {
      window.sample = g
    }, graph)
    for (const file of await client()) {
      if (file.type === 'asset' && file.fileName.endsWith('.css'))
        await page.addStyleTag({ content: file.source })
      if (file.type === 'chunk') await page.addScriptTag({ type: 'module', content: file.code })
    }
    await page.waitForFunction(() => window.projected?.graphRevision === 1)
    const formula = page.locator('[data-visual="formula"]')
    await formula.evaluate((el) => {
      window.original = el
    })
    assert.equal(await formula.locator('math mfrac').count(), 1)
    const vars = item.formula.variables.map((name, i) => ({
      id: 'v' + i,
      text: ['6', '50'][i],
      visual: 'variable',
      visualLabel: '变量 · ' + name,
    }))
    const update = async () => {
      graph.revision++
      await page.evaluate((g) => publish(g), graph)
      await page.waitForFunction((rev) => projected.graphRevision === rev, graph.revision)
    }
    Object.assign(item.formula, {
      central: true,
      active: '访问人数',
      values: { 成交订单数: '6', 访问人数: '50' },
      result: '0.12',
    })
    graph.branches = [{ id: 'core', label: '转化率', core: true, groups: [{ items: [item, ...vars] }] }]
    graph.links = vars.map((n) => ({ from: n.id, to: item.id, kind: 'input', label: '代入' }))
    await update()
    assert.ok(await formula.evaluate((el) => el === window.original))
    assert.equal(await formula.locator('.is-current').textContent(), '访问人数')
    assert.equal(await formula.locator('.field-result b').textContent(), '0.12')
    assert.equal(await page.locator('[data-kind="input"]').count(), 2)
    assert.equal(await page.locator('[data-caption="input"]').count(), 1)
    assert.equal(await page.locator('[data-kind="local"]').count(), 1)
    await formula.locator('.field-play').click()
    await page.locator('.is-speaking').waitFor()
    const file = page.waitForEvent('download')
    await page.evaluate(() => exportSlice())
    assert.equal((await file).suggestedFilename(), '公式-切片.png')
    Object.assign(item.formula, {
      values: { 成交订单数: '6', 访问人数: '0' },
      active: '成交订单数',
      result: null,
    })
    vars[1].text = '0'
    await update()
    assert.equal(await formula.locator('.field-result').count(), 0)
    assert.equal(await formula.locator('.is-current').textContent(), '成交订单数')
    assert.doesNotMatch(await formula.textContent(), /0\.12|50/)
    item.formula.latex = String.raw`\href{https://example.invalid}{不受信任}`
    await update()
    assert.equal(await formula.locator('.field-equation').textContent(), item.text)
    assert.equal(await formula.locator('a, img, [href]').count(), 0)
    graph.branches = []
    graph.links = []
    await update()
    assert.equal(await formula.count(), 0)
    assert.equal(await page.locator('[data-kind="input"]').count(), 0)
  },
)

test(
  'Phone overview fits the routed public map and keeps resource titles, formulae and long notes at any zoom',
  { skip: !existsSync(bin) && 'Set CHROME_BIN to run Chromium interactions', timeout: 30000 },
  async (t) => {
    const browser = await chromium.launch({ executablePath: bin })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 375, height: 752 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(5000)
    // Serve only local product files, substituting an in-memory public feed.
    await page.route('**/*', (route) => {
      const path = new URL(route.request().url()).pathname
      const files = {
        '/': 'server/mapViewer.html',
        '/mapViewer.js': 'server/mapViewer.js',
        '/fieldWires.js': 'src/fieldWires.js',
        '/mapProtocol.js': 'server/mapProtocol.js',
      }
      if (!Object.hasOwn(files, path)) return route.abort()
      let body = readFileSync(files[path], 'utf8')
      if (path === '/mapProtocol.js')
        body = body.replace(
          'export function connectMap(',
          'export function connectMap({onMap}){window.publish = onMap}\nfunction offline(',
        )
      return route.fulfill({ body, contentType: path === '/' ? 'text/html' : 'text/javascript' })
    })
    await page.goto('http://localhost/')
    const sentence = '现场志愿者确认，北门入口会提前开放，最后一班车发出后才关闭。'.repeat(4)
    const map = {
      title: '夜市',
      focus: 'a',
      nodes: [
        { id: 'a', kind: 'core', core: true, label: '安全离场', x: 0, y: 0, w: 388, h: 148 },
        {
          id: 'b',
          kind: 'note',
          label: sentence,
          x: 760,
          y: 0,
          w: 480,
          h: 324,
          resources: [{ name: '志愿者值班安排' }],
        },
        {
          id: 'c',
          kind: 'note',
          label: 'x + y',
          formula: 'x + y',
          notation: ['mrow', ['mi', 'x'], ['mo', '+'], ['mi', 'y']],
          x: 0,
          y: 380,
          w: 480,
          h: 214,
        },
      ],
      links: [
        { from: 'a', to: 'c', kind: 'local', label: '' },
        { from: 'b', to: 'a', kind: 'purpose', label: '为了' },
      ],
    }
    await page.evaluate((map) => publish(map), map)
    await page.locator('#overview').click()
    for (const size of [
      { width: 375, height: 752 },
      { width: 800, height: 390 },
    ]) {
      await page.setViewportSize(size)
      await page.locator('#overview').click()
      assert.equal(await page.locator('#world .wire').count(), 2)
      assert.equal(await page.locator('#world .wire[marker-end]').count(), 1)
      assert.equal(await page.locator('#world text').textContent(), '为了')
      assert.equal(await page.locator('#world [data-id="b"] .label').textContent(), sentence)
      assert.deepEqual(
        await page.evaluate(() => {
          const p = document.querySelector('#pane').getBoundingClientRect()
          return [
            ...document.querySelectorAll(
              '#world button, #world text, #world .wire, #world .label, #world small',
            ),
          ]
            .filter((el) => {
              const b = el.getBoundingClientRect()
              const card = el.closest('button')?.getBoundingClientRect() || p
              return [p, card].some(
                (r) =>
                  b.left < r.left - 1 ||
                  b.right > r.right + 1 ||
                  b.top < r.top - 1 ||
                  b.bottom > r.bottom + 1,
              )
            })
            .map((el) => el.outerHTML.slice(0, 80))
        }),
        [],
      )
      await page.getByRole('button', { name: '缩小' }).click()
      assert.ok(await page.locator('#world small').isVisible())
      assert.ok(await page.locator('#world math').isVisible())
    }
    await page.evaluate(() => publish(null))
    assert.equal(await page.locator('#world *').count(), 0)
    assert.deepEqual(errors, [])
  },
)
