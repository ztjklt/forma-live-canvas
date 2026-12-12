import { WebSocket } from 'ws'
import { createWorker } from './local.js'
import { recognize } from './providers.js'

// Each frame is 100 ms of 24 kHz mono PCM16. Keep a little pre-roll for plosives.
export function segmenter(push, commit, pause = 6) {
  let leading = [],
    spoken = 0,
    quiet = 0,
    elapsed = 0,
    start = 0
  function finish() {
    if (spoken) commit(start)
    spoken = quiet = 0
    leading = []
  }
  return {
    finish,
    frame(buf) {
      const at = elapsed++ / 10
      let power = 0
      for (let j = 0; j < buf.length; j += 2) power += buf.readInt16LE(j) ** 2
      const voice = Math.sqrt(power / (buf.length / 2)) > 280
      if (!spoken && !voice) {
        leading.push(buf)
        if (leading.length > 3) leading.shift()
        return
      }
      if (!spoken) start = at
      for (const chunk of leading) push(chunk)
      leading = []
      push(buf)
      spoken++
      quiet = voice ? 0 : quiet + 1
      if (quiet >= pause || spoken >= 125) finish()
    },
  }
}

export function transcriptionSettings(hints) {
  const keywords = hints
    .replace(/[<>]/g, ' ')
    .split(/[,，、；;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20)
  return {
    model: 'gpt-live-transcribe',
    languages: ['zh-cn', 'en'],
    delay: 'low',
    prompt: '以普通话为主的中文访谈、辩论或演讲，偶尔出现英文专有名词。使用简体中文。',
    ...(keywords.length ? { keywords } : {}),
  }
}

export function connectSpeech(client, env, provider, hints, Remote = WebSocket) {
  let local
  const offline = provider === 'whisper' || provider === 'whisper-speakers'
  let upstream,
    frames = [],
    pending = 0,
    finishing = false,
    queue = Promise.resolve(),
    done = false
  const send = (data) => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(data))
  }
  const fail = (message) => {
    if (done) return
    done = true
    send({ error: message })
    client.close()
  }
  let timeout = setTimeout(() => fail('语音服务连接超时'), 15000)
  const ready = () => {
    clearTimeout(timeout)
    send({ ready: true })
  }
  const end = () => {
    if (finishing && pending === 0 && !done) {
      done = true
      send({ end: true })
      client.close()
    }
  }
  const result = (text, id, speaker, at) => {
    send({ final: text.trim(), id, speaker, at })
    pending--
    end()
  }
  const tell = (data) => upstream?.readyState === WebSocket.OPEN && upstream.send(JSON.stringify(data))
  const waiting = [],
    results = new Map()
  const flush = () => {
    while (waiting.length && results.has(waiting[0])) {
      const id = waiting.shift()
      result(results.get(id), id)
      results.delete(id)
    }
  }
  if (provider === 'openai') {
    upstream = new Remote('wss://api.openai.com/v1/realtime?intent=transcription', {
      headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY },
    })
    upstream.on('open', () =>
      tell({
        type: 'session.update',
        session: {
          type: 'transcription',
          audio: {
            input: {
              format: { type: 'audio/pcm', rate: 24000 },
              transcription: transcriptionSettings(hints),
              turn_detection: null,
            },
          },
        },
      }),
    )
    upstream.on('message', (raw) => {
      let e
      try {
        e = JSON.parse(raw)
      } catch {
        return fail('语音服务响应无效')
      }
      if (e.type === 'session.updated') ready()
      if (e.type === 'input_audio_buffer.committed') {
        waiting.push(e.item_id)
        flush()
      }
      if (e.type === 'conversation.item.input_audio_transcription.delta')
        send({ partial: e.delta, id: e.item_id })
      if (e.type === 'conversation.item.input_audio_transcription.completed') {
        results.set(e.item_id, e.transcript || '')
        flush()
      }
      if (e.type === 'error' || e.type?.endsWith('.failed'))
        fail('实时转写失败，请检查 OpenAI 模型权限和余额')
    })
    upstream.on('error', () => fail('无法连接 OpenAI 转写服务'))
    upstream.on('close', () => fail('实时转写连接已断开'))
  } else if (offline) {
    local = createWorker(hints, provider === 'whisper-speakers', ready, fail)
  } else ready()
  const input = segmenter(
    (buf) => {
      if (upstream) tell({ type: 'input_audio_buffer.append', audio: buf.toString('base64') })
      else frames.push(buf)
    },
    (at) => {
      if (++pending > 8) return fail('转写积压，请检查网络后重试')
      if (upstream) tell({ type: 'input_audio_buffer.commit' })
      else {
        const pcm = Buffer.concat(frames)
        frames = []
        queue = queue
          .then(async () => {
            if (done) return
            if (local) {
              const { text, speaker } = await local.run(pcm)
              result(text, undefined, speaker, at)
            } else result(await recognize(env, pcm, hints))
          })
          .catch(() => fail(local ? '本机听写失败，请重试' : 'Gemini 听写失败，请检查网络、模型权限和余额'))
      }
    },
    offline ? 4 : 6,
  )
  client.on('message', (buf, binary) => {
    if (done || finishing) return
    if (binary && buf.length === 4800) input.frame(buf)
    else if (local && !binary && buf.toString() === 'pace') queue.then(() => send({ more: true }))
    else if (!binary && buf.toString() === 'stop') {
      input.finish()
      finishing = true
      end()
      clearTimeout(timeout)
      if (!done) timeout = setTimeout(() => fail('等待最后一句转写超时'), 40000)
    } else fail('音频格式无效')
  })
  client.on('error', () => client.close())
  client.on('close', () => {
    clearTimeout(timeout)
    done = true
    local?.stop()
    upstream?.close()
  })
}
