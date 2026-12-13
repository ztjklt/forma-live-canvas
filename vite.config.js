import { defineConfig, loadEnv } from 'vite'
import { createBackend } from './server/backend.js'
export default defineConfig(({ mode }) => {
  const base = loadEnv(mode, process.cwd(), ['OPENAI_', 'GEMINI_', 'DEEPSEEK_', 'DASHSCOPE_'])
  return {
    optimizeDeps: { entries: ['index.html'] },
    server: { host: '127.0.0.1', watch: { ignored: ['**/Forma.html', '**/release/**'] } },
    plugins: [
      {
        name: 'forma-local-ai',
        async configureServer(server) {
          const api = await createBackend(server.httpServer, { base, test: mode === 'test' })
          server.middlewares.use('/api/forma', api)
        },
      },
    ],
  }
})
