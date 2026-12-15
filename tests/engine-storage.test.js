import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { snapshotFor, unpackProposals } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { createShadow } from '../src/engine/adapters.js'
import { screenSources } from '../src/engine/project.js'
import { publicStageGraph } from '../src/stageGraph.js'

test('T12/17 · after rollback the current and reopened legacy graphs both suppress withdrawn evidence', () => {
  const data = fixture()
  data.title = '观看时长降到114分钟'
  data.subtitle = '内部材料'
  data.records = [
    { text: '观看时长从120分钟降到114分钟。' },
    { text: '更正成116分钟。' },
    { text: '撤回上一句。' },
    { text: '内部材料', private: true },
    { text: '入口处有服务台。' },
  ]
  data.outline = ['114分钟', '116分钟', '内部材料', '服务台'].map((label) => ({ label, points: [label] }))
  data.sources = { '114分钟': [0], '116分钟': [1], 内部材料: [3], 服务台: [4] }
  const restored = canvasData(data)
  assert.equal(restored.guardSources, true)
  assert.equal(restored.engineV2, undefined)
  const reopened = canvasData(JSON.parse(JSON.stringify(restored)))
  assert.equal(reopened.guardSources, true)
  const s = createShadow(reopened.id)
  s.sync(reopened.records)
  const { fallback } = screenSources(reopened, s.rows)
  const graph = JSON.stringify(publicStageGraph(fallback, false))
  assert.doesNotMatch(graph, /114|116|内部材料/)
  assert.match(graph, /服务台/)
  assert.equal(reopened.records[0].text, data.records[0].text)
  assert.equal(canvasData({ ...reopened, guardSources: undefined }).guardSources, undefined)
})
function fixture() {
  const s = createShadow('test')
  const records = [{ text: '散场时间。' }, { text: '安全离场。' }]
  const outline = [
    { topicId: 't1', label: '散场时间', points: ['散场时间'] },
    { topicId: 't2', label: '安全离场', points: ['安全离场'] },
  ]
  s.sync(records)
  records[0] = { text: '调整散场时间。' }
  s.sync(records)
  records.push({ text: '散场时间是为了安全离场。' })
  s.sync(
    records,
    outline.map(({ topicId: id, label }) => ({ id, label })),
  )
  const data = {
    records,
    title: '试跑',
    id: 'test',
    outline,
    desk: { hideNames: true },
    sources: { 散场时间: [0], 安全离场: [1] },
    artLimit: 2,
    artJobs: [{ key: 'job', theme: 'ink' }],
    corrected: [0],
  }
  const actions = [
    { op: 'reject', id: 'purpose:t1:t2', refs: [{ sourceId: 'r3', revision: 1, start: 0, end: 12 }] },
    { op: 'pin', target: 't2' },
  ]
  const proposals = [{ ref: 'r3', rev: 1, op: 'purpose', from: 't1', to: 't2', quote: records.at(-1).text }]
  data.engineV2 = snapshotFor(data, s, actions, proposals)
  return data
}
test('T17 · restore a revised source and manual decisions, without duplicating transcript or paid grants', () => {
  const source = fixture()
  const data = canvasData({ ...source, title: '改名', id: 'copy' })
  assert.equal(data.artLimit, undefined)
  assert.equal(data.artJobs.length, 1)
  assert.equal(data.desk.hideNames, true)
  assert.equal(data.engineV2.actions.length, 2)
  assert.doesNotMatch(JSON.stringify(data.engineV2), /散场|安全离场|artLimit/)
  const replay = createShadow('copy')
  replay.sync(
    data.records,
    data.outline.map((b) => ({ id: b.topicId, label: b.label })),
    { snapshot: data.engineV2, restoring: true },
  )
  assert.equal(replay.current('r1').revision, 2)
  assert.equal(unpackProposals(data.engineV2, replay.rows)[0].quote, data.records[2].text)
  replay.sync([...data.records, { text: '问答' }])
  assert.equal(replay.current('r4').text, '问答')
})
test('T17 · legacy, unknown schema, broken checksums, invalid ranges, mismatched evidence, name permissions', () => {
  const { engineV2, ...old } = fixture()
  assert.equal(canvasData(old).engineV2, undefined)
  for (const mutate of [
    (s) => s.engineV2.schema++,
    (s) => (s.engineV2.sources[0][0] = 'r2'),
    (s) => (s.engineV2.actions[0].refs[0].end = 500),
    (s) => (s.engineV2.checksum = 'broken'),
    (s) => (s.records[0].text = '新记录'),
    (s) => (s.desk.hideNames = false),
    (s) => (s.engineV2.candidates[0][3] = 1000),
    (s) => s.outline[0].points.reverse().push('补充'),
  ]) {
    const input = structuredClone({ ...old, engineV2 })
    mutate(input)
    const data = canvasData(input)
    assert.equal(data.engineV2, undefined)
    assert.equal(data.needsReview, true)
    assert.equal(data.artLimit, undefined)
    assert.deepEqual(data.records, input.records)
  }
})
const executablePath =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test(
  'T17 · IndexedDB atomic rollback after a failed snapshot write and restoration into an independent copy',
  { skip: !existsSync(executablePath) },
  async () => {
    const code = (
      await build({
        entryPoints: ['src/sessions.js'],
        format: 'iife',
        globalName: 'storageDemo',
        bundle: true,
        write: false,
        define: { 'import.meta.env': '{}' },
      })
    ).outputFiles[0].text
    const browser = await chromium.launch({ executablePath, headless: true })
    try {
      const page = await browser.newPage()
      await page.route('**/*', (r) =>
        r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>storage</title>' }),
      )
      await page.goto('http://127.0.0.1:12004')
      await page.addScriptTag({ content: code })
      const results = await page.evaluate(async (data) => {
        const db = globalThis.storageDemo
        const { engineV2, ...old } = data
        await db.saveSession(old)
        const version = await db.saveVersion(data, '更正后')
        const original = IDBObjectStore.prototype.add
        IDBObjectStore.prototype.add = function (...args) {
          if (this.name === 'snapshots') throw new DOMException('quota', 'QuotaExceededError')
          return original.apply(this, args)
        }
        let failure
        try {
          await db.saveVersion({ ...data, title: '错误覆盖' }, '空间不足')
        } catch (e) {
          failure = e.name
        } finally {
          IDBObjectStore.prototype.add = original
        }
        const base = await db.loadSession(data.id)
        const count = (await db.listVersions(data.id)).length
        const copy = await db.restoreVersion(data.id, version.id)
        await db.saveSession({ ...copy, title: '副本' })
        await db.saveSession({ ...old, id: 'legacy' })
        return {
          failure,
          count,
          title: base.title,
          copy: copy.id !== base.id,
          original: (await db.loadSession(base.id)).title,
          old: (await db.loadSession('legacy')).engineV2,
          charged: copy.artJobs.length,
          permission: copy.artLimit,
          saved: copy.engineV2.actions.length,
        }
      }, fixture())
      assert.deepEqual(results, {
        failure: 'QuotaExceededError',
        count: 1,
        title: '试跑',
        copy: true,
        original: '试跑',
        old: undefined,
        charged: 1,
        permission: undefined,
        saved: 2,
      })
    } finally {
      await browser.close()
    }
  },
)
