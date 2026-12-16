import { createServer } from 'node:http'
import { isIPv4 } from 'node:net'
import { randomBytes, randomInt } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { WebSocketServer } from 'ws'
import { lanAddress } from './remote.js'
import { isFormulaTree, linkKey, mapLeaseMs, nodeKey } from './mapProtocol.js'

export const mapMaxPayload = 512 * 1024
const privateIPv4 = (ip) => isIPv4(ip) && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
const isId = (value) => typeof value === 'string' && /^[A-Za-z0-9_:./-]{1,96}$/.test(value)
const plain = (value, max) =>
  typeof value === 'string' &&
  value.length <= max &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
const isText = (value, max) => plain(value, max) && value.trim().length > 0
const hasOnly = (value, fields) =>
  value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).every((k) => fields.has(k))
const resourceText = {
  detail: 700,
  source: 256,
  name: 300,
  fullName: 300,
  example: 300,
  credit: 256,
}
const resourceFields = new Set([
  'icon',
  'href',
  'image',
  'imageSource',
  'licenseUrl',
  ...Object.keys(resourceText),
])
const nodeFields = new Set([
  'id',
  'label',
  'x',
  'y',
  'w',
  'h',
  'core',
  'kind',
  'formula',
  'notation',
  'resources',
  ...resourceFields,
])
const linkFields = new Set(['from', 'to', 'kind', 'label'])
const receiptFields = new Set(['type', 'version'])
const mapFields = new Set(['title', 'focus', 'nodes', 'links'])
function isSource(url) {
  if (!isText(url, 2048) || !/^https:\/\//i.test(url)) return false
  try {
    const ref = new URL(url)
    return ref.protocol === 'https:' && !ref.username && !ref.password
  } catch {
    return false
  }
}
function thumbnail({ image, credit, imageSource }) {
  if (!isText(credit, 256) || !isSource(imageSource) || typeof image !== 'string' || image.length > 164000)
    return false
  const match = /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(image)
  if (!match) return false
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length > 120 * 1024 || bytes.toString('base64') !== match[2]) return false
  if (match[1] === 'png') return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
  if (match[1] === 'jpeg') return bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
  return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP'
}
function validResource(item) {
  return (
    Object.entries(resourceText).every(([key, limit]) => !(key in item) || plain(item[key], limit)) &&
    (!('icon' in item) || ['campus', 'term'].includes(item.icon)) &&
    ['href', 'imageSource', 'licenseUrl'].every((key) => !(key in item) || isSource(item[key])) &&
    (!('image' in item) || thumbnail(item))
  )
}

// A projection must already have passed the presenter's publication checks.
// Fail closed on extra fields instead of forwarding arbitrary editor records.
export function isPublicMap(map) {
  if (
    !hasOnly(map, mapFields) ||
    !plain(map.title, 140) ||
    !Array.isArray(map.nodes) ||
    !map.nodes.length ||
    map.nodes.length > 500 ||
    !Array.isArray(map.links) ||
    map.links.length > 1200
  )
    return false
  const nodes = new Set(),
    links = new Set()
  for (const node of map.nodes) {
    if (!hasOnly(node, nodeFields) || !isId(node.id) || nodes.has(node.id) || !isText(node.label, 240))
      return false
    if (
      ![node.x, node.y, node.w, node.h].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e7) ||
      node.w <= 0 ||
      node.h <= 0
    )
      return false
    if (
      ('core' in node && typeof node.core !== 'boolean') ||
      ('kind' in node && !plain(node.kind, 32)) ||
      ('formula' in node && !plain(node.formula, 512)) ||
      ('notation' in node && (!isText(node.formula, 512) || !isFormulaTree(node.notation))) ||
      !validResource(node)
    )
      return false
    if (
      'resources' in node &&
      (!Array.isArray(node.resources) ||
        node.resources.length > 5 ||
        node.resources.some(
          (item) => !hasOnly(item, resourceFields) || !isText(item.name, 300) || !validResource(item),
        ))
    )
      return false
    nodes.add(node.id)
  }
  if (map.focus !== null && !nodes.has(map.focus)) return false
  for (const link of map.links) {
    if (
      !hasOnly(link, linkFields) ||
      !nodes.has(link.from) ||
      !nodes.has(link.to) ||
      link.from === link.to ||
      ('kind' in link && !plain(link.kind, 32)) ||
      ('label' in link && !plain(link.label, 100)) ||
      links.has(linkKey(link))
    )
      return false
    links.add(linkKey(link))
  }
  return true
}

