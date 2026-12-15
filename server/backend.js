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
import { privateTurn, topicContext } from './topicEvents.js'
import { architectureTopics, reviewArchitecture } from './architecture.js'
import { relationContext, reviewRelations } from './relationReview.js'
import { keyStore, macEntries, savedProviders } from './credentials.js'
import { minutes } from './minutes.js'
import { illustrate } from './illustration.js'
import { attachRemote } from './remote.js'
import { attachMapRoom, mapMaxPayload } from './mapRoom.js'
import { reviewFormula } from './formulaReview.js'
import { randomUUID } from 'node:crypto'
import { createEnrichment } from './enrichment.js'
import { approvedGlossary } from '../src/engine/enrichment.js'
import { group2, groupProviders } from '../src/modelGroup.js'
import { createGroup2 } from './visualStrategy.js'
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
  ['/architecture', 32000],
  ['/relations', 96 * 1024],
  ['/analyze-topics', 64000],
  ['/formula-review', 1410000],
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
  const mixed = createGroup2(env)
  const grants = new Map(),
    research = createEnrichment()
  function expire(id) {
    const grant = grants.get(id)
    if (grant) clearTimeout(grant.timer)
    grants.delete(id)
    research.revoke(id)
  }
  const status = async () => {
    const credentials = vault.status()
    if (cloud) for (const item of Object.values(credentials)) item.tail = ''
    return {
      ...Object.fromEntries(Object.entries(credentials).map(([id, item]) => [id, item.enabled])),
      modelGroups: [group2],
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
      let bodySize = 0
      const limit = bodyLimits.get(req.url) || 32000
      req.setEncoding('utf8')
      for await (const chunk of req) {
        // The relations contract limits bytes. Existing routes count UTF-16 units.
        bodySize += req.url === '/relations' ? Buffer.byteLength(chunk) : chunk.length
        if (bodySize > limit) return reply(413, { error: '内容过长，请分段提交' })
        body += chunk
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
      if (req.url === '/research-access' || req.url === '/enrichment') {
        const { sessionId, grant, ...body } = input
        if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_:-]{1,100}$/.test(sessionId))
          return reply(400, { error: '场次无效' })
        const access = grants.get(sessionId)
        if (req.url === '/research-access' && input.action === 'enable') {
          if (input.publicEvent !== true || input.approved !== true || grants.size >= 60)
            return reply(403, { error: '请在公开场次确认检索范围' })
          if (input.search === true) {
            await load()
            await vault.unlock('deepseek')
            if (!env.DEEPSEEK_API_KEY) return reply(409, { error: '请先配置 DeepSeek，或只启用开放图片' })
          }
          expire(sessionId)
          const ttl = 2 * 60 * 60 * 1000
          const entry = {
            token: randomUUID(),
            sessionId,
            allowNetwork: true,
            publicEvent: true,
            allowImages: input.images === true,
            discover: input.discover === true,
            allowSearch: input.search === true,
            glossary: approvedGlossary(input.glossary),
            expiresAt: Date.now() + ttl,
            timer: setTimeout(() => expire(sessionId), ttl).unref(),
          }
          grants.set(sessionId, entry)
          return reply(200, { grant: entry.token, expiresAt: entry.expiresAt })
        }
        if (!access || grant !== access.token || access.expiresAt <= Date.now())
          return reply(403, { error: '本场未授权外查或授权已过期' })
        if (req.url === '/research-access') {
          if (input.action !== 'revoke') return reply(400, { error: '无效操作' })
          expire(sessionId)
          return reply(200, { ok: true })
        }
        const controller = new AbortController()
        res.on('close', () => {
          if (!res.writableEnded) controller.abort()
        })
        const result = await research.lookup(
          env,
          { sessionId, ...body },
          { ...access, signal: controller.signal },
        )
        if (grants.get(sessionId) !== access) return reply(403, { error: '授权已撤销' })
        return reply(200, result)
      }
      if (req.url === '/formula-review') {
        if (!['openai', 'gemini'].includes(input.provider) || input.approved !== true)
          return reply(403, { error: '请明确授权本次独立复核' })
        await load()
        await vault.unlock(input.provider)
        if (!enabled(env, input.provider)) return reply(409, { error: '请先配置所选复核服务' })
        return reply(200, await reviewFormula(env, input))
      }
      if (input.provider === group2) {
        const task = req.url.slice(1)
        if (!['architecture', 'relations', 'outline', 'transcript'].includes(task))
          return reply(400, { error: '该任务不使用视觉模型组' })
        const reviewing = task === 'architecture' || task === 'relations'
        if (reviewing && input.approved !== true) return reply(403, { error: '请先开启对应的复核' })
        if (task === 'architecture' && !architectureTopics(input))
          return reply(400, { error: '请提供可公开的话题摘要' })
        if (task === 'relations' && !relationContext(input))
          return reply(400, { error: '请提供公开要点和对应的定稿发言' })
        if (!reviewing && (typeof input.title !== 'string' || input.title.length > (task === 'transcript' ? 11 : 40) ||
            typeof input.text !== 'string' || !input.text.trim() || input.text.length > 12000 ||
            privateTurn(input.text) || privateTurn(input.title) ||
            (input.turns !== undefined && (!Array.isArray(input.turns) || input.turns.some((r) =>
              !r || r.private || r.withdrawn || r.partial || r.draft || r.speakerReview || r.final === false)))))
          return reply(400, { error: '请检查主题、定稿和公开范围' })
        if (task === 'outline' && input.repair && (input.engineVersion !== 2 || !Array.isArray(input.turns)))
          return reply(400, { error: '请提供补提所需的定稿' })
        await load()
        const provider = task === 'relations' ? 'gemini' : task === 'outline' && input.repair ? 'deepseek' : 'openai'
        const credentials = vault.status()
        if (!groupProviders.every((p) => credentials[p]?.enabled))
          return reply(409, { error: '测试模型组-2 需要配置 OpenAI、Gemini 和 DeepSeek' })
        await vault.unlock(provider)
        if (!vault.status()[provider]?.enabled) return reply(409, { error: '无法读取所选服务的密钥' })
        return reply(200, await mixed[task](input))
      }
      if (req.url === '/architecture') {
        if (input.approved !== true) return reply(403, { error: '请先开启结构复核' })
        if (!architectureTopics(input)) return reply(400, { error: '请提供 2 至 72 条可公开的话题摘要' })
        await load()
        await vault.unlock('deepseek')
        if (!vault.status().deepseek?.enabled) return reply(409, { error: '请先配置 DeepSeek' })
        return reply(200, await reviewArchitecture(env, input))
      }
      if (req.url === '/relations') {
        if (input.approved !== true) return reply(403, { error: '请先开启关系复核' })
        if (!relationContext(input)) return reply(400, { error: '请提供可公开的要点和已定稿的对应发言' })
        await load()
        await vault.unlock('deepseek')
        if (!vault.status().deepseek?.enabled) return reply(409, { error: '请先配置 DeepSeek' })
        return reply(200, await reviewRelations(env, input))
      }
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
  const rooms = new WebSocketServer({ noServer: true, maxPayload: mapMaxPayload })
  httpServer.on('close', () => {
    for (const id of grants.keys()) expire(id)
    for (const c of [...remotes.clients, ...wss.clients, ...rooms.clients]) c.terminate()
  })
  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/api/forma/map-room') {
      if (cloud || !allowed(req) || !authorize(req)) return socket.destroy()
      return rooms.handleUpgrade(req, socket, head, (ws) =>
        attachMapRoom(ws, test ? '127.0.0.1' : undefined, {
          restricted: url.searchParams.get('restricted') === '1',
        }),
      )
    }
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
          clauses: url.searchParams.get('clauses') === '1',
        })
      })
    })
  })
  return apiHandler
}
