// A local transport benchmark, not a browser rendering or venue Wi-Fi test.
// Both sockets (presenter and viewers) stay on the loopback interface.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket, WebSocketServer } from 'ws'
import { attachMapRoom, mapMaxPayload } from '../server/mapRoom.js'
import { readMapFrame } from '../server/mapProtocol.js'

const address = '127.0.0.1'
const nodes = Array.from({ length: 48 }, (_, i) => ({
  id: 'n' + i,
  label: '议题 ' + i,
  x: (i % 8) * 260,
  y: Math.floor(i / 8) * 180,
  w: 228,
  h: 136,
  core: i % 8 === 0,
  detail: '这段公开材料用于验证节点更新后，观众接收相同修订号与世界坐标。',
}))
const links = nodes
  .slice(1)
  .map(({ id }, i) => ({ from: nodes[i].id, to: id, kind: 'sequence', label: '递进' }))
function mapAt(version) {
  const index = version % nodes.length,
    active = nodes[index]
  return {
    title: '局域网观众测试',
    focus: active.id,
    nodes: nodes.map((n, i) =>
      i === index ? { ...n, x: n.x + version, label: n.label + ' · ' + version } : n,
    ),
    links,
  }
}
function percentiles(values) {
  const sorted = values.toSorted((a, b) => a - b)
  const at = (q) => Number(sorted[Math.ceil(q * sorted.length) - 1].toFixed(2))
  return { p50: at(0.5), p95: at(0.95), max: at(1) }
}

async function run(size) {
  const gateway = new WebSocketServer({ host: address, port: 0, maxPayload: mapMaxPayload })
  gateway.on('connection', (ws) => attachMapRoom(ws, address))
  await once(gateway, 'listening')
  const publisher = new WebSocket('ws://' + address + ':' + gateway.address().port)
  const peers = new Set()
  const published = new Map(),
    received = new Map()
  const times = [],
    bytes = []
  const problems = []
  let members = 0,
    current = 0,
    pulses = 0,
    firstSnapshotBytes
  const send = (msg) => publisher.send(JSON.stringify(msg))
  function publish(version, map) {
    current = version
    published.set(version, { map, time: performance.now() })
    received.set(version, 0)
    send(map ? { type: 'publish', version, map } : { type: 'blackout', version })
  }
  async function until(condition, what) {
    const deadline = performance.now() + 6000
    do {
      if (problems.length) throw problems[0]
      if (condition()) return
      await wait(3)
    } while (performance.now() < deadline)
    throw new Error(what + '超时')
  }
  try {
    const [event] = await once(publisher, 'message', { signal: AbortSignal.timeout(5000) })
    const url = new URL(JSON.parse(event).link)
    assert.equal(url.hostname, address)
    publisher.on('message', (raw) => {
      const msg = JSON.parse(raw)
      if (msg.pulse) send({ type: 'pulse', version: current })
      if (msg.error) problems.push(new Error(msg.error))
      if (Number.isInteger(msg.members)) members = msg.members
    })
    function join() {
      const peer = new WebSocket('ws://' + url.host + '/read', { origin: url.origin })
      peers.add(peer)
      peer.on('open', () => peer.send(JSON.stringify({ type: 'join', token: url.hash.slice(1) })))
      peer.on('error', (error) => problems.push(error))
      peer.on('close', (code) => {
        peer.reason = code
        peers.delete(peer)
      })
      peer.on('message', (raw) => {
        try {
          const frame = JSON.parse(raw)
          const next = readMapFrame(peer.view, frame)
          if (frame.type === 'pulse') {
            assert.equal(peer.view, next)
            pulses++
            return
          }
          const known = published.get(frame.version)
          const elapsed = performance.now() - (known?.time || 0)
          assert.ok(next)
          if (!peer.view) assert.equal(frame.type, 'snapshot')
          if (frame.version === 0) assert.equal(next.map, null)
          else {
            assert.deepEqual(next.map, known.map)
            received.set(frame.version, received.get(frame.version) + 1)
          }
          if (frame.version === 1) firstSnapshotBytes = raw.length
          if (frame.type === 'delta') {
            times.push(elapsed)
            bytes.push(raw.length)
          }
          peer.view = next
        } catch (error) {
          problems.push(error)
        }
      })
      return peer
    }
    const ready = (v) =>
      members === size && peers.size === size && [...peers].every((p) => p.view?.version === v)
    const start = performance.now()
    for (let i = 0; i < size; i++) join()
    await until(() => ready(0), '首次加入')
    const joinMs = Number((performance.now() - start).toFixed(2))
    if (size === 100) {
      const extra = join()
      await until(() => extra.reason, '满员拦截')
      assert.equal(extra.reason, 4004)
      assert.equal(extra.view, undefined)
    }
    publish(1, mapAt(1))
    await until(() => ready(1), '首张图')
    // Sustained updates in real time, without waiting for acknowledgements.
    for (let v = 2; v <= 31; v++) {
      await wait(100)
      publish(v, mapAt(v))
    }
    await until(() => ready(31), '增量分发')
    for (let v = 1; v <= 31; v++) assert.equal(received.get(v), size, '未完整分发版本 ' + v)
    assert.equal(times.length, size * 30)
    assert.ok(pulses >= size)
    const disconnected = size / 10
    for (const peer of [...peers].slice(0, disconnected)) peer.terminate()
    await until(() => members === size - disconnected, '断线')
    publish(32, null)
    // A stale frame arriving after a blackout may never revive it.
    send({ type: 'publish', version: 31, map: mapAt(31) })
    await until(() => received.get(32) === size - disconnected, '黑屏')
    for (let i = 0; i < disconnected; i++) join()
    await until(() => ready(32), '重连黑屏快照')
    assert.ok([...peers].every((p) => !p.view.map))
    publish(33, mapAt(33))
    await until(() => ready(33), '恢复演讲')
    const active = [...peers]
    send({ type: 'revoke' })
    await until(() => !peers.size, '撤销')
    assert.ok(active.every((p) => p.reason === 4001))
    return {
      viewers: size,
      joinMs,
      firstSnapshotBytes,
      deltaFrames: times.length,
      meanDeltaBytes: Math.round(bytes.reduce((a, b) => a + b, 0) / bytes.length),
      deliveryMs: percentiles(times),
      rejoined: disconnected,
      blackout: received.get(32),
      pulses,
      allRevoked: true,
    }
  } finally {
    for (const peer of peers) peer.terminate()
    publisher.terminate()
    for (const ws of gateway.clients) ws.terminate()
    await new Promise((resolve) => gateway.close(resolve))
  }
}
for (const size of [20, 100]) console.log(JSON.stringify(await run(size)))