function edits(before, after, key, idFields) {
  const old = new Map(before.map((item) => [key(item), item]))
  const ids = new Set(after.map(key))
  const remove = [...old.keys()].filter((id) => !ids.has(id))
  const put = []
  const order = [...old.keys()].filter((id) => ids.has(id))
  for (const item of after) {
    const id = key(item)
    const prev = old.get(id)
    if (!prev) {
      put.push(item)
      order.push(id)
      continue
    }
    const changed = Object.keys({ ...prev, ...item }).filter((k) =>
      k === 'resources' || k === 'notation'
        ? JSON.stringify(prev[k]) !== JSON.stringify(item[k])
        : prev[k] !== item[k],
    )
    if (changed.length) {
      const fields = [...idFields, ...changed]
      put.push(Object.fromEntries(fields.map((k) => [k, item[k] ?? null])))
    }
  }
  const result = {}
  if (put.length) result.put = put
  if (remove.length) result.remove = remove
  if (order.some((id, i) => id !== key(after[i]))) result.order = [...ids]
  if (Object.keys(result).length) return result
}
export function mapDelta(before, after, base, version) {
  return {
    type: 'delta',
    base,
    version,
    ...(before.title !== after.title && { title: after.title }),
    ...(before.focus !== after.focus && { focus: after.focus }),
    nodes: edits(before.nodes, after.nodes, nodeKey, ['id']),
    links: edits(before.links, after.links, linkKey, ['from', 'to', 'kind']),
  }
}

