// Explicitly metered, opt-in smoke tests. Only a public term, university name
// and/or a synthetic sample slide can be sent outside this workstation.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { keyStore, macEntries, savedProviders } from '../../server/credentials.js'
import { makeMeter } from '../../server/usage.js'
import { createEnrichment } from '../../server/enrichment.js'
import { reviewFormula } from '../../server/formulaReview.js'
import { jsonResponse } from '../../server/providers.js'
import { chromium } from 'playwright-core'
import katex from 'katex'
import { projectStage } from '../../src/engine/project.js'
import { createShadow } from '../../src/engine/adapters.js'
const [execute, mode, out, term = 'sysu'] = process.argv.slice(2)
if (!['sysu', 'asr'].includes(term)) throw Error('测试词限 sysu 和 asr')
if (execute !== '--perform' || !out || !['image', 'search', 'openai', 'gemini'].includes(mode))
  throw Error('需要 --perform 模式 新目录')
mkdirSync(out)
const sessionId = 'city-trial'
const s = keyStore({}, await macEntries())
await s.load(savedProviders())
if (mode !== 'image') await s.unlock(mode === 'search' ? 'deepseek' : mode)
s.env.meter = makeMeter()
const save = (data) => writeFileSync(join(out, 'response.json'), JSON.stringify(data, null, 2))
if (mode === 'search' || mode === 'image') {
  const result = await createEnrichment({
    timeoutMs: 13000,
    fetchImpl: async (url, init) => {
      const r = await fetch(url, init)
      if (mode === 'search' && r.ok) {
        const data = await r.clone().json()
        console.log(
          Object.keys(data),
          data.results?.map((x) => ({
            url: x.url,
            fields: Object.keys(x),
            rank: x.rerank_score,
            len: x.content?.length,
            official: x.content?.includes('广州、珠海、深圳办学'),
            founded: x.content?.match(/.{0,4}1924.{0,18}/)?.[0],
          })),
        )
      }
      return r
    },
  }).lookup(
    s.env,
    { sessionId, mode, id: term },
    { allowNetwork: true, publicEvent: true, allowSearch: true, allowImages: true },
  )
  save(result)
  console.log(mode, result.status, result.source?.title || result.image?.title)
} else {
  const shadow = createShadow(sessionId)
  const live = {
    id: sessionId,
    title: '公式核对',
    records: [{ text: '综合增益等于（a除以b）除以（c除以d）。' }],
    outline: [],
    sources: {},
    writer: 'excerpt',
  }
  shadow.sync(live.records)
  const original = projectStage(live, shadow)
  const row = original.knowledge.pendingFormulas[0]
  if (!row?.reviewable) throw Error('没有待核公式')
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  })
  let slide
  try {
    const page = await browser.newPage({ viewport: { width: 740, height: 275 } })
    await page.setContent(
      '<main style="font-size:60px;padding-top:40px">' +
        katex.renderToString(String.raw`\text{综合增益}=\frac{\frac{a}{b}}{\frac{c}{d}}`, {
          displayMode: true,
          output: 'mathml',
          trust: false,
        }) +
        '</main>',
    )
    const img = await page.screenshot({ path: join(out, 'slide.png') })
    slide = 'data:image/png;base64,' + img.toString('base64')
  } finally {
    await browser.close()
  }
  const { sourceId, revision } = row.refs[0]
  const response = await reviewFormula(
    s.env,
    { provider: mode, key: row.key, sourceId, revision, slide, slideApproved: true },
    async (...args) => {
      const output = await jsonResponse(...args)
      writeFileSync(join(out, 'reading.json'), JSON.stringify(output, null, 2))
      return output
    },
  )
  const after = projectStage(live, shadow, { formulaReviews: [response] }, original)
  const sample = {
    synthetic: true,
    transcript: live.records[0].text,
    question: row.question,
    response,
    confirmed: after.knowledge.formulas.length,
    pending: after.knowledge.pendingFormulas.length,
  }
  save(sample)
  console.log(sample.confirmed, sample.pending, sample.response.slideFormula)
}
