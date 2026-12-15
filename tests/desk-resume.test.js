import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { build } from 'vite'

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// Use a disposable profile with the real Railway frontend and IndexedDB.
// All requests, including the initial status check, stay inside the test.
test(
  '网页工作台仅在原标签页刷新后恢复，退出、投影和已删除画布不会重新打开',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 45000,
  },
  async (t) => {
    const { output } = await build({
      configFile: false,
      envFile: false,
      mode: 'railway',
      logLevel: 'error',
      build: { write: false, minify: false },
    })
    const origin = 'https://zhiyu.test/'
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const ctx = await browser.newContext({ reducedMotion: 'reduce' })
    const errors = []
    const calls = []
    ctx.on('weberror', (e) => errors.push(e.error().message))
    await ctx.routeWebSocket('**/*', (ws) => {
      errors.push('Unexpected socket')
      ws.close()
    })
    await ctx.addInitScript(() => {
      if (!navigator.mediaDevices) return
      navigator.mediaDevices.getUserMedia = async () => {
        window.micRequested = true
        throw Error('Unexpected recording')
      }
    })
    await ctx.route('**/*', (r) => {
      const url = r.request().url()
      if (!url.startsWith(origin)) return r.abort()
      const path = new URL(url).pathname
      if (path.startsWith('/api/')) {
        calls.push(path)
        return r.fulfill({ json: {} })
      }
      const asset = output.find((f) => f.fileName === (path === '/' ? 'index.html' : path.slice(1)))
      if (!asset) return r.abort()
      const contentType = { js: 'text/javascript', css: 'text/css', html: 'text/html' }[
        asset.fileName.split('.').pop()
      ]
      return r.fulfill({ body: asset.code ?? asset.source, contentType })
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(5000)
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    const desk = page.locator('.director[open]')
    const saved = () => desk.locator('.dr-saved', { hasText: '已存本机' }).waitFor()
    const monitors = () => desk.locator('.dr-monitor').allInnerTexts()
    const note = '仅自己可见的周末备注'
    await page.goto(origin)
    await page
      .getByLabel('发言原文')
      .fill('社区：整理河岸步道。\n出行：步行、骑行和公交。\n文化：开设流动书屋。\n交通：优化换乘体验。')
    await click('生成画布')
    await click('讲者工作台')
    await desk.locator('.dr-strip button').nth(1).click()
    await desk.locator('.dr-go').click()
    await desk.locator('.dr-strip button').nth(3).click()
    await page.getByLabel('讲者备注').fill(note)
    await saved()
    const before = await monitors()
    assert.match(before[0], /骑行/)
    assert.match(before[1], /换乘/)
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify(history.state)), /备注|骑行|换乘/)
    const count = calls.length
    for (let i = 0; i < 2; i++) {
      await page.reload()
      await saved()
      assert.deepEqual(await monitors(), before)
      assert.equal(await page.getByLabel('讲者备注').inputValue(), note)
      assert.equal(await page.evaluate(() => !!window.micRequested), false)
      assert.equal(ctx.pages().length, 1)
    }
    assert.equal(calls.length, count)
    const fresh = await ctx.newPage()
    await fresh.goto(origin)
    await fresh.locator('.loom-home').waitFor()
    await fresh.close()
    const [view] = await Promise.all([page.waitForEvent('popup'), click('独立投影')])
    await view.locator('.audience .sf-stage').waitFor()
    await view.reload()
    await view.locator('.audience .sf-stage').waitFor()
    assert.equal(await view.locator('.director,.loom-home').count(), 0)
    assert.doesNotMatch(await view.locator('body').innerText(), /周末备注|换乘/)
    await view.close()
    // Simulate a correction in another tab. Never bring a superseded
    // quote back to the monitor or start side effects from stored data.
    const editStoredCanvas = (action) =>
      page.evaluate(
        (action) =>
          new Promise((resolve, reject) => {
            const req = indexedDB.open('forma-interviews')
            req.onsuccess = () => {
              const tx = req.result.transaction('sessions', 'readwrite')
              const store = tx.objectStore('sessions')
              const id = history.state.zhiyuDeskV1.id
              const read = store.get(id)
              read.onsuccess = () => {
                if (action === 'delete') return store.delete(id)
                const canvas = read.result
                canvas.records[1].text = '出行：更新后的路线。'
                store.put({ ...canvas, speech: 'openai', recordNow: true, artLimit: 3 })
              }
              tx.oncomplete = () => {
                req.result.close()
                resolve()
              }
              tx.onabort = () => reject(tx.error)
            }
          }),
        action,
      )
    await editStoredCanvas('correct')
    await page.reload()
    await saved()
    assert.equal(await desk.locator('[data-screen=program] .sf-quote').count(), 0)
    assert.equal(await page.evaluate(() => !!window.micRequested), false)
    await click('退出工作台')
    await page.reload()
    await page.locator('.loom-home').waitFor()
    assert.equal(await desk.count(), 0)
    await click('画布库')
    await page.locator('.loom-session button').first().click()
    await click('讲者工作台')
    await saved()
    await editStoredCanvas('delete')
    await page.reload()
    await page.locator('.loom-home').waitFor()
    assert.equal(await desk.count(), 0)
    assert.equal(await page.evaluate(() => history.state?.zhiyuDeskV1), undefined)
    // A temporary trial can reconstruct a fixture, never the speaker's notes.
    await page.goto(origin + '?open=story')
    await desk.locator('.dr-strip button').nth(1).click()
    await desk.locator('.dr-go').click()
    await desk.locator('.dr-strip button').nth(3).click()
    await page.getByLabel('讲者备注').fill(note)
    const trial = await monitors()
    page.once('dialog', (dialog) => dialog.accept())
    await page.reload()
    await desk.waitFor()
    assert.deepEqual(await monitors(), trial)
    assert.equal(await page.getByLabel('讲者备注').inputValue(), '')
    assert.deepEqual(errors, [])
    assert.ok(calls.every((url) => url === '/api/forma/status'))
  },
)
