// Run with npm run check:ui. Requires Chrome (or set CHROME_BIN).
// A disposable profile and a temporary production build on loopback exercise the
// app without access to a desktop vault, microphone, LAN guests or providers.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

const shots = process.env.UI_SHOTS
const filter = new RegExp(process.env.UI_FLOW || '.')
const windows = (process.env.UI_WINDOWS || '1360x840,900x600,390x780,812x375').split(',')
const providers = ['deepseek', 'openai', 'gemini', 'aliyun']
const status = {
  speakers: true,
  whisper: true,
  deepseek: true,
  openai: true,
  gemini: true,
  credentials: Object.fromEntries(
    providers.map((name) => [name, { enabled: name !== 'aliyun', canPersist: true, tail: '0000' }]),
  ),
}
const usage = {
  started: '2026-01-01T00:00:00.000Z',
  durable: true,
  providers: Object.fromEntries(
    providers
      .slice(0, 3)
      .map((name) => [
        name,
        { calls: 12, tokens: 18000, cost: 0.016, images: 1, seconds: 0, failed: 0, unpriced: 0, missing: 0 },
      ]),
  ),
}
const errors = []
let targetChecks = 0,
  clicks = 0,
  checks = 0
async function inspect(browser, server, size) {
  const [width, height] = size.split('x').map(Number)
  const desktop = width >= 900
  const origin = server.resolvedUrls.local[0]
  const ctx = await browser.newContext({
    viewport: { width, height },
    reducedMotion: process.env.UI_MOTION ? 'no-preference' : 'reduce',
  })
  if (desktop)
    await ctx.addInitScript(() => {
      globalThis.zhiyu = { desktop: true, onCommand: () => () => {} }
    })
  await ctx.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (!url.href.startsWith(origin)) return r.abort()
    if (!url.pathname.startsWith('/api/forma/')) return r.continue()
    const route = url.pathname.split('/').at(-1)
    const sample = { rows: [{ at: '00:00', start: 0, end: 2, text: '片段回听测试' }], drafts: [] }
    if (route === 'listening' && r.request().postDataJSON().part === 'audio') {
      // Two seconds of silence. Tests the transport without opening local recordings.
      const wav = Buffer.alloc(32044)
      wav.write('RIFF')
      wav.writeUInt32LE(wav.length - 8, 4)
      wav.write('WAVEfmt ', 8)
      wav.writeUInt32LE(16, 16)
      wav.writeUInt16LE(1, 20)
      wav.writeUInt16LE(1, 22)
      wav.writeUInt32LE(8000, 24)
      wav.writeUInt32LE(16000, 28)
      wav.writeUInt16LE(2, 32)
      wav.writeUInt16LE(16, 34)
      wav.write('data', 36)
      wav.writeUInt32LE(wav.length - 44, 40)
      return r.fulfill({ contentType: 'audio/wav', body: wav })
    }
    const minutes = {
      report: {
        summary: '本地界面测试数据',
        model: '测试',
        topics: [{ title: '河岸周末', text: '回看第一段发言', refs: [1] }],
        decisions: [],
        actions: [],
        questions: [],
      },
    }
    const result = { status, usage, listening: [sample, sample], minutes, local: status }[route]
    return result ? r.fulfill({ json: result }) : r.fulfill({ status: 503, json: { error: '离线测试' } })
  })
  await ctx.routeWebSocket('**/*', (ws) => {
    ws.send(JSON.stringify({ link: origin + '#test', members: 0 }))
    if (ws.url().endsWith('/contribute'))
      ws.send(JSON.stringify({ idea: { id: 'test', text: '河岸保留夜间照明' } }))
  })
  await ctx.addInitScript(() => {
    if (navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Test permission denied', 'NotAllowedError')
      }
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(2400)
  const report = (message) => {
    errors.push(size + ' ' + message)
    console.error(errors.at(-1))
  }
  ctx.on('weberror', (e) => report(e.error().message))
  const el = (css) => p.locator(css).first()
  const btn = (name) => p.getByRole('button', { name, exact: typeof name === 'string' }).first()
  const click = async (target) => {
    const loc = typeof target === 'string' || target instanceof RegExp ? btn(target) : target
    await loc.click()
    clicks++
  }
  const escape = () => p.keyboard.press('Escape')
  const see = async (selector) => {
    await el(selector).waitFor({ state: 'visible' })
    checks++
  }
  // Trial clicks perform browser visibility, scroll, stability and hit tests
  // without invoking a command (including save, removal, or a provider test).
  async function hitTargets(name, selector) {
    const buttons = p.locator(selector).getByRole('button')
    for (const button of await buttons.all()) {
      // Playwright's role locator includes inert slide and archive previews.
      if (await button.evaluate((b) => !!b.closest('[inert]'))) continue
      if (!(await button.isVisible()) || !(await button.isEnabled())) continue
      const label = await button.evaluate((b) => b.ariaLabel || b.title || b.innerText.slice(0, 25))
      try {
        await button.click({ trial: true, timeout: 1400 })
        targetChecks++
      } catch (e) {
        report(name + ' blocked ' + label + ' ' + e.message.replace(/\s+/g, ' ').slice(0, 230))
      }
    }
  }
  async function screen(name, selector) {
    await see(selector)
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(90)
    if (shots) await p.screenshot({ path: join(shots, name + '-' + size + '.png'), animations: 'disabled' })
    // Playwright already checks click targets. Also detect a child of a modal
    // clipped outside the window, unless its own container can scroll to it.
    const clipped = await el(selector).evaluate((root) => {
      const bad = []
      for (const item of root.querySelectorAll('button,input,textarea,select,summary')) {
        const r = item.getBoundingClientRect()
        if (r.width < 2 || r.height < 2 || item.closest('.board,.sf-stage,[inert]')) continue
        let x = r.left < -2 || r.right > innerWidth + 2
        let y = r.top < -2 || r.bottom > innerHeight + 2
        for (let a = item.parentElement; a && (x || y); a = a.parentElement) {
          const s = getComputedStyle(a)
          if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1) x = false
          if (/auto|scroll/.test(s.overflowY) && a.scrollHeight > a.clientHeight + 1) y = false
        }
        if (x || y) bad.push((item.ariaLabel || item.innerText || item.title || item.className).slice(0, 22))
      }
      return bad
    })
    if (process.env.UI_HIT) await hitTargets(name, selector)
    if (clipped.length) report(name + ' clipped ' + clipped.join(','))
  }
  async function flow(name, open, run, query = '') {
    if (!filter.test(name)) return
    try {
      await p.goto(origin + '?open=' + open + query)
      await see('.app')
      await run()
      console.log(size, name, 'OK')
    } catch (e) {
      report(name + ' ' + e.message.replace(/\s+/g, ' ').slice(0, 600))
      if (shots)
        await p.screenshot({ path: join(shots, 'error-' + name + '-' + size + '.png') }).catch(() => {})
    }
  }
  async function download(target, extension) {
    const done = p.waitForEvent('download', { timeout: 15000 })
    const [file] = await Promise.all([done, click(target)])
    assert.ok(file.suggestedFilename().endsWith(extension), file.suggestedFilename())
    assert.equal(await file.failure(), null)
    if (extension === '.png' && (await p.locator('.field-root').count())) {
      if (shots) await file.saveAs(join(shots, 'full-poster-' + size + '.png'))
      const png = await readFile(await file.path())
      const visible = await p.evaluate(async (bytes) => {
        const bitmap = await createImageBitmap(
          new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], { type: 'image/png' }),
        )
        const canvas = document.createElement('canvas')
        canvas.width = 240
        canvas.height = 140
        const ctx = canvas.getContext('2d')
        ctx.drawImage(bitmap, 0, 0, 240, 140)
        const { data } = ctx.getImageData(0, 0, 240, 140)
        let ink = 0
        for (let i = 0; i < data.length; i += 4)
          if (data[i + 3] > 200 && Math.min(data[i], data[i + 1], data[i + 2]) < 150) ink++
        bitmap.close()
        return ink
      }, png.toString('base64'))
      assert.ok(visible > 240, 'PNG should include the colored topic nodes')
    }
    checks++
  }
  async function chooseLocalModels(voice = false) {
    await click('本次模型')
    if (voice) await p.getByLabel('输入方式').selectOption('whisper')
    await p.getByLabel('观点整理').selectOption('excerpt')
    await click('关闭')
  }
  async function openRecords() {
    if (!(await el('.transcript.studio').isVisible())) {
      if (!(await el('.live-text').isVisible())) await click('实时转写')
      await click('现场记录')
    }
  }
  await flow('home', '', async () => {
    await screen('home', '.loom-home')
    await click('更多设置')
    await see('[aria-label="专有名词"]')
    await click('导入录音')
    const [input] = await Promise.all([p.waitForEvent('filechooser'), click(el('.loom-drop'))])
    await input.setFiles({
      name: '周末访谈的测试录音文件.wav',
      mimeType: 'audio/wav',
      buffer: Buffer.alloc(44),
    })
    await screen('file', '.loom-home')
    await click('现场收音')
    await click('粘贴文字')
    await chooseLocalModels()
    await p
      .getByLabel('发言原文')
      .fill('社区：整理河岸步道。\n出行：步行、骑行和公交。\n文化：开设流动书屋。')
    await click('生成画布')
    await screen('created', '.app-header')
    await click('存档当前画布')
    await p.getByLabel('存档名称').fill('步道初稿')
    await click('保存版本')
    await p.locator('.ca-save').waitFor({ state: 'hidden' })
    await click('返回首页')
    await click('画布库')
    await click('刷新画布库')
    await click(el('.ca-auditions'))
    await click(el('.la-library header button'))
    await p.getByLabel('搜索画布和存档').fill('没有匹配的版本')
    await click('清空搜索')
    await click(/重命名画布/)
    await p.getByLabel('画布名称').fill('步道规划')
    await click('保存名称')
    await see('[aria-label="重命名画布步道规划"]')
    await click(el('.ca-versions'))
    await screen('versions', '.ca-history')
    assert.match(await el('.ca-history').innerText(), /步道初稿/)
    await click(/重命名存档/)
    await p.getByLabel('存档名称').fill('步道修订稿')
    await click('保存名称')
    await see('[aria-label="重命名存档步道修订稿"]')
    await click(/删除存档/)
    await screen('confirm', '.ca-confirm')
    await click('取消')
    await click(el('.ca-restore'))
    await click('创建并打开副本')
    await see('.app-header')
    await click('返回首页')
    await click('画布库')
    await click('删除步道规划')
    await click('确认删除')
    await el('[aria-label="删除步道规划"]').waitFor({ state: 'hidden' })
    await click(el('.ca-item button'))
    await see('.app-header')
  })
  await flow('settings', '', async () => {
    await click('模型设置')
    await click('用量与费用')
    const total = await el('.budget-total strong').innerText()
    await p.getByLabel('单场时长（分钟）').fill('150')
    await p.getByLabel('估算提炼频率').selectOption('10')
    assert.notEqual(await el('.budget-total strong').innerText(), total)
    await screen('cost', '.ai-window')
    await click('默认模型')
    await screen('routes', '.ai-window')
    await click('API 密钥')
    for (const provider of ['OpenAI', 'Gemini', '阿里百炼', 'DeepSeek']) await click(provider)
    await click('替换密钥')
    await screen('keys', '.ai-window')
    await click('关闭')
    await click('模型设置')
    await see('.ai-window')
    await click('关闭')
  })
  await flow('visuals', '', async () => {
    await click('视觉系统')
    for (const style of ['清透', '手绘', '夜幕', '日蚀', '蓝晒', '花屿', '红刊', '松烟']) {
      await click('预览' + style)
      assert.equal(await btn('预览' + style).getAttribute('aria-pressed'), 'true')
    }
    for (const label of ['插画', '人物', '导图', '趋势', '占比', '金句', '封面']) {
      await click(label)
      await see('.vl-display')
    }
    await click('重播动效')
    await screen('styles', '.vlab')
    await click('自定义视觉系统')
    await click('查看完整提示词')
    await click(/导入风格/)
    await click(/试用.*示例/)
    await screen('style-import', '.vlab')
    await click('保存并应用')
    await click('视觉系统')
    await click('预览松烟')
    await click('应用风格')
    await see('.loom-home')
  })
  await flow('archive', '', async () => {
    const originalStyle = await el('.app').getAttribute('class')
    await click('实测档案')
    await click('播放原声')
    await click('暂停原声')
    await click('转写')
    await click(el('.la-scroll button'))
    await click('收起')
    for (const show of await p.locator('.la-body aside button').all()) await click(show)
    for (const order of ['第一轮', '第二轮', '第三轮', '第四轮']) await click(order)
    for (const vendor of ['GPT', 'Gemini', 'DeepSeek']) await click(vendor)
    await p.getByLabel('预览风格').selectOption('ink')
    await click('舞台')
    await click(el('.la-expand'))
    await click('关闭档案画面')
    await click('导图')
    await screen('archive-map', '.la-library')
    await click('对比')
    await screen('compare', '.la-library')
    await click('放大第四轮画面')
    await click(el('.la-zoom .la-buttons button'))
    await click('放大细节')
    await see('.la-pan[data-zoom="true"]')
    await click('适应窗口')
    await screen('zoom', '.la-zoom')
    await escape()
    await el('.la-zoom').waitFor({ state: 'hidden' })
    await click(el('.la-explain summary'))
    await p.getByLabel('预览风格').selectOption({ index: 1 })
    await click('打开画布副本')
    await see('.app-header')
    await click('返回首页')
    await see('.loom-home')
    assert.equal(await el('.app').getAttribute('class'), originalStyle)
  })
  await flow('scenes', '', async () => {
    await click('场景预览')
    await click('头脑风暴')
    await click(btn(/投一票/))
    await click('按主题归类')
    await click('揭晓票数')
    await screen('votes', '.sc-lab')
    for (const [i, kind] of ['辩论', '访谈', '个人演讲'].entries()) {
      await click(kind)
      await click('下一段')
      await click('上一段')
      if (kind === '访谈') await click('加入第三人')
      await screen('scene' + i, '.sc-lab')
    }
    await click('思维导图')
    for (const branch of await p.locator('.sc-branch button').all()) await click(branch)
    await click('全部分支')
    await click('仅看画布')
    await click('退出画布预览')
    await click('返回首页')
    await see('.loom-home')
  })
  await flow('examples', '', async () => {
    for (let i = 0; i < 7; i++) {
      if (i) await p.goto(origin)
      await click('示例画布')
      const examples = p.locator('.loom-examples button')
      assert.equal(await examples.count(), 7)
      await click(examples.nth(i))
      await see(i === 2 ? '.director' : '.app-header')
    }
  })
  await flow('assets', 'visuals', async () => {
    await screen('toolbar', '.app-header')
    if (desktop) {
      await click('织语菜单')
      await click(el('.studio-launcher button'))
      await see('.image-picker')
      await click('关闭')
    }
    await click('视觉与素材')
    for (const item of await p.locator('.looks [role=switch]').all()) {
      const before = await item.getAttribute('aria-checked')
      await click(item)
      assert.notEqual(await item.getAttribute('aria-checked'), before)
      await click(item)
    }
    await click('本地素材库')
    await click('自动匹配')
    await click(el('.art-catalogue summary'))
    await screen('auto', '.image-picker')
    await click('搜图与生成')
    await screen('online', '.image-picker')
    await click('本地素材')
    await p.getByLabel('搜索本地素材').fill('咖啡')
    await click(el('.shelf-grid button'))
    await screen('pick', '.image-picker')
    await click('应用到画布')
    await click('视觉与素材')
    await click('本地素材库')
    await see('.img-preview img')
    assert.match(await el('.img-preview').innerText(), /咖啡/)
    await click('关闭')
    await click('更多操作')
    await click('AI 纪要')
    await click('配置纪要密钥')
    await see('.ai-window')
    await click('关闭')
    await see('[aria-label="纪要模型"]')
    await p.getByLabel('纪要模型').selectOption({ index: 0 })
    await click('生成纪要')
    await click(el('.report-body .refs'))
    await see('.ref-list blockquote')
    await screen('report', '.ai-window')
    await download('导出 AI 纪要', '.md')
    await click('关闭')
    await click('模型设置')
    await see('.ai-window')
    await click('关闭')
  })
  await flow('notes', 'visuals', async () => {
    await openRecords()
    assert.equal(await btn(/导出并行核对记录/).count(), 0)
    await click('查看处理流程')
    await screen('notes', '.transcript')
    await click('存档')
    await click('关闭存档')
    await download('导出现场纪要', '.md')
    await click('查看处理流程')
    await click(el('.record-item'))
    await screen('edit', '.transcript-correction')
    await p.getByLabel('校对发言').evaluate((el) => el.setSelectionRange(3, 3))
    await click('从光标拆成两段')
    await screen('split', '.transcript-correction')
    await click('合回一段')
    await click('取消')
    await click('视觉判断')
    for (const summary of await p.locator('.ve-body details summary').all()) await click(summary)
    for (const score of await p.locator('.ve-scores button').all()) await click(score)
    await screen('guide', '.ve-guide')
    await click('开启智能跟随')
    await click('暂停智能跟随')
    await click('关闭视觉判断')
    await click('校对提纲')
    await screen('outline', '.transcript')
    await click('更新画布')
    await el('.transcript').waitFor({ state: 'hidden' })
    await click('更多操作')
    await click('访谈取句')
    await screen('extract', '.iv-picker')
    await click('在画布展示')
    await click('返回导图')
  })
  await flow(
    'shadow',
    '',
    async () => {
      await click('粘贴文字')
      await chooseLocalModels()
      await p.getByLabel('发言原文').fill('我们先看展馆照明。\n本次活动在周末举办。')
      await click('生成画布')
      await see('.app-header')
      await click('无限画布')
      await click('演示选项')
      const [view] = await Promise.all([p.waitForEvent('popup'), click('打开独立投影窗口')])
      try {
        await view.locator('.field-root').waitFor({ timeout: 5000 })
        await openRecords()
        await p.getByLabel('补充发言').fill('活动人数还在核实。回到展馆照明，重点是阅读体验。')
        await click('添加摘录')
        await view.locator('.field-node').filter({ hasText: '阅读体验' }).first().waitFor({ timeout: 4000 })
        await view.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
              ),
            ),
        )
        const [download] = await Promise.all([p.waitForEvent('download'), click(/导出并行核对记录/)])
        const data = await readFile(await download.path(), 'utf8')
        assert.doesNotMatch(data, /展馆照明|阅读体验/)
        const book = JSON.parse(data)
        assert.equal(book.decisions.at(-1).action, 'resume')
        assert.ok(book.trace.some((t) => t.kind === 'paintAck'))
        assert.ok(!book.trace.some((t) => t.kind === 'request'))
        assert.equal(await view.getByRole('button', { name: /导出并行核对/ }).count(), 0)
      } finally {
        await view.close()
      }
    },
    '&engine=shadow',
  )
  await flow(
    'field-v2',
    '',
    async () => {
      await click('粘贴文字')
      await chooseLocalModels()
      await p.getByLabel('发言原文').fill('展馆照明需要调整。\n本次活动在周末举办。')
      await click('生成画布')
      await see('.app-header')
      await click('无限画布')
      await click('演示选项')
      const [view] = await Promise.all([p.waitForEvent('popup'), click('打开独立投影窗口')])
      try {
        await view.setViewportSize({ width: 1920, height: 1080 })
        await view.locator('.field-root').waitFor({ timeout: 5000 })
        await openRecords()
        const change = (value) => p.getByLabel('视觉引擎模式').selectOption(value)
        const add = async (text) => {
          await p.getByLabel('补充发言').fill(text)
          await click('添加摘录')
        }
        await change('preview')
        await add('观看时长从120分钟降到114分钟。')
        await see('.field-delta')
        assert.equal(await view.locator('.field-delta').count(), 0)
        await change('on')
        await view.locator('.field-delta').first().waitFor({ timeout: 4000 })
        await add('更正成116分钟。')
        await view.locator('.field-delta').filter({ hasText: '减少4分钟' }).first().waitFor({ timeout: 4000 })
        assert.doesNotMatch(await view.locator('.field-root').innerText(), /114/)
        if (shots) await view.screenshot({ path: join(shots, 'metric-' + size + '.png') })
        await click('锁定投影')
        await add('撤回上一句。')
        await view.locator('.audience-blackout').waitFor({ timeout: 4000 })
        await view.reload()
        await view.locator('.audience-blackout').waitFor({ timeout: 4000 })
        await click('恢复投影')
        await view.locator('.field-root').waitFor({ timeout: 5000 })
        assert.doesNotMatch(await view.locator('.field-root').innerText(), /114|116/)
        await click('锁定投影')
        for (const s of ['照明', '门票', '海报', '座位', '场地']) await add('正在复核' + s + '安排。')
        assert.doesNotMatch(await view.locator('.field-root').innerText(), /场地/)
        await click('单次上屏')
        await view
          .locator('.field-node')
          .filter({ hasText: '场地' })
          .first()
          .waitFor({ timeout: 5000, state: 'attached' })
        await click('恢复同步')
        if (process.env.UI_TIMING) {
          const samples = []
          for (let i = 1; i <= 30; i++) {
            await p.getByLabel('补充发言').fill('排队时长从200分钟降至' + (200 - i) + '分钟。')
            const start = performance.now()
            await click('添加摘录')
            await view.waitForFunction(
              (text) =>
                [...document.querySelectorAll('.field-delta')].some((e) => {
                  if (e.textContent !== text) return false
                  if (
                    !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
                    !e.getBoundingClientRect().width
                  )
                    return false
                  const r = e.closest('.field-node').getBoundingClientRect()
                  return (
                    r.width > 100 &&
                    r.left >= 0 &&
                    r.top >= 0 &&
                    r.bottom <= innerHeight &&
                    r.right <= innerWidth
                  )
                }),
              '减少' + i + '分钟',
              { timeout: 5000 },
            )
            await view.evaluate(
              () =>
                new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
            )
            samples.push(Math.round(performance.now() - start))
          }
          const p95 = samples.slice().sort((a, b) => a - b)[28]
          console.log(JSON.stringify({ samples, p95 }))
          assert.ok(p95 <= 1500)
        }
        await change('legacy')
        await view.locator('.field-delta').first().waitFor({ state: 'detached', timeout: 4000 })
        assert.doesNotMatch(await view.locator('.field-root').innerText(), /114分钟|116分钟/)
        assert.equal(await view.locator('.engine-review').count(), 0)
        await change('on')
        await see('.engine-review')
      } finally {
        await view.close()
      }
    },
    '&engine=on',
  )
  await flow('exports', 'visuals', async () => {
    await click('更多操作')
    await download(/导出纪要/, '.md')
    await click('更多操作')
    await download(/导出全景图/, '.png')
  })
  await flow('text-tour', '', async () => {
    await click('粘贴文字')
    await chooseLocalModels()
    await p
      .getByLabel('发言原文')
      .fill('社区：整理河岸步道。\n出行：步行、骑行和公交。\n文化：开设流动书屋。')
    await click('无限画布')
    await click('生成画布')
    await see('.infinite-stage')
    await click('播放导览')
    await see('[data-tour]')
    await p.keyboard.press('f')
    await see('.presenting')
    await click('暂停导览')
    await p.keyboard.press('f')
    await el('.presenting').waitFor({ state: 'detached' })
    await see('.infinite-stage')
    await click('继续导览')
    await click('查看全图')
    await see('button[aria-label="播放导览"]')
  })
  await flow('presenter', 'visuals', async () => {
    await click('无限画布')
    await see('.infinite-stage')
    await hitTargets('canvas', '.app-header, .infinite-dock')
    const box = await el('.infinite-space').boundingBox()
    await click('实时转写')
    await see('.live-text')
    assert.deepEqual(await el('.infinite-space').boundingBox(), box)
    await click('要点速览')
    await see('.live-topic')
    await download('导出要点速览', '.txt')
    await click('逐句原文')
    await download('导出逐句原文', '.txt')
    await click('会议纪要')
    await see('.ai-window.report')
    await click('关闭')
    await click('现场记录')
    await click('返回实时转写')
    await hitTargets('reader', '.live-text')
    if (width >= 812) {
      const handle = await el('.transcript-title h2').boundingBox()
      const start = await el('.transcript-window').boundingBox()
      await p.mouse.move(handle.x + 5, handle.y + 5)
      await p.mouse.down()
      await p.mouse.move(5, 5, { steps: 4 })
      await p.mouse.up()
      const moved = await el('.transcript-window').boundingBox()
      assert.ok(moved.x >= 0 && moved.x < start.x - 200)
      assert.deepEqual(await el('.infinite-space').boundingBox(), box)
    }
    await escape()
    await el('.transcript-window').waitFor({ state: 'hidden' })
    await click('播放导览')
    await see('[data-tour]')
    await click('开始演示')
    await see('.presenting .stage-controls')
    await click('下一话题')
    await p.keyboard.press('Space')
    await see('.stage-controls [aria-label="继续导览"]')
    await btn('下一话题').focus()
    await p.keyboard.press('Space')
    await see('.stage-controls [aria-label="继续导览"]')
    await click('上一话题')
    await click('继续导览')
    await click('收起演示控件')
    await see('.stage-controls[data-open=false]')
    assert.equal(await p.locator('.stage-controls button').count(), 1)
    await click('展开演示控件')
    await click('更多演示工具')
    await screen('full-tools', '.stage-controls')
    await hitTargets('full', '.stage-controls')
    await click('模型设置')
    await see('.current-models')
    await click('关闭')
    await click('实时转写')
    await see('.presenting .live-text')
    await click('更多演示工具')
    await el('.transcript-window').waitFor({ state: 'hidden' })
    await click('模型设置')
    await click('关闭')
    await click('实时转写')
    await click('关闭实时转写')
    await click('退出演示')
    await click('框选切片')
    await click('取消框选')
    await click('思维导图')
    await see('.board .node')
    await p.keyboard.press('t')
    await see('.live-text')
    await p.keyboard.press('t')
    await el('.transcript-window').waitFor({ state: 'hidden' })
  })
  await flow('draft-pause', 'voice', async () => {
    await click('播放试讲')
    await click('补充发言')
    const draft = p.getByLabel('补充发言', { exact: true })
    await draft.fill('待确认的发言')
    const player = el('.voice-demo audio')
    await p.waitForFunction(() => document.querySelector('.voice-demo audio').paused)
    const before = await player.evaluate((a) => a.currentTime)
    await escape()
    await click('两馆对比')
    assert.equal(await draft.inputValue(), '待确认的发言')
    assert.ok(await player.evaluate((a, t) => a.paused && a.currentTime === t, before))
    await draft.fill('')
    await escape()
    await click('两馆对比')
    await p.waitForFunction(() => document.querySelector('.voice-demo audio').currentTime >= 12.8)
    await click('暂停')
  })
  await flow('narrated', 'voice', async () => {
    assert.equal(await p.locator('.transcript').count(), 0)
    await hitTargets('narration', '.app-header, .voice-demo, .infinite-dock')
    assert.equal(await btn('字幕上屏').getAttribute('aria-pressed'), 'false')
    await click('字幕上屏')
    await click('两馆对比')
    await p.locator('.voice-caption').first().waitFor()
    await click('实时转写')
    await see('.live-draft')
    if (width >= 900) {
      await p.waitForFunction(() => {
        const text = document.querySelector('.voice-caption')?.getBoundingClientRect()
        const panel = document.querySelector('.transcript-window').getBoundingClientRect()
        return text && (text.right <= panel.left || text.bottom <= panel.top || text.top >= panel.bottom)
      })
    }
    const player = el('.voice-demo audio')
    const then = await player.evaluate((audio) => audio.currentTime)
    await click('开始演示')
    await see('.presenting')
    assert.equal(await p.locator('.transcript').count(), 0)
    await click('暂停')
    assert.ok(await player.evaluate((audio, then) => audio.paused && audio.currentTime >= then, then))
    await click('播放')
    await click('下一话题')
    await click('上一话题')
    await click('回到全景')
    await click('更多演示工具')
    await click('字幕上屏')
    assert.equal(await btn('字幕上屏').getAttribute('aria-pressed'), 'false')
    await click('更多演示工具')
    await click('退出演示')
    await click('暂停')
    await click('全图')
    await click('重新试讲')
    await click('暂停')
    await click('继续试讲')
    await click('暂停')
  })
  await flow('stage', 'visuals', async () => {
    await click('开始演示')
    await click('下一话题')
    await click('上一话题')
    await click('回到全景')
    if (width > 620)
      for (const topic of ['骑行路线', '到访人数', '出行占比', '现场回声', '全景'])
        await click('切换至' + topic)
    await click('退出演示')
    await click('无限画布')
    // The follow camera intentionally crops off-topic nodes. Inspect all
    // interactive nodes in the overview, and the dock in every other mode.
    await screen('following', '.infinite-tools')
    await click('查看全图')
    await screen('infinite', '.viewport')
    const field = p.locator('.field-node')
    const before = await field.evaluateAll((nodes) => nodes.map((n) => n.dataset.id))
    const anchor = await field.first().elementHandle()
    assert.ok(before.length > 4)
    await click('框选切片')
    await see('.field-instruction')
    const rect = await el('.infinite-space').boundingBox()
    await p.mouse.move(rect.x + rect.width * 0.22, rect.y + rect.height * 0.29)
    await p.mouse.down()
    await p.mouse.move(rect.x + rect.width * 0.72, rect.y + rect.height * 0.62, { steps: 5 })
    await p.mouse.up()
    await el('.field-instruction').waitFor({ state: 'hidden' })
    assert.equal(await btn('查看全图').getAttribute('aria-pressed'), 'false')
    assert.ok(await anchor.evaluate((n) => n.isConnected))
    assert.deepEqual(await field.evaluateAll((nodes) => nodes.map((n) => n.dataset.id)), before)
    if (width >= 1300) {
      const transform = await el('.field-layer').evaluate((e) => e.style.transform)
      await click('更多操作')
      await download(/导出全景图/, '.png')
      assert.equal(await el('.field-layer').evaluate((e) => e.style.transform), transform)
    }
    await click('上一个取景')
    assert.equal(await btn('查看全图').getAttribute('aria-pressed'), 'true')
    await click('跟随发言')
    assert.equal(await btn('跟随发言').getAttribute('aria-pressed'), 'true')
    await click('退出无限画布投影')
    await click('开始演示')
    await click('退出演示')
    await click('演示选项')
    await click('手机遥控')
    await click('启用手机遥控')
    await see('.remote img')
    await screen('remote', '.remote')
    await click('停止遥控')
    await click('关闭')
  })
  await flow('director', 'director', async () => {
    await screen('desk', '.director')
    for (const label of ['开始计时', '暂停计时', '重置计时'])
      await click(p.getByTitle(label, { exact: true }))
    const scene = p.getByLabel('演示场景', { exact: true })
    for (const option of await scene.locator('option').all()) {
      const mode = await option.getAttribute('value')
      await scene.selectOption(mode)
      if (await el('.bs-picker').isVisible()) await click('关闭头脑风暴')
      if (await el('.rl-picker').isVisible()) await click('关闭配对')
    }
    await scene.selectOption('auto')
    await click('演示回放')
    await screen('empty', '.reel')
    await click('关闭回放')
    for (const label of ['上一张候选', '星标当前候选', '下一张候选', '按编号跳转']) await click(label)
    await screen('jump', '.cg')
    await click('关闭总览')
    await click('候选总览')
    await click(el('.cg-star'))
    await p.getByLabel('按画面类型筛选').selectOption({ index: 1 })
    await screen('gallery', '.cg')
    await click(el('.cg-open'))
    for (const mode of ['清透', '手绘', '松烟'])
      await click(p.locator('.dr-mode button').filter({ hasText: mode }).first())
    await click(el('.dr-mode button:last-child'))
    await click('预览蓝晒')
    await click('应用到预览')
    await click(el('.dr-go'))
    await click('下一张候选')
    await click(el('.dr-go'))
    await click('演示回放')
    await see('.reel-stage')
    await click('隐藏署名')
    await p.getByLabel('每屏时长').selectOption({ index: 1 })
    await click('播放回放')
    await click('暂停回放')
    await click(el('.reel-list > div button:nth-child(2)'))
    await click('画面后移')
    await click('画面前移')
    await click('下一帧')
    await click('上一帧')
    await screen('replay', '.reel')
    await download('导出记录', '.json')
    if (process.env.UI_FILM && size === windows[0]) {
      await p.getByLabel('每屏时长').selectOption('3')
      const [film] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), click('导出视频')])
      assert.match(film.suggestedFilename(), /\.(mp4|webm)$/)
      assert.equal(await film.failure(), null)
      if (shots) await film.saveAs(join(shots, film.suggestedFilename()))
      checks++
    }
    await click('选入预览')
    await click('退出工作台')
  })
  await flow('compose', 'director', async () => {
    await click('头脑风暴')
    for (const i of [0, 1, 2]) await click(p.locator('.bs-options input').nth(i))
    await p.getByLabel('便签主题').fill('周末如何出行')
    await click('移除便签 3')
    await screen('brainstorm', '.bs-picker')
    await click(el('.bs-confirm'))
    await see('.dr-monitor .bs-wall')
    await click('编排辩论')
    await el('.rl-picker input').fill('是否开放夜间骑行')
    for (const loc of await p.locator('.rl-picker select').all()) {
      await loc.selectOption(
        await loc.locator('option:enabled:not([value=""])').first().getAttribute('value'),
      )
    }
    await screen('debate', '.rl-picker')
    await click(el('.rl-picker-foot button'))
    await see('.dr-monitor .rl-screen')
  })
  await flow('inbox', 'director', async () => {
    await click('观众投稿')
    await screen('inbox', '.dr-inbox')
    await click('开启扫码投稿')
    await see('.dr-invite img')
    await click('共编便签')
    await screen('wall', '.dr-inbox')
    await click('投稿与投票')
    await screen('polls', '.dr-inbox')
    await click('停止收集')
    await click('收起投稿')
    await click('观众投稿')
    await escape()
    await el('.dr-inbox').waitFor({ state: 'hidden' })
    await click('配对讲者手机')
    await click('启用手机遥控')
    await see('.remote img')
    await click('停止遥控')
    await click('关闭')
    await click('退出工作台')
  })
  await flow('topics', 'visuals', async () => {
    if (!(await btn('讲者工作台').isVisible())) await click('演示选项')
    await click('讲者工作台')
    await click('画布重点')
    await click('普通 · 骑行路线')
    await click('全部还原')
    await click('突出 · 骑行路线')
    await p.getByLabel('骑行路线的别称').fill('单车、骑车')
    await screen('topics', '.topic-panel')
    await click('应用到画布')
    await click('画布重点')
    assert.equal(await btn('突出 · 骑行路线').getAttribute('aria-pressed'), 'true')
    await click('关闭画布重点')
    await click('一键编排')
    if (await btn('重新编排').isVisible()) await click('重新编排')
    await screen('curate', '.director')
    await click('退出精编')
    await click('退出工作台')
  })
  await flow('projection', 'director', async () => {
    const [view] = await Promise.all([p.waitForEvent('popup'), click('独立投影')])
    await view.locator('.audience').waitFor({ timeout: 4000 })
    await p.locator('.dr-connect').filter({ hasText: '投影已连接' }).waitFor()
    await click(el('.director .dr-black'))
    await view.locator('.audience-blackout').waitFor({ timeout: 3000 })
    await click(el('.director .dr-black'))
    await view.locator('.audience-blackout').waitFor({ state: 'hidden', timeout: 3000 })
    assert.equal(await view.locator('.director,.transcript,.app-header').count(), 0)
    await view.close()
    await click('退出工作台')
  })
  await flow('demo', 'demo', async () => {
    await screen('demo', '.app-header')
    await click(el('.doc-title'))
    await screen('document', '.doc-menu')
    await click('重命名访谈')
    await see('.dialog')
    assert.ok(await p.getByLabel('访谈名称').evaluate((el) => el === document.activeElement))
    for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab']) {
      await p.keyboard.press(key)
      assert.ok(
        await p.evaluate(
          () => document.activeElement === document.body || !!document.activeElement.closest('.modal-layer'),
        ),
      )
    }
    const title = '教育、表达和技术之间的联系 · 关于未来的长篇访谈'
    await p.getByLabel('访谈名称').fill(title)
    await click('保存')
    assert.equal(await el('.doc-title').innerText(), title)
    await click(el('.doc-title'))
    await download('导出访谈纪要', '.md')
    await click(el('.doc-title'))
    await click('快捷键与说明')
    await screen('help', '.dialog')
    await click('关闭')
    await click('实时转写')
    await screen('transcript', '.transcript')
    await click(el('.lines .line'))
    if (width >= 800) await click('关闭实时转写')
    await click('暂停回放')
    await click('播放访谈')
    await click('切换播放速度')
    await click('静音')
    await click('暂停回放')
    await click('打开声音')
    await click(p.getByRole('switch', { name: '自动跟随' }))
    await click('添加观点')
    await p.getByLabel('观点内容').fill('让技术服务表达')
    await screen('idea', '.dialog')
    await click('添加到画布')
    await click('视觉与素材')
    await click('本地素材库')
    await click(el('.shelf-grid button'))
    await screen('demo-shelf', '.demo-shelf')
    await click('添加到画布')
    await click(el('.doc-title'))
    await click('恢复示例画布')
    await screen('reset', '.dialog')
    await click('恢复')
    assert.notEqual(await el('.doc-title').innerText(), title)
    for (const style of ['清透', '手绘', '松烟']) {
      await click('视觉与素材')
      await click(p.locator('.looks .look').filter({ hasText: style }))
    }
    await click('视觉与素材')
    await click('体验图表与插画')
    await see('.app-header')
  })
  if (desktop)
    await flow('launcher', 'demo', async () => {
      const open = async (name) => {
        await click('织语菜单')
        await click(p.locator('.studio-launcher button').filter({ hasText: name }))
      }
      for (const [label, selector] of [
        ['本地素材库', '.demo-shelf'],
        ['手机遥控', '.remote'],
        ['用量与费用', '.ai-window'],
        ['快捷键与说明', '.dialog'],
      ]) {
        await open(label)
        await see(selector)
        await click('关闭')
      }
      const [view] = await Promise.all([p.waitForEvent('popup'), open('独立投影窗口')])
      await view.locator('.audience').waitFor({ timeout: 4000 })
      await view.close()
      await open('返回首页')
      await see('.loom-home')
    })
  await flow('materials', 'visuals', async () => {
    await click('视觉与素材')
    await click('本地素材库')
    await click('自动匹配')
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), click('添加本场素材')])
    const buffer = await el('.art-library').screenshot()
    await chooser.setFiles({ name: '步道.png', mimeType: 'image/png', buffer })
    await p.getByLabel('图片说明 1').fill('步道测试')
    await p.getByLabel('匹配关键词 1').fill('步道，步行')
    await p.getByLabel('画风 1').fill('松烟')
    await p.getByLabel('优先位置 1').selectOption({ index: 1 })
    await click('存入本机收藏 1')
    await screen('material-edit', '.art-library')
    await click('移除素材 1')
    await click('保存并应用')
    await el('.image-picker').waitFor({ state: 'hidden' })
  })
  await flow('capture', '', async () => {
    await chooseLocalModels(true)
    await click('开始收音')
    await see('.app-header')
    await p
      .locator('.toast')
      .filter({ hasText: /麦克风权限/ })
      .waitFor()
    await screen('denied', '.app-header')
    await click('返回首页')
    await click('导入录音')
    const upload = async (name, mimeType) => {
      const [input] = await Promise.all([p.waitForEvent('filechooser'), click(el('.loom-drop'))])
      await input.setFiles({ name, mimeType, buffer: Buffer.alloc(44) })
    }
    await upload('讲稿.txt', 'text/plain')
    await p.getByText('请选择音频文件', { exact: true }).waitFor()
    await upload('损坏的录音.wav', 'audio/wav')
    await click('转写并生成')
    await p
      .locator('.toast')
      .filter({ hasText: /无法解码录音/ })
      .waitFor()
    await click('返回首页')
    await see('.loom-home')
  })
  await flow('motion', 'demo', async () => {
    // Exercise the landing art with animation on, after the layout checks.
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await click('视觉与素材')
    const toggle = p.getByRole('switch', { name: '播放动效与 GIF' })
    if ((await toggle.getAttribute('aria-checked')) === 'false') await click(toggle)
    await escape()
    await click('返回首页')
    await see('.app:not(.motion-off) .loom-home')
    await click(/重播织结/)
    for (const style of ['清透', '手绘', '松烟']) {
      await click(style)
      assert.equal(await btn(style).getAttribute('aria-pressed'), 'true')
    }
    for (const mode of ['多人访谈', '观点辩论', '头脑风暴', '个人演讲', '自动编排']) {
      await click(mode)
      assert.equal(await btn(mode).getAttribute('aria-pressed'), 'true')
    }
    await click('用示例试演')
    await see('.director')
    await click('退出工作台')
  })
  await ctx.close()
  console.log(size, 'closed')
}
const cacheDir = await mkdtemp(join(tmpdir(), 'zhiyu-ui-'))
// Use the local service UI on narrow web viewports as well. All endpoints stay intercepted.
const config = {
  configFile: false,
  envFile: false,
  mode: 'desktop',
  define: { 'import.meta.env.DEV': 'true' },
  logLevel: 'error',
  build: { outDir: join(cacheDir, 'site') },
}
let browser, server
try {
  if (shots) await mkdir(shots, { recursive: true })
  await build(config)
  server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } })
  browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
  )
  for (const size of windows) await inspect(browser, server, size)
  console.log({ windows, clicks, checks, targetChecks, failures: errors.length })
  if (errors.length) process.exitCode = 1
} finally {
  // In headless Chrome the last context can disconnect before close()
  // acknowledges the request. Don't keep the preview server alive for it.
  const closeBrowser = async () => {
    if (!browser?.isConnected()) return
    let timer
    try {
      await Promise.race([
        browser.close(),
        new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            if (browser.isConnected()) reject(new Error('Chrome did not disconnect'))
            else resolve()
          }, 10000)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  const closePreview = async () => {
    await server?.close()
    await rm(cacheDir, { recursive: true, force: true })
  }
  await Promise.all([closeBrowser(), closePreview()])
}
