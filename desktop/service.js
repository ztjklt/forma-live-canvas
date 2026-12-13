import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createBackend } from '../server/backend.js'

const mime = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
}

// A fixed origin keeps the Mac's IndexedDB and preferences across launches.
// Only the Electron network session knows the in-memory request credential.
export async function serveDesktop(directory, { port = 48376, test = false } = {}) {
  const token = randomBytes(32).toString('hex')
  let host
  const authorize = (req) => req.headers.host === host && req.headers['x-zhiyu-session'] === token
  const http = createServer((req, res) => {
    const error = (code) => {
      res.writeHead(code)
      res.end()
    }
    if (!authorize(req)) return error(403)
    if (req.url.startsWith('/api/forma/')) {
      req.url = req.url.slice('/api/forma'.length)
      return route(req, res)
    }
    const path = req.url.split('?')[0]
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (
      req.method !== 'GET' ||
      (file !== 'index.html' && !/^(art|assets)\/[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(file))
    )
      return error(404)
    const type = mime[extname(file)]
    if (!type) return error(404)
    let data
    try {
      data = readFileSync(join(directory, file))
    } catch {
      return error(404)
    }
    res.setHeader('Content-Type', type)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'none'",
        "script-src 'self' blob:",
        "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:",
        "media-src 'self' data: blob:",
        "img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org",
        "connect-src 'self' ws://" +
          host +
          ' blob: data: https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org',
      ].join('; '),
    )
    if (type === 'audio/mpeg') {
      res.setHeader('Accept-Ranges', 'bytes')
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
      if (range) {
        const start = Number(range[1]),
          end = Math.min(Number(range[2] || data.length - 1), data.length - 1)
        if (start > end) return error(416)
        res.statusCode = 206
        res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + data.length)
        data = data.subarray(start, end + 1)
      }
    }
    res.setHeader('Content-Length', data.length)
    res.end(data)
  })
  const route = await createBackend(http, { lazy: true, authorize, test })
  await new Promise((resolve, reject) => {
    http.once('error', reject)
    http.listen(port, '127.0.0.1', () => {
      host = '127.0.0.1:' + http.address().port
      resolve()
    })
  })
  return {
    url: 'http://' + host + '/',
    token,
    close: () => {
      http.close()
      http.closeAllConnections()
    },
  }
}
