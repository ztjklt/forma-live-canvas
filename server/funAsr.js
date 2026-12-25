import { randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'
import { buildAsrContext } from './asrContext.js'

export const liveTurnSilenceMs = 420
const contextMessage = (text) =>
  text ? [{ role: 'user', content: [{ type: 'input_text', text }] }] : []

// Use the Beijing workspace endpoint only. Workspace IDs are a single DNS label.
export function dashHost(id) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/i.test(id))
    throw Error('请填写百炼北京地域的工作空间 ID')
  return id + '.cn-beijing.maas.aliyuncs.com'
}
export function connectFun(env, hints, handlers, Remote = WebSocket) {
  const host = dashHost(env.DASHSCOPE_WORKSPACE)
  const socket = new Remote('wss://' + host + '/api-ws/v1/inference', {
    headers: { Authorization: 'Bearer ' + env.DASHSCOPE_API_KEY },
  })
  const task_id = randomUUID()
  let closed = false,
    last = -1,
    ready = false
  const initial = typeof hints === 'string' ? buildAsrContext({ hints }) : hints || buildAsrContext()
  function command(action, payload) {
    socket.send(JSON.stringify({ header: { action, task_id, streaming: 'duplex' }, payload }))
  }
  socket.on('open', () =>
    command('run-task', {
      task_group: 'audio',
      task: 'asr',
      function: 'recognition',
      model: 'fun-asr-realtime',
      parameters: {
        format: 'pcm',
        sample_rate: 24000,
        // Only the reviewed live path can stitch shorter turns back together.
        max_sentence_silence: handlers.shortTurns ? liveTurnSilenceMs : 680,
        heartbeat: true,
        multi_threshold_mode_enabled: true,
        ...(Object.keys(initial.hotwords || {}).length ? { hotwords: initial.hotwords } : {}),
      },
      input: initial.funContext ? { context: contextMessage(initial.funContext) } : {},
    }),
  )
  socket.on('message', (raw) => {
    if (closed) return
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      return handlers.fail('百炼转写响应格式无效')
    }
    if (data?.header?.task_id !== task_id) return
    const event = data.header.event
    if (event === 'task-started' && !ready) {
      ready = true
      handlers.ready()
    }
    if (event === 'task-failed') handlers.fail('百炼听写失败，请检查北京地域、模型权限和余额')
    if (event === 'task-finished') {
      closed = true
      handlers.finish()
    }
    if (event !== 'result-generated') return
    const sentence = data.payload?.output?.sentence
    if (!sentence || sentence.heartbeat || typeof sentence.text !== 'string') return
    const index = sentence.sentence_id ?? sentence.begin_time
    if (!Number.isFinite(index) || index <= last) return
    const id = 'ali-' + index
    if (sentence.sentence_end) {
      last = index
      handlers.sentence(
        { final: sentence.text.trim(), id, at: (sentence.begin_time || 0) / 1000 },
        sentence.begin_time,
        sentence.end_time,
      )
    } else handlers.send({ partial: sentence.text, id, replace: true })
  })
  socket.on('error', () => handlers.fail('无法连接百炼语音服务，请核对工作空间和密钥'))
  socket.on('close', () => {
    if (!closed) handlers.fail('百炼实时转写已中断，已确认的原文仍保留')
  })
  return {
    // Fun-ASR-Realtime accepts continue-task to update input.context in flight.
    // Instant hotwords are task-level only and stay as declared in run-task.
    setContext(context) {
      if (closed || !ready || socket.readyState !== 1) return
      command('continue-task', { input: { context: contextMessage(context?.funContext) } })
    },
    frame(buf) {
      if (ready && socket.readyState === 1) socket.send(buf)
    },
    finish() {
      if (ready && socket.readyState === 1) command('finish-task', { input: {} })
    },
    close() {
      closed = true
      socket.close()
    },
  }
}
