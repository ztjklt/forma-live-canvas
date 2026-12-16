import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { prefKey, vendors } from '../src/ai.js'

// This client has no backend. Chromium requests are intercepted before they leave
// the temporary profile, including credentials, status and usage.
async function client() {
  const entry = resolve('tests/virtual-settings.jsx')
  const source = `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {StudioSetup} from '../src/Studio.jsx'
    import '../src/style.css'
    import '../src/polish.css'
    import '../src/ai.css'
    import '../src/ink.css'
    import '../src/inkPanels.css'
    createRoot(document.querySelector('main')).render(
      <div className="app is-ink">
        <StudioSetup close={() => {}} enter={(data) => window.canvas = data} />
      </div>
    )
  `
  const { output } = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    mode: 'desktop',
    plugins: [
      {
        name: 'settings-test',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? source : null),
      },
    ],
    build: { write: false, rollupOptions: { input: entry, output: { inlineDynamicImports: true } } },
  })
  return {
    js: output.find((item) => item.type === 'chunk').code,
    css: output.find((item) => item.fileName.endsWith('.css')).source,
  }
}

const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  '模型设置浮窗区分本次与默认，切换服务和关闭浮窗后保留创建草稿',
  {
    skip: !existsSync(executablePath) && 'Set CHROME_BIN to run Chromium interactions',
    timeout: 30000,
  },
  async (t) => {
    const { js, css } = await client()
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    const errors = []
    const actions = []
    const providers = {
      whisper: true,
      speakers: true,
      deepseek: true,
      openai: true,
      gemini: false,
      aliyun: false,
    }
    const status = () => ({
      ...providers,
      credentials: Object.fromEntries(
        Object.keys(vendors).map((id) => [
          id,
          {
            enabled: providers[id],
            canPersist: false,
            source: providers[id] ? 'memory' : 'none',
          },
        ]),
      ),
    })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => {
      const { pathname } = new URL(r.request().url())
      if (pathname === '/')
        return r.fulfill({
          contentType: 'text/html',
          body: '<style>' + css + '</style><main></main><script type=module src="/client.js"></script>',
        })
      if (pathname === '/client.js') return r.fulfill({ contentType: 'text/javascript', body: js })
      if (pathname === '/api/forma/status') return r.fulfill({ json: status() })
      if (pathname === '/api/forma/credentials') {
        const { action, provider } = r.request().postDataJSON()
        actions.push([action, provider])
        if (action !== 'test') providers[provider] = action === 'save'
        return r.fulfill({ json: status() })
      }
      if (pathname === '/api/forma/usage') return r.fulfill({ status: 503, json: { error: '测试离线' } })
      if (pathname.startsWith('/api/')) errors.push(pathname)
      return r.abort()
    })
    await page.addInitScript(() => {
      window.zhiyu = { desktop: true }
    })
    await page.goto('http://127.0.0.1:8201/')
    const button = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    const selection = (name) => page.getByRole('combobox', { name, exact: true })
    const prefs = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), prefKey)
    const checkWidth = async () => {
      const overflow = await page
        .locator('.ai-window, .ai-tabs, .ai-scroll')
        .evaluateAll((els) =>
          els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
        )
      assert.deepEqual(overflow, [])
    }
    await page.getByPlaceholder('选填，默认为现场试讲').fill('河岸步道')
    await page.getByPlaceholder('一句想讨论的问题（选填）').fill('谁来维护')
    await page.getByPlaceholder('人名、公司名、英文缩写（选填）').fill('书展')
    await click('模型设置')
    await selection('输入方式').selectOption('whisper')
    await selection('观点整理').selectOption('excerpt')
    assert.equal(await prefs(), null)
    await click('恢复默认')
    assert.equal(await selection('观点整理').inputValue(), 'deepseek')
    await selection('输入方式').selectOption('whisper')
    await selection('观点整理').selectOption('excerpt')
    await click('默认模型')
    await selection('实时导图').selectOption('openai')
    await selection('按需配图').selectOption('local')
    await selection('会议纪要').selectOption('gemini')
    await checkWidth()
    await page.setViewportSize({ width: 320, height: 568 })
    await checkWidth()
    await click('会议纪要 · 管理 Gemini 密钥')
    await checkWidth()
    await page.getByLabel('Gemini API Key').fill('mock-value')
    await click('测试连接')
    await click('保存密钥')
    await click('替换密钥')
    await click('取消')
    await click('用量与费用')
    await page.getByText('暂时无法读取本机用量').waitFor()
    await checkWidth()
    await click('本次使用')
    await checkWidth()
    assert.equal(await selection('观点整理').inputValue(), 'openai')
    assert.equal(await selection('输入方式').inputValue(), 'whisper')
    await selection('观点整理').selectOption('gemini')
    await page.keyboard.press('Escape')
    await page.locator('.ai-window').waitFor({ state: 'hidden' })
    assert.equal(await button('模型设置').evaluate((node) => document.activeElement === node), true)
    await click('创建画布')
    const canvas = await page.evaluate(() => window.canvas)
    assert.equal(canvas.title, '河岸步道')
    assert.equal(canvas.subtitle, '谁来维护')
    assert.equal(canvas.hints, '书展')
    assert.equal(canvas.writer, 'gemini')
    assert.equal(canvas.speech, 'whisper')
    assert.deepEqual(await prefs(), { writer: 'openai', art: 'local', minutes: 'gemini' })
    assert.deepEqual(actions, [
      ['test', 'gemini'],
      ['save', 'gemini'],
    ])
    assert.deepEqual(errors, [])
  },
)
