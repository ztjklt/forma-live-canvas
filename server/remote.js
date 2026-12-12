import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { WebSocketServer } from 'ws'

export function lanAddress() {
  return Object.values(networkInterfaces())
    .flat()
    .find(
      (n) =>
        n.family === 'IPv4' && !n.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address),
    )?.address
}
const send = (ws, data) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(data))
}
const parse = (raw) => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}
export function attachRemote(host, address = lanAddress()) {
  if (!address) {
    send(host, { error: '请连接到与手机相同的局域网后重试' })
    host.close()
    return
  }
  const page = readFileSync(new URL('./phone.html', import.meta.url))
  const token = randomBytes(24).toString('base64url')
  let origin,
    view,
    active,
    closed = false
  const http = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    if (req.url !== '/' || req.method !== 'GET' || 'http://' + req.headers.host !== origin) {
      res.writeHead(404)
      res.end()
      return
    }
    res.setHeader('Content-Type', 'text/html;charset=utf-8')
    res.end(page)
  })
  const mobile = new WebSocketServer({ noServer: true, maxPayload: 512 })
  const state = () => send(host, { connected: !!active })
  const dispose = () => {
    if (closed) return
    closed = true
    clearInterval(check)
    for (const ws of mobile.clients) ws.terminate()
    mobile.close()
    http.close()
    http.closeAllConnections()
  }
  let alive = true
  const check = setInterval(() => {
    if (!alive) {
      host.terminate()
      dispose()
      return
    }
    alive = false
    host.ping()
    if (active) {
      if (!active.alive) active.terminate()
      else {
        active.alive = false
        active.ping()
      }
    }
  }, 15000)
  host.on('pong', () => {
    alive = true
  })
  host.on('close', dispose)
  host.on('error', dispose)
  host.on('message', (raw) => {
    const value = parse(raw)
    if (!value || value.type !== 'view' || !Array.isArray(value.items)) return
    view = {
      title: String(value.title).slice(0, 45),
      items: value.items.slice(0, 50).map((i) => ({
        id: String(i?.id).slice(0, 50),
        label: String(i?.label).slice(0, 45),
        branch: !!i?.branch,
      })),
      focus: value.focus,
      demo: !!value.demo,
      playing: !!value.playing,
    }
    send(active, view)
  })
  http.on('upgrade', (req, socket, head) => {
    if (
      req.url !== '/control' ||
      req.headers.origin !== origin ||
      'http://' + req.headers.host !== origin ||
      mobile.clients.size >= 8
    )
      return socket.destroy()
    mobile.handleUpgrade(req, socket, head, (ws) => {
      const deadline = setTimeout(() => ws.terminate(), 3500)
      ws.on('error', () => ws.terminate())
      ws.on('close', () => {
        clearTimeout(deadline)
        if (active === ws) {
          active = null
          state()
        }
      })
      ws.once('message', (raw) => {
        if (raw.toString() !== token || active) {
          ws.close(4001, 'unavailable')
          return
        }
        clearTimeout(deadline)
        active = ws
        ws.alive = true
        state()
        ws.on('pong', () => (ws.alive = true))
        if (view) send(ws, view)
        ws.on('message', (raw) => {
          const cmd = parse(raw)
          if (!cmd || !view || active !== ws) return
          if (['next', 'previous', 'home'].includes(cmd.command) || (cmd.command === 'play' && view.demo))
            send(host, { command: cmd.command })
          if (cmd.command === 'focus' && view.items.some((n) => n.id === cmd.id))
            send(host, { command: 'focus', id: cmd.id })
        })
      })
    })
  })
  http.on('error', () => {
    send(host, { error: '无法开启遥控，请检查局域网权限' })
    host.close()
    dispose()
  })
  http.listen(0, address, () => {
    if (closed) {
      http.close()
      return
    }
    origin = 'http://' + address + ':' + http.address().port
    send(host, { link: origin + '/#' + token })
  })
}
