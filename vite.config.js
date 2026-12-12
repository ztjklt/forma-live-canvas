import { defineConfig, loadEnv } from 'vite'
import { WebSocketServer } from 'ws'
import { cover, summarize, services, localWriter, qwenOutline } from './server/providers.js'
import { keyStore,macEntries } from './server/credentials.js'
import { minutes } from './server/minutes.js'
import { illustrate } from './server/illustration.js'
import { attachRemote } from './server/remote.js'
import { localSupport } from './server/local.js'
import { connectSpeech } from './server/speech.js'

function local(req) {
  const host = req.headers.host
  return /^(127\.0\.0\.1|localhost):\d+$/.test(host) && req.headers.origin === 'http://' + host
}
const enabled = (env, p) => ['openai', 'gemini'].includes(p) && services(env)[p]
export default defineConfig(({ mode }) => {
  const base = loadEnv(mode, process.cwd(), ['OPENAI_', 'GEMINI_', 'DEEPSEEK_'])
  return {
    optimizeDeps: { entries: ['index.html'] },
    server: { host: '127.0.0.1', watch: { ignored: ['**/Forma.html'] } },
    plugins: [
      {
        name: 'forma-local-ai',
        async configureServer(server) {
          const vault=keyStore(base,mode==='test'?null:await macEntries())
          await vault.load()
          const {env}=vault
          const status=async()=>({...services(env),deepseek:!!env.DEEPSEEK_API_KEY,credentials:vault.status(),...localSupport(),qwen:!!(await localWriter())})
          server.middlewares.use('/api/forma', async (req, res) => {
            res.setHeader('Content-Type', 'application/json')
            res.setHeader('Cache-Control', 'no-store')
            function reply(status, body) {
              res.statusCode = status
              res.end(JSON.stringify(body))
            }
            if (!local(req) || req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
              return reply(403, { error: '仅限本机访问' })
            if (req.url === '/status')
              return reply(200, await status())
            try {
              let body = ''
              req.setEncoding('utf8')
              for await (const chunk of req) {
                body += chunk
                if (body.length > (req.url==='/minutes'?260000:req.url==='/credentials'?2200:32000)) return reply(413, { error: '内容过长，请分段提交' })
              }
              const input = JSON.parse(body)
              if(!input||typeof input!=='object')return reply(400,{error:'请求格式错误'})
              if(req.url==='/credentials'){
                try{await vault.change(input);return reply(200,await status())}
                catch(e){return reply(400,{error:/^[一-龥]/u.test(e.message)?e.message:'连接失败，请检查网络或重试'})}
              }
              const deep=input.provider==='deepseek'&&['/minutes','/outline','/cover'].includes(req.url)
              if(deep&&!env.DEEPSEEK_API_KEY)return reply(409,{error:'请在 AI 设置中添加 DeepSeek 密钥'})
              if (
                req.url === '/outline' &&
                input.provider === 'qwen' &&
                typeof input.text === 'string' &&
                input.text.length <= 12000 &&
                typeof input.title === 'string' &&
                input.title.length <= 40
              )
                return reply(200, { outline: await qwenOutline(input) })
              if (!deep&&!enabled(env, input.provider)) return reply(409, { error: '请先配置所选服务的密钥' })
              if (typeof input.title !== 'string' || input.title.length > 40)
                return reply(400, { error: '请输入主题' })
              if (req.url === '/outline' && typeof input.text === 'string' && input.text.length <= 12000)
                return reply(200, { outline: await summarize(env, input.provider, input) })
              if(req.url==='/minutes')return reply(200,{report:await minutes(env,input)})
              if (req.url === '/cover') return reply(200, { cover: deep?await illustrate(env,input):await cover(env, input.provider, input) })
              return reply(400, { error: '无法处理该请求' })
            } catch (e) {
              return reply(502, {
                error:
                  /[\u4e00-\u9fa5]/.test(e.message) && !(e instanceof SyntaxError)
                    ? e.message
                    : '生成未完成，请检查网络或重试',
              })
            }
          })
          const wss = new WebSocketServer({ noServer: true, maxPayload: 5100 })
          const remotes = new WebSocketServer({ noServer: true, maxPayload: 16000 })
          server.httpServer.on('close', () => {
            for (const c of remotes.clients) c.terminate()
          })
          server.httpServer.on('upgrade', (req, socket, head) => {
            const url = new URL(req.url, 'http://localhost')
            if (url.pathname === '/api/forma/remote') {
              if (!local(req)) return socket.destroy()
              return remotes.handleUpgrade(req, socket, head, (ws) => attachRemote(ws))
            }
            if (url.pathname !== '/api/forma/listen') return
            const p = url.searchParams.get('provider')
            const supported = localSupport()
            const offline =
              supported.whisper && (p === 'whisper' || (p === 'whisper-speakers' && supported.speakers))
            if (!local(req) || !(enabled(env, p) || offline)) return socket.destroy()
            wss.handleUpgrade(req, socket, head, (ws) => {
              ws.on('error', () => ws.close())
              ws.once('message', (raw, binary) => {
                if (binary || raw.length > 2000) return ws.close()
                connectSpeech(ws, env, p, raw.toString().slice(0, 160))
              })
            })
          })
        },
      },
    ],
  }
})
