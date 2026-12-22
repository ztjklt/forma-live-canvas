// Start Vite locally, then node scripts/check-repair.mjs http://127.0.0.1:5173
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const url = new URL(process.argv[2] || 'http://127.0.0.1:5173')
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname))
const b = await chromium.launch(
  process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
)
try {
  const context = await b.newContext({ viewport: { width: 1366, height: 768 } })
  const errors = []
  context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)))
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url())
    return u.origin === url.origin && !u.pathname.startsWith('/api/') ? route.continue() : route.abort()
  })
  const p = await context.newPage()
  context.setDefaultTimeout(5500)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await p.goto(url.origin + '/?open=engine&engine=on&repair=1')
  await click('讲者工作台')
  const [a] = await Promise.all([context.waitForEvent('page'), click('独立投影')])
  await a.getByText('30分钟', { exact: true }).first().waitFor()
  await click('查原话纠错')
  const input = p.locator('.repair-sheet textarea')
  assert.match(await input.inputValue(), /三十分钟/)
  await click('换一段')
  await p.getByLabel('查找现场记录', { exact: true }).fill('草图')
  await p.locator('.repair-list button').click()
  await click('撤下错误画面')
  await a.waitForFunction(() => document.body.innerText.trim() === '')
  for (const [from, to, delta] of [
    ['三十', '四十', 80],
    ['四十', '四十五', 75],
  ]) {
    await input.fill((await input.inputValue()).replace(from, to))
    await click('保存并核对')
    assert.ok((await p.locator('.repair-metric').innerText()).includes('减少' + delta + '分钟'))
    await p.keyboard.press('Enter')
    await p.waitForTimeout(250)
    assert.equal((await a.locator('body').innerText()).trim(), '')
    if (delta === 80) {
      await click('退出校对')
      await click('退出工作台')
      await click('讲者工作台')
      await click('继续核对')
      assert.equal(await p.locator('.repair-delta ins').innerText(), '四十')
      assert.equal((await a.locator('body').innerText()).trim(), '')
      await click('再改一下')
    }
  }
  await click('确认原话上屏')
  await a
    .getByText(/四十五分钟/)
    .first()
    .waitFor()
  assert.doesNotMatch(await a.locator('body').innerText(), /三十分钟|四十分钟|现场记录|再改一下/)
  await click('查原话纠错')
  assert.match(await input.inputValue(), /四十五分钟/)
  await click('取消')
  assert.deepEqual(errors, [])
  console.log('PASS · 双屏定位、搜索、撤下、两次校对、回车保护、精确上屏、再次定位')
} finally {
  await b.close()
}
