import { readFixture } from './archive.js'
import { WebSocketServer } from 'ws'
import {
  fromTranscript,
  cover,
  summarize,
  liveDeepOutline,
  analyzeTopics,
  assetImage,
  reviewAsset,
  services,
  localWriter,
  qwenOutline,
} from './providers.js'
import { topicContext } from './topicEvents.js'
import { keyStore, macEntries, savedProviders } from './credentials.js'
import { minutes } from './minutes.js'
import { illustrate } from './illustration.js'
import { attachRemote } from './remote.js'
import { localSupport } from './local.js'
import { connectSpeech } from './speech.js'
import { makeMeter } from './usage.js'

function local(req) {
  const host = req.headers.host
  return /^(127\.0\.0\.1|localhost):\d+$/.test(host) && req.headers.origin === 'http://' + host
}
const enabled = (env, p) => ['openai', 'gemini'].includes(p) && services(env)[p]
const bodyLimits = new Map([
  ['/minutes', 260000],
  ['/credentials', 2200],
  ['/outline', 64000],
  ['/analyze-topics', 64000],
  ['/asset-review', Math.ceil((1024 * 1024) / 3) * 4 + 512],
])
// Share the same API, speech and projection handlers across Vite and the packaged app.
export async function createBackend(
  httpServer,
  { base = {}, test = false, lazy = false, cloud, authorize = () => true } = {},
) {
  const allowed = cloud ? (req) => req.headers.origin === cloud.origin : local
  const vault = keyStore(base, test ? null : await macEntries())
  let loading
  function load() {
    return (loading ??= vault.load(lazy && !test ? savedProviders() : null))
  }
  if (!lazy) await load()
  const { env } = vault
  env.meter = makeMeter(test ? null : undefined)
  const status = async () => {
    const credentials = vault.status()
    if (cloud) for (const item of Object.values(credentials)) item.tail = ''
    return {
      ...Object.fromEntries(Object.entries(credentials).map(([id, item]) => [id, item.enabled])),
      credentials,
      ...localSupport(),
      qwen: !!(await localWriter()),
    }
  }
  async function apiHandler(req, res) {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    function reply(status, body) {
      res.statusCode = status
      res.end(JSON.stringify(body))
    }
    if (
      !allowed(req) ||
      !authorize(req) ||
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json'
    )
      return reply(403, { error: '仅限本机访问' })

    if (req.url === '/usage') return reply(200, env.meter.report())
    if (req.url === '/local') return reply(200, localSupport())
    try {
      if (req.url === '/status') {
        await load()
        return reply(200, await status())
      }
      let body = ''
      const limit = bodyLimits.get(req.url) || 32000
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > limit) return reply(413, { error: '内容过长，请分段提交' })
      }
      const input = JSON.parse(body)
      if (!input || typeof input !== 'object') return reply(400, { error: '请求格式错误' })
      if (
        cloud &&
        (req.url === '/listening' ||
          input.provider === 'qwen' ||
          (req.url === '/credentials' && (input.action !== 'test' || input.secret)))
      )
        return reply(403, { error: '云端密钥由 Railway 管理，本机功能请在桌面端使用' })
      if (req.url === '/listening') return await readFixture(input, res, reply)
      if (req.url === '/analyze-topics' || req.url === '/asset-review') {
        const analysis = req.url === '/analyze-topics'
        const provider = analysis ? 'deepseek' : 'gemini'
        if (input.provider !== provider) return reply(400, { error: '服务选择与任务不匹配' })
        const data = analysis ? topicContext(input) : assetImage(input.image)
        if (!data)
          return reply(400, {
            error: analysis
              ? '请检查话题编号和原文，最多 80 个话题、300 段定稿发言，共 12000 字'
              : '请选择 1 MB 以内的 PNG、JPEG 或 WebP 图片',
          })
        await load()
        await vault.unlock(provider)
        if (!vault.status()[provider]?.enabled) return reply(409, { error: '请先配置所选服务的密钥' })
        return reply(200, analysis ? await analyzeTopics(env, data) : await reviewAsset(env, data))
      }
      if (req.url === '/outline' && input.provider === 'qwen') {
        if (
          typeof input.text !== 'string' ||
          input.text.length > 12000 ||
          typeof input.title !== 'string' ||
          input.title.length > 40
        )
          return reply(400, { error: '请检查主题和原文长度' })
        return reply(200, { outline: await qwenOutline(input) })
      }
      await load()
      if (req.url === '/credentials' && input.action === 'test' && !input.secret)
        await vault.unlock(input.provider)
      if (['/transcript', '/outline', '/cover', '/minutes', '/prepare'].includes(req.url)) {
        await vault.unlock(input.provider)
        if (req.url === '/prepare')
          return vault.status()[input.provider]?.enabled
            ? reply(200, { ready: true })
            : reply(409, { error: '请先配置所选服务的密钥' })
      }
      if (req.url === '/credentials') {
        try {
          const checks = await vault.change(input)
          return reply(200, { ...(await status()), checks })
        } catch (e) {
          return reply(400, {
            error: /^[一-龥]/u.test(e.message) ? e.message : '连接失败，请检查网络或重试',
          })
        }
      }
      const deep =
        input.provider === 'deepseek' && ['/minutes', '/outline', '/cover', '/transcript'].includes(req.url)
      if (deep && !env.DEEPSEEK_API_KEY) return reply(409, { error: '请在 AI 设置中添加 DeepSeek 密钥' })
      if (!deep && !enabled(env, input.provider)) return reply(409, { error: '请先配置所选服务的密钥' })
      if (typeof input.title !== 'string' || input.title.length > 40)
        return reply(400, { error: '请输入主题' })
      if (req.url === '/transcript') {
        if (
          typeof input.text !== 'string' ||
          !input.text.trim() ||
          input.text.length > 12000 ||
          input.title.length > 11
        )
          return reply(400, { error: '请提供一段不超过 12000 字的原文' })
        return reply(200, await fromTranscript(env, input))
      }
      if (req.url === '/outline' && typeof input.text === 'string' && input.text.length <= 12000)
        return reply(
          200,
          deep ? await liveDeepOutline(env, input) : { outline: await summarize(env, input.provider, input) },
        )
      if (req.url === '/minutes') return reply(200, { report: await minutes(env, input) })
      if (req.url === '/cover')
        return reply(200, {
          cover: deep ? await illustrate(env, input) : await cover(env, input.provider, input),
        })
      return reply(400, { error: '无法处理该请求' })
    } catch (e) {
      return reply(502, {
        error:
          /[\u4e00-\u9fa5]/.test(e.message) && !(e instanceof SyntaxError)
            ? e.message
            : '生成未完成，请检查网络或重试',
      })
    }
  }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 5100 })
  const remotes = new WebSocketServer({ noServer: true, maxPayload: 16000 })
  httpServer.on('close', () => {
    for (const c of [...remotes.clients, ...wss.clients]) c.terminate()
  })
  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost')
    const contribute = url.pathname === '/api/forma/contribute'
    if (url.pathname === '/api/forma/remote' || contribute) {
      if (!allowed(req) || !authorize(req)) return socket.destroy()
      return remotes.handleUpgrade(req, socket, head, (ws) =>
        attachRemote(ws, test ? '127.0.0.1' : undefined, contribute, cloud),
      )
    }
    if (url.pathname !== '/api/forma/listen') return
    const p = url.searchParams.get('provider')
    const supported = localSupport()
    const offline = supported.whisper && (p === 'whisper' || (p === 'whisper-speakers' && supported.speakers))
    const ali = p === 'aliyun' && !!env.DASHSCOPE_WORKSPACE && !!env.DASHSCOPE_API_KEY
    if (!allowed(req) || !authorize(req) || !(enabled(env, p) || offline || ali)) return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => ws.close())
      ws.once('message', (raw, binary) => {
        if (binary || raw.length > 2000) return ws.close()
        connectSpeech(ws, env, p, raw.toString().slice(0, 160), undefined, {
          preview: url.searchParams.get('live') === '1',
          review: supported.whisper && url.searchParams.get('review') === '1',
        })
      })
    })
  })
  return apiHandler
}
