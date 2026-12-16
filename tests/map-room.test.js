import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { WebSocket } from 'ws'
import { attachMapRoom, isPublicMap, mapDelta } from '../server/mapRoom.js'
import { connectMap, mapLeaseMs, readMapFrame } from '../server/mapProtocol.js'
import { leaseMs } from '../src/engine/publication.js'

const local = '127.0.0.1'
const node = (id) => ({ id, label: '节点 ' + id, x: 1, y: -2, w: 220, h: 150 })
function example() {
  return {
    title: '演讲',
    focus: 'main',
    nodes: [{ ...node('main'), core: true, formula: 'N / R', detail: '公开解释' }, node('a'), node('b')],
    links: [
      { from: 'main', to: 'a', kind: '条件', label: '依赖' },
      { from: 'a', to: 'b' },
    ],
  }
}
class Host extends EventEmitter {
  messages = []
  readyState = 1
  send(data) {
    const msg = JSON.parse(data)
    this.messages.push(msg)
    this.emit('sent', msg)
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
  sendToRoom(msg) {
    this.emit('message', Buffer.from(JSON.stringify(msg)), false)
  }
  publish(version, map = example()) {
    this.sendToRoom({ type: 'publish', version, map })
  }
}
const next = (target, event) => once(target, event, { signal: AbortSignal.timeout(3000) })
async function room(t, options = {}) {
  const host = new Host()
  const created = next(host, 'sent')
  const dispose = attachMapRoom(host, local, options)
  t.after(dispose)
  const [{ link, code, expiresAt }] = await created
  const location = new URL(link)
  const wsUrl = 'ws://' + location.host + '/read'
  function connect(origin = location.origin, path = wsUrl) {
    const ws = new WebSocket(path, { origin })
    t.after(() => ws.terminate())
    return ws
  }
  async function join(fields = {}, denied = 0) {
    const ws = connect()
    const messages = []
    ws.on('message', (raw) => messages.push(JSON.parse(raw)))
    const response = next(ws, denied ? 'close' : 'message')
    await next(ws, 'open')
    ws.send(JSON.stringify({ type: 'join', token: location.hash.slice(1), ...fields }))
    const [raw] = await response
    if (denied) {
      assert.equal(raw, denied)
      assert.deepEqual(messages, [])
      return
    }
    return { ws, messages, first: JSON.parse(raw) }
  }
  return { host, location, code, connect, join, expiresAt, wsUrl }
}
async function frameAfter(ws, act) {
  const read = next(ws, 'message')
  act()
  return JSON.parse((await read)[0])
}

test('观众入口只在指定私网监听，与遥控、投稿和应用 API 完全分开', async (t) => {
  for (const address of ['0.0.0.0', '::', '::1', '8.8.8.8', '172.33.1.2', '10.1.2.345', 'localhost']) {
    const host = new Host()
    attachMapRoom(host, address)
    assert.ok(host.messages[0].error)
    assert.equal(host.readyState, 3)
  }
  const { host, location, code, expiresAt, connect, wsUrl } = await room(t)
  assert.equal(code, undefined)
  assert.equal(location.hostname, local)
  assert.ok(expiresAt > Date.now() && expiresAt <= Date.now() + 7200000)
  assert.equal(location.search, '')
  assert.match(location.hash, /^#[\w-]{32}$/)
  for (const [path, needle] of [
    ['/', '/mapViewer.js'],
    ['/mapViewer.js', 'connectMap'],
    ['/fieldWires.js', 'routeConnections'],
  ]) {
    const asset = await fetch(location.origin + path)
    assert.equal(asset.status, 200)
    assert.equal(asset.headers.get('cache-control'), 'no-store')
    const body = await asset.text()
    assert.ok(body.includes(needle))
    assert.ok(!body.includes(location.hash.slice(1)))
  }
  const res = await fetch(location.origin + '/mapProtocol.js')
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.ok(!(await res.text()).includes(location.hash.slice(1)))
  for (const path of [
    '/mapRoom.js',
    '/control',
    '/submit',
    '/read',
    '/api/forma/outline',
    '/mapProtocol.js?token=123',
  ]) {
    assert.equal((await fetch(location.origin + path)).status, 404)
  }
  assert.equal((await fetch(location.origin, { method: 'POST' })).status, 404)
  await next(connect('http://localhost'), 'error')
  await next(connect(location.origin, wsUrl.replace('/read', '/control')), 'error')
  assert.equal(host.messages.length, 1)
})

test('公开数据以字段白名单、关联完整性、图片来源和体积约束共同验证', () => {
  const photo = {
    image:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=',
    imageSource: 'https://example.org/campus',
    credit: '摄影者',
  }
  const valid = example()
  const term = { name: 'ASR', icon: 'term', fullName: 'Automatic Speech Recognition' }
  const school = {
    name: '中山大学',
    icon: 'campus',
    licenseUrl: 'https://example.org/license',
    ...photo,
  }
  valid.nodes[0].resources = [term, school]
  valid.nodes.push({
    ...node('a:aa-v.2/t'),
    icon: 'campus',
    source: '来源',
    href: 'https://example.org',
    ...photo,
  })
  assert.ok(isPublicMap(valid))
  const empty = { ...example(), nodes: [], focus: null, links: [] }
  for (const bad of [
    null,
    {},
    empty,
    { ...valid, rows: [] },
    { ...valid, focus: 'missing' },
    { ...valid, links: [...valid.links, ...valid.links] },
    { ...valid, links: [{ from: 'a', to: 'missing' }] },
    { ...valid, links: [{ from: 'a', to: 'a' }] },
    { ...valid, links: [{ from: 'a', to: 'b', note: '私有' }] },
    { ...valid, nodes: [...valid.nodes, valid.nodes[0]] },
  ])
    assert.equal(isPublicMap(bad), false)
  for (const extra of [
    { resources: [term, { ...school, review: '未核准' }] },
    { resources: [term, { ...school, licenseUrl: 'data:text/html,abc' }] },
    { resources: [{ ...school, credit: '' }] },
    { resources: [term, null] },
    { resources: [term, {}] },
    { resources: Array(6).fill(term) },
    { resources: [term, { ...school, resources: [term] }] },
    { speaker: '私有' },
    { sourceId: 'r2' },
    { text: '草稿' },
    { private: false },
    { token: 'x' },
    { transcript: [] },
    { cue: 4 },
    { audio: 'https://example.org/1.m4a' },
    { formulaMath: '<math>' },
    { hidden: true },
    { status: 'confirmed' },
    { label: 'x'.repeat(241) },
    { x: Infinity },
    { h: -1 },
    { y: NaN },
    { w: '200px' },
    { icon: 'other' },
    { href: 'javascript:void(0)' },
    { href: 'http://example.org' },
    { href: 'https://user:pwd@example.org/' },
    { image: photo.image },
    { ...photo, imageSource: 'file:///home/1' },
    { ...photo, image: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { ...photo, image: 'data:image/jpeg;base64,PHN2Zz4=' },
    { ...photo, image: photo.image + 'A'.repeat(164000) },
  ]) {
    const map = example()
    Object.assign(map.nodes[0], extra)
    assert.equal(isPublicMap(map), false, Object.keys(extra).join())
  }
  const after = structuredClone(valid)
  after.nodes[0].x++
  assert.deepEqual(mapDelta(valid, after, 1, 2).nodes.put, [{ id: 'main', x: 2 }])
  after.nodes[0].resources.pop()
  const next = mapDelta(valid, after, 1, 2)
  assert.doesNotMatch(JSON.stringify(next), /中山大学|image|credit/)
  assert.deepEqual(readMapFrame({ version: 1, map: valid }, next).map, after)
})

test('增量只携带变化的字段，重排、换关系、取消焦点和撤回补充均收敛到完整快照', () => {
  const before = example()
  const after = example()
  delete after.nodes[0].detail
  after.nodes[0].x += 1
  after.nodes[1].core = true
  after.nodes.unshift(node('new'))
  after.nodes.pop()
  after.focus = null
  after.links = [
    { from: 'new', to: 'main' },
    { ...before.links[0], label: '修订' },
  ]
  const delta = JSON.parse(JSON.stringify(mapDelta(before, after, 1, 3)))
  assert.deepEqual(delta.nodes.remove, ['b'])
  assert.deepEqual(delta.nodes.put[1], { id: 'main', detail: null, x: 2 })
  assert.doesNotMatch(JSON.stringify(delta), /公开解释|N \/ R|节点 a/)
  const current = readMapFrame(null, { type: 'snapshot', version: 1, map: before })
  const applied = readMapFrame(current, delta)
  assert.deepEqual(applied, { version: 3, map: after })
  assert.deepEqual(before, example())
  assert.equal(readMapFrame(applied, delta), null)
  assert.throws(() => readMapFrame(null, delta))
  assert.throws(() => readMapFrame(current, { ...delta, base: 2 }))
  assert.throws(() => readMapFrame(current, { type: 'pulse', version: 3 }))
  assert.equal(readMapFrame(applied, { type: 'pulse', version: 3 }), applied)
  const black = readMapFrame(applied, { type: 'snapshot', version: 4, map: null })
  assert.equal(readMapFrame(black, { type: 'snapshot', version: 2, map: before }), null)
  assert.throws(() => readMapFrame(black, { ...delta, base: 4, version: 5 }))
})

test('口令与二维码分离，错误凭证不泄漏快照，成功加入后任何写入都不能转给讲者', async (t) => {
  const { host, join, code, location } = await room(t, { restricted: true })
  assert.match(code, /^\d{6}$/)
  assert.equal(location.search, '')
  host.publish(1)
  await join({ token: 'not-a-token', code }, 4001)
  await join({ type: 'focus', id: 'a', code }, 4001)
  await join({}, 4002)
  await join({ code: 'invalid' }, 4003)
  const { ws, first } = await join({ code })
  assert.equal(first.version, 1)
  assert.deepEqual(first.map, example())
  assert.deepEqual(Object.keys(first).sort(), ['map', 'remainingMs', 'type', 'version'])
  assert.equal(host.messages.at(-1).members, 1)
  const closed = next(ws, 'close')
  ws.send(JSON.stringify({ command: 'focus', id: 'a' }))
  assert.equal((await closed)[0], 4001)
  const writer = await join({ code })
  const oversized = next(writer.ws, 'close')
  writer.ws.send(JSON.stringify({ type: 'publish', version: 99, map: example() }))
  assert.equal((await oversized)[0], 1009)
  assert.ok(host.messages.every((m) => !m.command && !m.map && !m.idea))
  for (let i = 0; i < 4; i++) await join({ code: 'invalid' }, 4003)
  await join({ code }, 4003)
})

test('满员后拒绝额外连接，更新走增量，黑屏、断线重连和晚到旧帧不恢复已撤回内容', async (t) => {
  const { host, join } = await room(t, { capacity: 2 })
  const first = await join()
  assert.equal(first.first.map, null)
  const snapshot = await frameAfter(first.ws, () => host.publish(1))
  assert.equal(snapshot.type, 'snapshot')
  assert.deepEqual(snapshot.map, example())
  const second = await join()
  await join({}, 4004)
  const changed = { ...example(), focus: 'a' }
  const delta = await frameAfter(first.ws, () => host.publish(2, changed))
  assert.deepEqual(delta, { type: 'delta', base: 1, version: 2, focus: 'a' })
  const black = await frameAfter(first.ws, () => host.sendToRoom({ type: 'blackout', version: 3 }))
  assert.equal(black.map, null)
  const disconnected = next(second.ws, 'close')
  second.ws.close()
  await disconnected
  host.publish(2)
  host.publish(3)
  const late = await join()
  assert.equal(late.first.version, 3)
  assert.equal(late.first.map, null)
  const restored = await frameAfter(first.ws, () => host.publish(4, changed))
  assert.equal(restored.type, 'snapshot')
  assert.deepEqual(restored.map, changed)
  const blocked = await frameAfter(first.ws, () => host.publish(5, { ...changed, review: '私有' }))
  assert.equal(blocked.map, null)
  assert.ok(host.messages.at(-1).error)
  assert.doesNotMatch(JSON.stringify(first.messages), /私有/)
  const done = Promise.all([next(first.ws, 'close'), next(late.ws, 'close')])
  host.sendToRoom({ type: 'revoke' })
  assert.deepEqual(
    (await done).map(([code]) => code),
    [4001, 4001],
  )
})

test('过期和讲者失联结束房间，旧版本心跳不能延长权限', async (t) => {
  for (const opts of [{ leaseMs: 420 }, { durationMs: 420 }]) {
    const { host, join } = await room(t, opts)
    host.publish(2)
    host.on('sent', (msg) => {
      if (msg.pulse) host.sendToRoom({ type: 'pulse', version: 1 })
    })
    const { ws } = await join()
    assert.equal((await next(ws, 'close'))[0], 4001)
    assert.equal(host.readyState, 3)
  }
  const { host, join } = await room(t)
  const { ws } = await join()
  const closed = next(ws, 'close')
  host.close()
  assert.equal((await closed)[0], 4001)
})

test('同版只计一次首绘，黑屏、过时和伪造的回执不能传给讲者', async (t) => {
  const { host, join } = await room(t)
  host.publish(1)
  const a = await join()
  const b = await join()
  const receipt = (ws, version, extra = {}) => ws.send(JSON.stringify({ type: 'paint', version, ...extra }))
  receipt(a.ws, 0)
  receipt(a.ws, 2)
  const first = next(host, 'sent')
  receipt(a.ws, 1)
  const [{ paint }] = await first
  assert.deepEqual(Object.keys(paint).sort(), ['ms', 'version'])
  assert.ok(paint.ms >= 0 && paint.version === 1)
  receipt(a.ws, 1)
  receipt(b.ws, 1)
  await frameAfter(a.ws, () => host.sendToRoom({ type: 'blackout', version: 2 }))
  receipt(a.ws, 2)
  await frameAfter(a.ws, () => host.publish(3))
  receipt(a.ws, 1)
  const bad = next(b.ws, 'close')
  receipt(b.ws, 3, { name: '匿名', ms: 1 })
  assert.equal((await bad)[0], 4001)
  const barrier = next(a.ws, 'close')
  for (let i = 0; i < 25; i++) receipt(a.ws, 1)
  assert.equal((await barrier)[0], 4001)
  assert.equal(host.messages.filter((m) => m.paint).length, 1)
  assert.doesNotMatch(JSON.stringify(host.messages), /匿名/)
})

test('真实连接通过客户端提交口令，断线即时清空，重连先取最新合法版本', async (t) => {
  const { host, location, code } = await room(t, { restricted: true })
  const page = new EventTarget()
  page.location = location
  const sockets = []
  page.WebSocket = class extends WebSocket {
    constructor(url) {
      super(url, { origin: location.origin })
      sockets.push(this)
    }
  }
  const maps = [],
    statuses = []
  const events = new EventEmitter()
  host.publish(1)
  const ready = next(events, 'live')
  const painted = next(events, 'painted')
  host.on('sent', (msg) => {
    if (msg.paint) events.emit('painted', msg.paint)
  })
  let attempt = 0
  const stop = connectMap(
    {
      onMap: (map, version, acknowledge) => {
        maps.push({ map, version })
        if (!map) assert.equal(acknowledge, undefined)
        acknowledge?.()
        acknowledge?.()
      },
      onStatus: (status) => {
        statuses.push(status)
        events.emit(status)
      },
      onCode: (submit) => submit(attempt++ ? code : 'wrong'),
    },
    page,
  )
  t.after(stop)
  await ready
  assert.equal((await painted)[0].version, 1)
  assert.deepEqual(statuses, ['connecting', 'code', 'connecting', 'invalid', 'connecting', 'live'])
  assert.deepEqual(maps.at(-1), { map: example(), version: 1 })
  const off = next(events, 'offline')
  sockets.at(-1).terminate()
  await off
  assert.equal(maps.at(-1).map, null)
  host.sendToRoom({ type: 'blackout', version: 2 })
  await next(events, 'blackout')
  assert.deepEqual(maps.at(-1), { map: null, version: 2 })
  const ended = next(events, 'ended')
  host.sendToRoom({ type: 'revoke' })
  await ended
  assert.equal(attempt, 2)
})

test('浏览器假时钟下超时隐藏、丢包重取快照、旧 socket 回调和黑屏前旧版不能恢复内容', (t) => {
  assert.equal(mapLeaseMs, leaseMs)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 500 })
  const sockets = [],
    states = [],
    maps = []
  const page = new EventTarget()
  page.location = { hash: '#' + 'a'.repeat(32), host: '127.0.0.1' }
  page.WebSocket = class {
    constructor() {
      sockets.push(this)
    }
    send() {}
    close() {}
    receive(value) {
      this.onmessage({ data: JSON.stringify(value) })
    }
  }
  const stop = connectMap({ onStatus: (s) => states.push(s), onMap: (m) => maps.push(m) }, page)
  t.after(stop)
  const frame = (version, map = example()) => ({ type: 'snapshot', version, map, remainingMs: 60000 })
  sockets[0].receive(frame(3))
  t.mock.timers.tick(mapLeaseMs - 1)
  assert.equal(states.at(-1), 'live')
  sockets[0].receive({ type: 'pulse', version: 2 })
  t.mock.timers.tick(1)
  assert.equal(states.at(-1), 'offline')
  assert.equal(maps.at(-1), null)
  t.mock.timers.tick(501)
  sockets[0].receive(frame(8))
  sockets[1].receive(frame(2))
  assert.equal(states.at(-1), 'offline')
  t.mock.timers.tick(1001)
  sockets[2].receive(frame(4, null))
  assert.equal(states.at(-1), 'blackout')
  sockets[2].receive(frame(3))
  sockets[2].receive({ type: 'delta', version: 6, base: 5 })
  assert.equal(states.at(-1), 'offline')
  t.mock.timers.tick(501)
  sockets[3].receive(frame(4))
  assert.equal(states.at(-1), 'offline')
  t.mock.timers.tick(1001)
  sockets[4].receive(frame(5))
  assert.equal(states.at(-1), 'live')
  page.dispatchEvent(new Event('pagehide'))
  assert.equal(maps.at(-1), null)
  page.dispatchEvent(new Event('pageshow'))
  sockets[5].receive(frame(5))
  assert.equal(states.at(-1), 'live')
  stop()
  assert.equal(maps.at(-1), null)
})

test('观众只接收有界数学结构，文本之外的链接、标记和属性均被拒绝', () => {
  const map = example()
  const n = map.nodes[0]
  const x = ['mi', 'x'],
    y = ['mi', 'y']
  n.notation = ['mfrac', x, ['mrow', y, ['mo', '+'], ['mn', '1']]]
  assert.equal(isPublicMap(map), true)
  for (const value of [
    '<math>',
    ['img', 'x'],
    ['mfrac', x],
    ['mi', '<a>'],
    ['mo', { href: 'x' }],
    ['mrow', ...Array(110).fill(x)],
  ]) {
    n.notation = value
    assert.equal(isPublicMap(map), false)
  }
  delete n.formula
  n.notation = ['mi', 'x']
  assert.equal(isPublicMap(map), false)
})