const files = new Map([
  ['/', 'mapViewer.html'],
  ['/mapViewer.js', 'mapViewer.js'],
  ['/mapProtocol.js', 'mapProtocol.js'],
  ['/fieldWires.js', '../src/fieldWires.js'],
])
function serve(req, res, origin) {
  const file = files.get(req.url)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src " +
      origin.replace('http:', 'ws:') +
      "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  if (
    !file ||
    req.method !== 'GET' ||
    !privateIPv4(req.socket.remoteAddress) ||
    'http://' + req.headers.host !== origin
  )
    return res.writeHead(404).end()
  try {
    const data = readFileSync(new URL('./' + file, import.meta.url))
    res.setHeader(
      'Content-Type',
      file.endsWith('.html') ? 'text/html;charset=utf-8' : 'text/javascript;charset=utf-8',
    )
    res.end(data)
  } catch {
    res.writeHead(503).end()
  }
}
function parse(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

// This listener is never bound to wildcard or registered with the cloud
// pairing proxy. The guest can join and acknowledge a version, never edit.
export function attachMapRoom(host, address = lanAddress(), options = {}) {
  const send = (msg) => {
    if (host.readyState === 1) host.send(JSON.stringify(msg))
  }
  if (!privateIPv4(address)) {
    send({ error: '请连接与观众相同的局域网后重试' })
    host.close()
    return
  }
  const token = randomBytes(24).toString('base64url')
  const code = options.restricted ? String(randomInt(1000000)).padStart(6, '0') : undefined
  const expiresAt = Date.now() + Math.min(options.durationMs || 7200000, 7200000)
  const capacity = Math.min(options.capacity || 100, 100)
  const lease = Math.min(options.leaseMs || mapLeaseMs, mapLeaseMs)
  const attempts = new Map()
  const members = new Set()
  const audience = new WebSocketServer({ noServer: true, maxPayload: 256 })
  let publishedAt,
    painted = 0,
    lastReceipt = -Infinity
  let map = null,
    version = 0,
    origin,
    closed = false,
    renewal,
    last = Date.now()
  const http = createServer((req, res) => serve(req, res, origin))
  const snapshot = () => ({ type: 'snapshot', version, map, remainingMs: expiresAt - Date.now() })
  const count = () => send({ members: members.size })
  function broadcast(frame) {
    const message = JSON.stringify(frame)
    for (const peer of members) {
      if (peer.bufferedAmount > mapMaxPayload) peer.terminate()
      else if (peer.readyState === 1) peer.send(message)
    }
  }
  function end() {
    if (closed) return
    closed = true
    map = null
    clearTimeout(expiration)
    clearTimeout(renewal)
    clearInterval(ping)
    for (const peer of audience.clients) {
      peer.close(4001, 'ended')
      setTimeout(() => peer.terminate(), 500).unref()
    }
    audience.close()
    http.close()
    http.closeAllConnections()
    if (host.readyState === 1) host.close()
  }
  function expired() {
    if (Date.now() - last >= lease || Date.now() >= expiresAt) end()
    return closed
  }
  function renew() {
    last = Date.now()
    clearTimeout(renewal)
    renewal = setTimeout(end, lease)
  }
  const expiration = setTimeout(end, expiresAt - Date.now())
  const ping = setInterval(
    () => {
      if (expired()) return
      send({ pulse: true })
      broadcast({ type: 'pulse', version })
      for (const peer of members) {
        if (!peer.alive) peer.terminate()
        else if (peer.readyState === 1) {
          peer.alive = false
          peer.ping()
        }
      }
      for (const [ip, entry] of attempts) if (Date.now() >= entry.until) attempts.delete(ip)
    },
    Math.floor(lease / 3),
  )
  host.on('close', end)
  host.on('error', end)
  host.on('message', (raw, binary) => {
    const receivedAt = performance.now()
    if (expired()) return
    if (binary || raw.length > mapMaxPayload) return end()
    const msg = parse(raw)
    if (!msg || msg.type === 'revoke') return end()
    if (msg.type === 'pulse') {
      if (msg.version === version) renew()
      return
    }
    if (!['publish', 'blackout'].includes(msg.type) || !Number.isSafeInteger(msg.version)) return end()
    if (msg.version <= version) return
    renew()
    const previous = map,
      base = version
    version = msg.version
    publishedAt = receivedAt
    map = msg.type === 'publish' && isPublicMap(msg.map) ? msg.map : null
    broadcast(previous && map ? mapDelta(previous, map, base, version) : snapshot())
    if (!map && msg.type === 'publish') send({ error: '公开画布格式不符，已暂停观众显示' })
  })
  http.on('upgrade', (req, socket, head) => {
    if (
      expired() ||
      req.url !== '/read' ||
      !privateIPv4(socket.remoteAddress) ||
      req.headers.origin !== origin ||
      'http://' + req.headers.host !== origin ||
      audience.clients.size >= capacity + 20
    )
      return socket.destroy()
    audience.handleUpgrade(req, socket, head, (peer) => {
      const deadline = setTimeout(() => peer.terminate(), 3500)
      peer.on('error', () => peer.terminate())
      peer.on('close', () => {
        clearTimeout(deadline)
        if (members.delete(peer) && !closed) count()
      })
      peer.once('message', (raw, binary) => {
        const join = !binary && parse(raw)
        if (expired() || join?.type !== 'join' || join.token !== token) return peer.close(4001, 'unavailable')
        if (code) {
          if (!join.code) return peer.close(4002, 'code')
          const ip = socket.remoteAddress
          const entry = attempts.get(ip)
          const counter = entry && Date.now() < entry.until ? entry : { n: 0, until: Date.now() + 30000 }
          if (counter.n >= 5 || join.code !== code) {
            counter.n++
            attempts.set(ip, counter)
            return peer.close(4003, 'invalid')
          }
        }
        if (members.size >= capacity) return peer.close(4004, 'full')
        clearTimeout(deadline)
        peer.alive = true
        peer.on('pong', () => {
          peer.alive = true
        })
        // No ID, browsing history, screen position or client timestamps.
        // Aggregate only the first report for the visible version, <=10/s.
        let budget = 20,
          restart = performance.now() + 1000
        peer.on('message', (bytes, isBinary) => {
          const now = performance.now()
          if (now >= restart) {
            budget = 20
            restart = now + 1000
          }
          if (--budget < 0) return peer.close(4001, 'rate limit')
          const msg = !isBinary && parse(bytes)
          if (msg?.type !== 'paint' || !hasOnly(msg, receiptFields) || !Number.isSafeInteger(msg.version))
            return peer.close(4001, 'read only')
          if (expired() || !map || version !== msg.version || version === painted || now - lastReceipt < 100)
            return
          painted = version
          lastReceipt = now
          send({ paint: { version, ms: Math.round((now - publishedAt) * 10) / 10 } })
        })
        members.add(peer)
        peer.send(JSON.stringify(snapshot()))
        count()
      })
    })
  })
  http.on('error', () => {
    send({ error: '无法开启观众浏览，请检查局域网权限' })
    end()
  })
  http.listen(0, address, () => {
    if (closed) return http.close()
    origin = 'http://' + address + ':' + http.address().port
    renew()
    send({ link: origin + '/#' + token, expiresAt, code, members: 0 })
  })
  return end
}
