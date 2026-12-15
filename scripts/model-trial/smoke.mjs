import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { dest } from './fixtures.mjs'
const expanded = process.argv.includes('--expanded')
const chrome = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
try {
  for (const width of [1440, 390, 320]) {
    const p = await chrome.newPage({ viewport: { width, height: width === 1440 ? 925 : 825 }, offline: true })
    const faults = []
    p.on('pageerror', (e) => faults.push(e.name))
    p.on('request', (r) => {
      if (r.url().startsWith('http')) faults.push('remote')
    })
    await p.goto(
      pathToFileURL(expanded ? 'previews/混合模型试跑/选模型.html' : 'previews/模型横评/选模型.html').href,
    )
    const check = async () =>
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    const shot = async (k) => {
      await check()
      await p.screenshot({ path: dest + '/' + (expanded ? '扩展' : '') + k + width + '.jpg', quality: 90 })
    }
    await shot('盲选')
    for (let i = 0; i < 6; i++) {
      await p.locator('#topics button').nth(i).click()
      await check()
      assert.equal(await p.locator('article.card:visible').count(), 5)
      assert(!/Gemini|GPT-|DeepSeek/.test(await p.locator('#cards').innerText()))
      await p.locator('#cards article button').first().click()
      await p.getByText('揭晓本段模型').click()
      assert.match(await p.locator('#cards').innerText(), /GPT-6 Luna/)
      assert.equal(await p.locator('.card.chosen').count(), 1)
    }
    await p.locator('[data-go="results"]').click()
    for (let i = 0; i < 10; i++) {
      await p.selectOption('#case', String(i))
      for (const id of [
        'ds',
        'lite',
        'luna',
        'flash',
        'astra',
        ...(expanded ? ['sol', 'sol0', 'hydrogen', 'neon'] : []),
      ]) {
        await p.selectOption('#model', id)
        await check()
      }
    }
    await p.selectOption('#case', '5')
    await shot('语义')
    await p.locator('[data-go="budget"]').click()
    await shot('费用')
    assert.match(await p.locator('#bars').innerText(), /15\.55/)
    await p.check('#cold')
    assert.match(await p.locator('#bars').innerText(), /22\.70/)
    await p.check('#jan')
    assert.match(await p.locator('#bars').innerText(), /3\.17/)
    await p.fill('#count', '10')
    await p.selectOption('#mins', { label: '60 分钟' })
    await p.selectOption('#choices select >> nth=0', 'astra')
    await check()
    assert.deepEqual(faults, [])
    console.log(width, 'ok')
    await p.close()
  }
} finally {
  await chrome.close()
}
