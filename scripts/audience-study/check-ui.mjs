import { closeBrowser } from './close-browser.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const temp = await mkdtemp(join(tmpdir(), 'audience-study-'))
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true })
  const errors = []
  page.setDefaultTimeout(5000)
  page.on('pageerror', (error) => {
    errors.push(error.message)
    console.log(error.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  page.on('request', (req) => {
    if (!/^(file|blob|data):/.test(req.url())) errors.push('联网请求')
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const getFile = async (name) => {
    const [download] = await Promise.all([page.waitForEvent('download'), click(name)])
    const path = join(temp, download.suggestedFilename())
    await download.saveAs(path)
    return path
  }
  await page.goto(new URL('../../previews/观众探索盲测包/index.html', import.meta.url).href)
  await click('生成演练任务')
  const out = await getFile('保存主持文件和十四份任务')
  const unzip = spawnSync('unzip', ['-q', out, '-d', temp])
  assert.equal(unzip.status, 0)
  const { readFileSync } = await import('node:fs')
  const host = JSON.parse(readFileSync(join(temp, 'host.json')))
  const first = JSON.parse(readFileSync(join(temp, 'W01.json')))
  assert.equal(host.assignments.length, 12)
  assert.equal(first.trials.length, 2)
  assert.equal(first.trials.filter((t) => t.card).length, 1)
  assert.doesNotMatch(JSON.stringify(first), /"key"|"version"|"assignments"/)
  await click('返回入口')
  await page.locator('input[type=file]').setInputFiles(join(temp, 'W01.json'))
  await click('打开任务')
  await page.getByRole('checkbox').check()
  await click('进入任务')
  for (const trial of first.trials) {
    await click('静看 5 秒')
    await page.locator('textarea').waitFor({ timeout: 8500 })
    await page.locator('textarea').fill('本机自动化，非受试者')
    await click('听 30 秒')
    const viewer = page.frameLocator('iframe')
    await viewer.locator('#world button[data-id=term]').click()
    await viewer.locator('#detail').waitFor()
    assert.equal((await viewer.locator('#contents').innerText()).includes('系统补充'), !!trial.card)
    await viewer.locator('#world button[data-id=shift]').waitFor({ state: 'attached', timeout: 19000 })
    await viewer.locator('#follow').click()
    await viewer.locator('#world button.active[data-id=shift]').waitFor()
    await page.locator('textarea').first().waitFor({ timeout: 18000 })
    for (const area of await page.locator('textarea').all()) await area.fill('自动检查')
    await page.locator('select').selectOption('无法确定')
    await click('保存这一段')
  }
  const answer = JSON.parse(readFileSync(await getFile('保存结果')))
  assert.equal(answer.simulation, true)
  const observations = answer.trials.map((t) => {
    assert.ok(t.openedAt != null && t.returnedAt >= 15000)
    assert.ok(t.foreground && t.staticMs >= 4900 && t.playMs > 29000 && t.playMs < 32000)
    return { staticMs: t.staticMs, playMs: t.playMs, openedAt: t.openedAt, returnedAt: t.returnedAt }
  })
  assert.deepEqual(errors, [])
  const report = {
    simulation: true,
    humanStudy: false,
    device: 'Chrome 390×844 浏览器自动化',
    externalRequests: 0,
    anonymousTasks: 14,
    observations,
  }
  console.log(report)
  writeFileSync(
    new URL('../../output/观众探索验证/离线包浏览器核验.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n',
  )
} finally {
  await closeBrowser(browser, temp)
}
