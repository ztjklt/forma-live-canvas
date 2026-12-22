// Run against local Vite. Only the browser fixture receives the uncertain speaker.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const { origin, hostname } = new URL(process.argv[2] || 'http://127.0.0.1:5173')
assert.ok(['localhost', '127.0.0.1'].includes(hostname))
const browser = await chromium.launch(
  process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' },
)
async function check(name, uncertain, run) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  try {
    ctx.setDefaultTimeout(5000)
    const errors = []
    ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
    await ctx.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
      if (uncertain && url.pathname === '/src/topicRehearsal.js') {
        const response = await route.fetch()
        const src = await response.text()
        const body = src.replace(
          /engineDemo: true,\n\s*records,/,
          "engineDemo: true, records: records.map((r,i)=>i===16?{...r,speakerReview:'uncertain'}:r),",
        )
        assert.notEqual(body, src)
        return route.fulfill({ response, body })
      }
      return route.continue()
    })
    // Inspect every initial/updated frame, including any flash before blackout.
    await ctx.addInitScript(() => {
      window.framesSeen = []
      window.BroadcastChannel = class extends BroadcastChannel {
        constructor(name) {
          super(name)
          this.addEventListener('message', ({ data }) => {
            if (data.type === 'show') window.framesSeen.push(data.data.blackout === true)
          })
        }
      }
    })
    const p = await ctx.newPage()
    const button = (name) => p.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    const connect = async () => {
      const [a] = await Promise.all([ctx.waitForEvent('page'), click('独立投影')])
      await a.waitForFunction(() => window.framesSeen?.length)
      return a
    }
    const black = async (a) => {
      await a.waitForTimeout(180)
      const frames = await a.evaluate(() => window.framesSeen)
      assert.ok(
        frames.length && frames.every(Boolean),
        '出现未授权的公开帧 ' +
          (await a.locator('body').innerText()).match(/120分钟|40分钟|减少80分钟|四十分钟/g),
      )
      await a.locator('.audience-blackout').waitFor()
    }
    const edit = async (beforeSave) => {
      await click('查原话纠错')
      const t = p.locator('.repair-sheet textarea')
      if (await t.count()) await click('换一段')
      await p.getByLabel('查找现场记录', { exact: true }).fill('草图')
      await p.locator('.repair-list button').click()
      assert.match(await t.inputValue(), /三十分钟/)
      await t.fill((await t.inputValue()).replace('三十', '四十'))
      await beforeSave?.()
      await click('保存并核对')
      await p.locator('.repair-delta').waitFor()
    }
    await p.goto(origin + '/?open=engine&engine=on&repair=1')
    await click('讲者工作台')
    await run({ p, button, click, connect, black, edit })
    assert.deepEqual(errors, [])
    console.log('PASS', name)
  } catch (e) {
    console.error('FAIL', name, e.message.slice(0, 360))
    process.exitCode = 1
  } finally {
    await ctx.close()
  }
}
try {
  await check('P1 仅改文字保留未核对署名', true, async ({ p, button, click, connect, edit }) => {
    const a = await connect()
    await edit()
    const publish = button('确认原话上屏')
    if (await publish.isEnabled()) {
      await publish.click()
      await a
        .getByText(/四十分钟/)
        .first()
        .waitFor()
      assert.fail('未确认署名即投出四十分钟')
    }
    await a.locator('.audience-blackout').waitFor()
    await click('退出校对')
    await click('继续核对')
    assert.ok(await publish.isDisabled())
    await click('保留未署名')
    assert.ok(await publish.isEnabled())
    await a.locator('.audience-blackout').waitFor()
    await publish.click()
    await a
      .getByText(/四十分钟/)
      .first()
      .waitFor()
  })
  await check(
    'P1 先保存再连投影、重载、断开重连、确认发送',
    false,
    async ({ click, connect, black, edit }) => {
      await edit()
      await click('退出校对')
      let a = await connect()
      await black(a)
      await a.reload()
      await a.waitForFunction(() => window.framesSeen?.length)
      await black(a)
      await a.close()
      a = await connect()
      await black(a)
      await click('继续核对')
      await click('确认原话上屏')
      await a
        .getByText(/四十分钟/)
        .first()
        .waitFor()
    },
  )
  await check('仅本机预演不授权后续投影', false, async ({ click, connect, black, edit }) => {
    await edit()
    await click('预演修正原话')
    await black(await connect())
  })
  await check('再改时换段后取消不清除上一条待核对', false, async ({ click, button, edit, p }) => {
    await edit()
    await click('再改一下')
    await click('换一段')
    await click('退出校对')
    assert.ok(await button('继续核对').isVisible(), '丢失待核对状态')
  })
  await check('未核对的第17段也不能通过普通候选绕过', true, async ({ p, connect, click, button }) => {
    const a = await connect()

    const go = p.locator('.dr-send .dr-go')
    if ((await go.innerText()).includes('确认上屏')) {
      await go.click()
      await a.waitForTimeout(350)
      assert.doesNotMatch(await a.locator('body').innerText(), /三十分钟/)
    }
    await click('核对原文')
    assert.ok(await button('已核对，保留候选').isDisabled())
  })
  await check('仅保存记录后手动恢复，再次校对取消不发布', false, async ({ p, click, edit, connect }) => {
    const a = await connect()
    await edit()
    await click('仅保存记录')
    await a.locator('.audience-blackout').waitFor()
    await p.locator('.dr-black').click()
    await a.getByText('40分钟', { exact: true }).first().waitFor()
    await click('查原话纠错')
    await p.locator('.repair-sheet textarea').fill('改动未保存')
    await click('取消')
    assert.doesNotMatch(await a.locator('body').innerText(), /改动未保存/)
  })
  await check('撤销已上屏原话后旧帧失效', false, async ({ p, click, edit, connect }) => {
    const a = await connect()
    await edit()
    await click('确认原话上屏')
    await a
      .getByText(/四十分钟/)
      .first()
      .waitFor()
    await click('查看原文')
    await p.locator('.studio').getByRole('button', { name: '取消', exact: true }).click()
    await p.locator('.studio').getByRole('button', { name: '撤销', exact: true }).click()
    await a.locator('.audience-blackout').waitFor()
    await click('恢复投影')
    await a.getByText('30分钟', { exact: true }).first().waitFor()
  })
  await check('修改时断开，重连后恢复键不能越过待核对', false, async ({ p, connect, edit, black, click }) => {
    const a = await connect()
    await edit(async () => {
      await a.close()
      await p.getByText('本机预演', { exact: true }).first().waitFor()
    })
    await click('退出校对')
    const next = await connect()
    await p.keyboard.press('b')
    await black(next)
    await p.locator('.dr-black').click()
    await p.locator('.repair-review').waitFor()
    await black(next)
    await click('仅保存记录')
    await black(next)
    await p.locator('.dr-black').click()
    await next.getByText('40分钟', { exact: true }).first().waitFor()
  })
  await check('连续改字和撤销署名确认都不能跳过核对', true, async ({ p, button, connect, edit, click }) => {
    const a = await connect()
    await edit()
    await click('再改一下')
    const t = p.locator('.repair-sheet textarea')
    await t.fill((await t.inputValue()).replace('四十', '四十五'))
    await click('保存并核对')
    assert.ok(await button('确认原话上屏').isDisabled())
    await click('保留未署名')
    await click('仅保存记录')
    await click('查看原文')
    const studio = p.locator('.studio')
    await studio.getByRole('button', { name: '取消', exact: true }).click()
    await studio.getByRole('button', { name: '撤销', exact: true }).click()
    await a.locator('.audience-blackout').waitFor()
    await click('恢复投影')
    await a.locator('.infinite-stage').waitFor()
    assert.doesNotMatch(await a.locator('body').innerText(), /四十五分钟|45分钟/)
    await click('讲者工作台')
    await click('核对原文')
    assert.ok(await button('已核对，保留候选').isDisabled())
  })
  await check(
    '署名仍待核对时仅保存再手动恢复，不能展示修正数字',
    true,
    async ({ p, click, edit, connect }) => {
      const a = await connect()
      await edit()
      await click('仅保存记录')
      await a.locator('.audience-blackout').waitFor()
      await p.locator('.dr-black').click()
      await a.locator('.infinite-stage').waitFor()
      assert.doesNotMatch(await a.locator('body').innerText(), /四十分钟|40分钟|减少80分钟/)
      await click('核对原文')
      await click('定位原文')
      const studio = p.locator('.studio')
      await studio.getByRole('button', { name: '保留未署名', exact: true }).waitFor()
    },
  )
} finally {
  await browser.close()
}
