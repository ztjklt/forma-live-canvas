import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createBackend } from './backend.js'

const domain = process.env.RAILWAY_PUBLIC_DOMAIN
const password = process.env.ZH_ACCESS
if (!domain || !password || password.length < 20) throw Error('Missing Railway domain or access password')
const cloud = { origin: 'https://' + domain, rooms: new Map() }
const digest = (value) => createHash('sha256').update(value).digest()
const cookie = '__Host-zh=' + digest('session:' + password).toString('hex')
const authorize = (req) => req.headers.host === domain && !!req.headers.cookie?.split(/; */).includes(cookie)
const files = new Set(readdirSync('dist', { recursive: true }).map((f) => '/' + f))
const types = {
  js: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  png: 'image/png',
  svg: 'image/svg+xml',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  woff2: 'font/woff2',
  webp: 'image/webp',
}
const login = `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>织语 · 登录</title><style>body{display:grid;place-items:center;background:#f4f6fc;color:#14234b;font:16px system-ui;min-height:95vh}form{background:white;padding:36px;border-radius:24px;box-shadow:0 10px 40px #14234b10}input,button{display:block;box-sizing:border-box;width:100%;margin:16px 0 0;padding:14px;font:inherit;border-radius:10px;border:1px solid #ccd3e1}button{background:#294dd8;color:white;cursor:pointer}</style><form method="post" action="/login"><h2>织语 · VoxWeave</h2><label>访问口令<input type="password" name="password" required autocomplete="current-password"></label><button>进入画布</button></form></html>`
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'same-origin')
  const path = req.url.split('?')[0]
  if (path === '/health') return res.end('ok')
  if (req.headers.host !== domain) return res.writeHead(403).end()
  if (req.method === 'POST' && path === '/login' && req.headers.origin === cloud.origin) {
    let body = ''
    try {
      for await (const part of req) {
        body += part
        if (body.length > 512) return res.writeHead(413).end()
      }
    } catch {
      return res.destroy()
    }
    if (timingSafeEqual(digest(new URLSearchParams(body).get('password') || ''), digest(password)))
      return res
        .writeHead(303, {
          Location: '/',
          'Set-Cookie': cookie + '; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800',
        })
        .end()
    return res
      .writeHead(401, { 'Content-Type': 'text/html;charset=utf-8' })
      .end(login.replace('访问口令', '口令有误，请重试'))
  }
  if (req.method === 'GET' && cloud.rooms.has(path))
    return res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(cloud.rooms.get(path).page)
  if (!authorize(req)) {
    if (path === '/' && req.method === 'GET')
      return res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' }).end(login)
    return res.writeHead(401).end()
  }
  if (req.url.startsWith('/api/forma/')) {
    req.url = req.url.slice('/api/forma'.length)
    return api(req, res).catch(() => res.destroy())
  }
  const file = path === '/' ? '/index.html' : path
  const type = types[file.split('.').pop()]
  if (req.method !== 'GET' || !files.has(file) || typeof type !== 'string') return res.writeHead(404).end()
  res.setHeader('Content-Type', type)
  res.end(readFileSync('dist' + file))
})
server.on('upgrade', (req, socket, head) => {
  if (req.headers.host !== domain) return socket.destroy()
  const match = req.url.match(/^(\/pair\/[a-f0-9]{32}\/)(submit|control)$/)
  if (match && cloud.rooms.has(match[1])) {
    const mobile = { ...req, url: '/' + match[2], headers: req.headers, method: req.method }
    cloud.rooms.get(match[1]).http.emit('upgrade', mobile, socket, head)
  } else if (!/^\/api\/forma\/(remote|contribute|listen)(\?|$)/.test(req.url)) socket.destroy()
})
const base = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => /^(OPENAI|DEEPSEEK|GEMINI|DASHSCOPE)_/.test(key)),
)
const api = await createBackend(server, { base, cloud, authorize })
server.listen(Number(process.env.PORT || 8080), '0.0.0.0')
