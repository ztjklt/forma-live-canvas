// 只读本机复盘。逐项固定请求、服务耗时和采纳结果，只试算空闲合并等待。
// 用法见同目录 11-实时理解与画布改进方案.md
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const folder = new URL('../../output/观众探索验证/逐句核验/最终复盘/', import.meta.url)
const read = (file) => readFileSync(new URL(file, folder), 'utf8')
const lines = (file) => read(file).trim().split(/\r?\n/).map((row) => JSON.parse(row))
const events = lines('events.ndjson')
const calls = lines('decisions.ndjson')
const start = events.find((row) => row.event.ready).wall
const finals = events.filter((row) => row.event.final)
const answers = JSON.parse(read('projection.json')).filter((p) => p.kind === 'answer' && p.changed)
const graphs = JSON.parse(read('timeline.json')).map((frame) => frame.graph).filter(Boolean)
const accepted = new Map(answers.map((p) => [p.ref, p]))
assert.equal(finals.length, calls.length)
assert.equal(accepted.size, answers.length)
assert.ok(accepted.has(0))
const end = (row) => Math.round(row.event.to * 1000)
const receive = (row) => row.wall - start
const duration = finals.map((row) => end(row) - Math.round(row.event.at * 1000))
const first = finals[0]
console.log('定稿段数', finals.length, '超过 15 秒', duration.filter((ms) => ms > 15000).length,
  '最长毫秒', Math.max(...duration))
console.log('首段结束、收到定稿、写入、整理耗时（毫秒）',
  end(first), receive(first), accepted.get(0).audioMs, calls[0].ms)
console.log('公开快照里同时标为核心的顶层区块最大数',
  Math.max(...graphs.map((g) => g.branches.filter((b) => b.core === true).length)))
console.log('全程公开连接类型', [...new Set(graphs.flatMap((g) => g.links.map((e) => e.kind)))],
  '最终连接数', graphs.at(-1).links.length)
console.log('以下均从 ASR 估计段尾算到图提交，不含渲染时间。只统计有新增的请求。')
function replay(wait) {
  let busyUntil = 0
  const delays = []
  let firstCommit
  for (const [index, call] of calls.entries()) {
    assert.equal(call.ref, index)
    const row = finals[index]
    busyUntil = Math.max(busyUntil, receive(row) + wait) + call.ms
    const answer = accepted.get(index)
    if (!answer) continue
    assert.equal(row.event.id, answer.id)
    if (wait === 500) assert.equal(busyUntil, answer.audioMs, '回放时钟或输入有变化')
    firstCommit ??= busyUntil
    delays.push(busyUntil - end(row))
  }
  assert.equal(delays.length, answers.length)
  delays.sort((a, b) => a - b)
  const quantile = (p) => delays[Math.ceil(p * delays.length) - 1]
  return { 模式: wait === 500 ? '原回放' : '固定输入试算', 等待毫秒: wait, 首次入图毫秒: firstCommit,
    样本: delays.length, P50毫秒: quantile(0.5), P95毫秒: quantile(0.95), 超过两秒: delays.filter((v) => v > 2000).length }
}
console.table([500, 100, 0].map(replay))
