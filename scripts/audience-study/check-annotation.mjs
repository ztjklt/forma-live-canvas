import { closeBrowser } from './close-browser.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtemp, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const temp = await mkdtemp(join(tmpdir(), 'audience-rater-'))
try {
  const page = await browser.newPage({ viewport: { width: 1250, height: 920 }, acceptDownloads: true })
  const errors = []
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const download = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(name)])
    const path = join(temp, file.suggestedFilename())
    await file.saveAs(path)
    return path
  }
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (!/^(file|blob|data):/.test(req.url())) errors.push('联网请求')
  })
  await page.goto(new URL('../../previews/观众探索盲测包/index.html', import.meta.url).href)
  await click('生成演练任务')
  const packet = await download('保存主持文件和十四份任务')
  execFileSync('unzip', ['-q', packet, '-d', temp])
  await click('返回入口')
  await page.locator('input[type=file]').setInputFiles(join(temp, 'annotate-A.json'))
  await click('打开任务')
  await page.getByRole('checkbox').check()
  await click('进入任务')
  for (let i = 0; i < 2; i++) {
    await click('从切入点播放')
    await page
      .locator('time')
      .filter({ hasText: /^1[0-9]\./ })
      .waitFor({ timeout: 20000 })
    await click('标记当前时刻')
    await page.locator('textarea').fill('自动检查，非真实标注')
    for (const select of await page.locator('select').all()) await select.selectOption('不清楚')
    await page
      .locator('time')
      .filter({ hasText: /^(29\.9|30\.0)/ })
      .waitFor({ timeout: 27000 })
    await click('保存此项')
    if (await page.locator('output').count()) throw Error(await page.locator('output').innerText())
  }
  const annotations = await download('保存结果')
  await click('返回入口')
  await click('汇总与导出')
  await page.locator('input').first().setInputFiles(join(temp, 'host.json'))
  await page.locator('input').last().setInputFiles(annotations)
  await click('核验文件')
  const report = JSON.parse(await readFile(await download('保存完整汇总'), 'utf8'))
  assert.equal(report.simulation, true)
  assert.equal(report.annotations.length, 1)
  assert.ok(report.issues.includes('答卷未收齐'))
  assert.deepEqual(errors, [])
  console.log('模拟标注双段播放、标记和缺失项汇总通过，未发出网络请求。')
} finally {
  await closeBrowser(browser, temp)
}
