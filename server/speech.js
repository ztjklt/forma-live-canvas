import { WebSocket } from 'ws'
import { createWorker } from './local.js'
import { audioWindow, chooseTranscript } from './secondPass.js'
import { createClauseStream, mathSignal } from './shortClauses.js'
import { listening } from './listening.js'
import { connectFun } from './funAsr.js'
import { recognize } from './providers.js'
import { buildAsrContext, parseContextFrame } from './asrContext.js'
import { disambiguate, findAmbiguity } from './disambiguate.js'

// Each frame is 100 ms of 24 kHz mono PCM16. Keep a little pre-roll for plosives.
// A solo file can use longer phrases than the interactive mic. Keep
// speaker-aware audio in short windows, so voice changes remain detectable.
export function phraseWindow(provider, live) {
  if (provider === 'whisper' && !live) return [15, 230]
  // Local CPU decoding is slower than real time: wait a little longer before
  // cutting a phrase so background noise does not create a burst of short jobs.
  if (provider === 'whisper' && live) return [8, 125]
  return [provider === 'whisper-speakers' ? 4 : 6, 125]
}
// Local Whisper is single-slot and CPU-bound. Merge adjacent queued segments
// instead of cutting the session when the decoder falls behind.
const MAX_LOCAL_PENDING = 6
const MAX_MERGE_BYTES = 125 * 4800
// Default options reproduce the original fixed-threshold segmenter exactly.
export function segmenter(push, commit, pause = 6, maxFrames = 125, options = {}) {
  const { adaptive = false, minFrames = 0, trimTail = false } = options
  let leading = [],
    chunk = [],
    spoken = 0,
    voiced = 0,
    quiet = 0,
    elapsed = 0,
    lastAt = 0,
    start = 0,
    rmsWindow = []
  function finish() {
    // In local mode hold the phrase until it passes the minimum-length gate, so
    // a rejected false alarm never leaks its frames into the next utterance.
    let kept = chunk
    if (trimTail) {
      kept = chunk.slice(0, Math.max(0, chunk.length - quiet))
      leading = kept.slice(-3)
    }
    if (spoken && voiced >= minFrames) {
      if (trimTail) for (const frame of kept) push(frame)
      const end = trimTail ? Math.max(start + 0.1, lastAt - quiet / 10) : lastAt
      commit(start, end)
    }
    chunk = []
    spoken = voiced = quiet = 0
    if (!trimTail) leading = []
  }
  return {
    finish,
    get speaking() {
      return spoken > 0
    },
    frame(buf) {
      const at = elapsed++ / 10
      lastAt = (at + 0.1).toFixed(1) * 1
      let power = 0
      for (let j = 0; j < buf.length; j += 2) power += buf.readInt16LE(j) ** 2
      const rms = Math.sqrt(power / (buf.length / 2))
      // A sliding-window minimum tracks the ambient floor without speech
      // pulling it up: steady noise raises the gate, quiet rooms keep 280.
      if (adaptive) {
        rmsWindow.push(rms)
        if (rmsWindow.length > 20) rmsWindow.shift()
      }
      const floor = adaptive ? Math.min(600, Math.min(...rmsWindow)) : 0
      const voice = rms > (adaptive ? Math.max(280, floor * 2.2) : 280)
      if (!spoken && !voice) {
        leading.push(buf)
        if (leading.length > 3) leading.shift()
        return
      }
      if (!spoken) {
        start = at
        if (trimTail) chunk = leading.slice()
        else for (const c of leading) push(c)
        leading = []
      }
      if (trimTail) chunk.push(buf)
      else push(buf)
      spoken++
      if (voice) voiced++
      quiet = voice ? 0 : quiet + 1
      if (quiet >= pause || spoken >= maxFrames) finish()
    },
  }
}

export function transcriptionSettings(hints, context) {
  const keywords = String(hints || '')
    .replace(/[<>]/g, ' ')
    .split(/[,，、；;\r\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20)
  const guided = (context?.keywords || []).filter((k) => !/[<>\r\n]/.test(k)).slice(0, 20)
  return {
    model: 'gpt-live-transcribe',
    languages: ['zh-cn', 'en'],
    delay: 'low',
    prompt: context?.prompt || '以普通话为主的中文访谈、辩论或演讲，偶尔出现英文专有名词。使用简体中文。',
    ...(guided.length ? { keywords: guided } : keywords.length ? { keywords } : {}),
  }
}

export function connectSpeech(client, env, provider, hints, Remote = WebSocket, options = {}) {
  let local,
    second,
    dash,
    dashDrained = provider !== 'aliyun',
    jobs = 0,
    clock = 0
  const offline = provider === 'whisper' || provider === 'whisper-speakers'
  let context = buildAsrContext({ hints })
  let upstream,
    frames = [],
    pending = 0,
    tail = null,
    backpressure = false,
    finishing = false,
    queue = Promise.resolve(),
    done = false
  const send = (data) => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(data))
  }
  const fail = (message, code) => {
    if (done) return
    done = true
    send({ error: message, ...(code ? { code } : {}) })
    client.close()
  }
  let timeout = setTimeout(() => fail('语音服务连接超时'), 15000)
  const ready = () => {
    clearTimeout(timeout)
    send({ ready: true })
  }
  const end = () => {
    if (finishing && pending === 0 && !jobs && dashDrained && !done) {
      done = true
      send({ end: true })
      client.close()
    }
  }
  const result = (text, id, speaker, at, details) => {
    send({ final: text.trim(), id, speaker, at, ...details })
    pending--
    if (offline && backpressure && pending <= 2) {
      backpressure = false
      send({ backpressure: false, pending })
    }
    end()
  }
  const disambig = options.disambiguate || disambiguate
  // Only run the bounded homophone-choice model when a known pair appears;
  // every other final is emitted synchronously with zero added latency.
  function finalize(text, emit, resume, snapshot = context) {
    const trimmed = String(text || '').trim()
    if (!findAmbiguity(trimmed)) {
      emit(trimmed, undefined)
      resume?.()
      return
    }
    disambig(env, trimmed, snapshot)
      .then((fixed) =>
        emit(
          fixed ? fixed.text : trimmed,
          fixed ? { heard: fixed.audit.heard, audit: fixed.audit } : undefined,
        ),
      )
      .catch(() => emit(trimmed, undefined))
      .finally(() => resume?.())
  }
  let dashQueue = Promise.resolve()
  const emitFinal = (item) => {
    if (!item?.final || !findAmbiguity(item.final)) {
      if (!done) send(item)
      return
    }
    dashQueue = dashQueue
      .then(async () => {
        if (done) return
        const fixed = await disambig(env, item.final, context)
        send(fixed ? { ...item, final: fixed.text, heard: item.final, audit: fixed.audit } : item)
      })
      .catch(() => !done && send(item))
  }
  const tell = (data) => upstream?.readyState === WebSocket.OPEN && upstream.send(JSON.stringify(data))
  const waiting = [],
    starts = [],
    results = new Map()
  let byteCount = 0
  const durations = []
  const flush = () => {
    while (waiting.length && results.has(waiting[0])) {
      const id = waiting.shift()
      const event = results.get(id)
      const at = starts.shift()
      env.meter?.add({
        provider: 'openai',
        model: transcriptionSettings(hints).model,
        usage: event.usage,
        seconds: durations.shift(),
      })
      const emit = (text, details) => {
        result(text, id, undefined, at, details)
        results.delete(id)
      }
      if (findAmbiguity(event.transcript || '')) {
        finalize(event.transcript || '', emit, flush)
        return
      }
      emit(event.transcript || '', undefined)
    }
  }
  const worker = options.worker || createWorker
  const twoPass = options.preview && options.review
  const audio = twoPass && provider === 'aliyun' ? audioWindow() : null
  const geminiDraft = twoPass && provider === 'gemini'
  const short =
    options.clauses &&
    audio &&
    createClauseStream({
      audio,
      send,
      decode(pcm, current) {
        // No speculative queue. A pending final, long review or other short window wins.
        if (jobs || disabled || done || finishing) return
        jobs++
        const task = reviewQueue.then(() => (current() && !done && !disabled ? timedReview(pcm) : null))
        reviewQueue = task.catch(disableReview).finally(() => {
          jobs--
          end()
        })
        return task
      },
    })
  if (provider === 'aliyun') {
    try {
      dash = connectFun(
        env,
        context,
        {
          shortTurns: !!short,
          send(item) {
            send(item)
            if (item.partial) short?.partial?.(item, clock * 100)
          },
          ready,
          fail,
          sentence(item, start, stop) {
            if (!audio) return emitFinal(item)
            if (short) {
              short.reset(item.id)
              const complete = Number.isFinite(stop) && stop > start
              // The final never waits behind a speculative decode. Re-listen to
              // the original interval separately for the presenter's math audit.
              emitFinal({ ...item, ...(complete ? { to: stop / 1000 } : {}) })
              if (!complete || disabled || !mathSignal.test(item.final)) return
              const clip = audio.slice(
                Math.max(0, start - 200, stop - 27000),
                Math.min(stop + 200, clock * 100),
              )
              if (!clip || jobs >= 3) return
              jobs++
              reviewQueue = reviewQueue
                .then(async () => {
                  if (disabled || done) return
                  const answer = await timedReview(clip)
                  const proof = answer?.heard ?? answer?.text
                  if (proof && !done) send({ id: item.id, independent: proof })
                })
                .catch(disableReview)
                .finally(() => {
                  jobs--
                  end()
                })
              return
            }
            const pcm = !disabled && item.final && audio.slice(start, stop)
            if (item.final) send({ partial: item.final, id: item.id, replace: true, checking: !!pcm })
            // Queue even fallbacks so a later sentence cannot overtake a slow decode.
            jobs++
            reviewQueue = reviewQueue
              .then(async () => {
                if (done) return
                if (pcm && !disabled) {
                  try {
                    const { text } = await timedReview(pcm)
                    const final = chooseTranscript(item.final, text?.trim(), hints)
                    if (final !== item.final) item = { ...item, heard: item.final, final }
                  } catch {
                    disableReview()
                  }
                }
                if (!done) emitFinal(item)
              })
              .finally(() => {
                jobs--
                end()
              })
          },
          finish() {
            dashDrained = true
            if (!finishing) fail('百炼转写已结束，请重新开始收音')
            else end()
          },
        },
        Remote,
      )
    } catch {
      return fail('请确认百炼工作空间和密钥')
    }
  } else if (provider === 'openai') {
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
              transcription: transcriptionSettings(hints, context),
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
        results.set(e.item_id, e)
        flush()
      }
      if (e.type === 'error' || e.type?.endsWith('.failed'))
        fail('实时转写失败，请检查 OpenAI 模型权限和余额')
    })
    upstream.on('error', () => fail('无法连接 OpenAI 转写服务'))
    upstream.on('close', () => fail('实时转写连接已断开'))
  } else if (offline) {
    local = worker(hints, provider === 'whisper-speakers', ready, fail)
  } else ready()
  let reviewQueue = Promise.resolve()
  // Cloud providers return immediately. Optional re-listening stays on this Mac.
  let disabled = false
  function disableReview() {
    if (disabled || done) return
    disabled = true
    send({ warning: '本机辅助听写暂不可用，云端转写仍在继续' })
  }
  if (options.review && !offline) second = worker(hints, false, () => {}, disableReview)
  // Refresh decoding context on the same connection. OpenAI Realtime accepts
  // session.update mid-session; Fun-ASR accepts continue-task; local workers
  // read the new prompt on their next JSON-line request.
  function applyContext(next) {
    context = next
    local?.setContext?.(context)
    second?.setContext?.(context)
    dash?.setContext?.(context)
    if (upstream?.readyState === WebSocket.OPEN) {
      tell({
        type: 'session.update',
        session: {
          type: 'transcription',
          audio: {
            input: { transcription: transcriptionSettings(hints, context), turn_detection: null },
          },
        },
      })
    }
  }
  async function timedReview(pcm) {
    let timer
    try {
      return await Promise.race([
        second.run(pcm, 'review', context.prompt),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(Error('review timeout'))
            second.stop()
          }, 8000)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  const extra = listening({
    run: (pcm, mode) => (audio ? timedReview(pcm) : (local || second).run(pcm, mode, context.prompt)),
    send,
    active: () => !done && !disabled,
    preview: (offline && options.preview) || geminiDraft,
    review: options.review,
    enqueue: (fn) => {
      if (done || disabled) return
      jobs++
      const next = (offline ? queue : reviewQueue)
        .then(fn)
        .catch(disableReview)
        .finally(() => {
          jobs--
          end()
        })
      if (offline) queue = next
      else reviewQueue = next
    },
  })
  const input = segmenter(
    (buf) => {
      if (upstream) {
        tell({ type: 'input_audio_buffer.append', audio: buf.toString('base64') })
        byteCount += buf.length
      }
      if (offline || (!upstream && !dash) || options.review) frames.push(buf)
    },
    (at, to) => {
      const pcm = Buffer.concat(frames)
      frames = []
      if (!dash && ++pending > 8 && !offline)
        return fail('转写积压，请检查网络后重试', 'asr_backpressure')
      const localId = extra.commit(pcm, at, to)
      if (upstream) {
        starts.push(at)
        durations.push(byteCount / 48000)
        byteCount = 0
        tell({ type: 'input_audio_buffer.commit' })
      } else if (!dash) {
        // Capture the decoding context at commit time; a later refresh must not
        // retroactively change a segment of audio that was recorded earlier.
        const segmentContext = context
        const mergeable =
          offline &&
          pending >= MAX_LOCAL_PENDING &&
          tail &&
          !tail.started &&
          tail.pcm.length + pcm.length <= MAX_MERGE_BYTES
        if (mergeable) {
          tail.pcm = Buffer.concat([tail.pcm, pcm])
          tail.to = to
          pending--
          if (!backpressure) {
            backpressure = true
            send({
              backpressure: true,
              pending,
              warning: '本机听写繁忙，已合并相邻语句，请稍候',
            })
          }
        } else {
          const task = { pcm, at, to, localId, started: false }
          if (offline) tail = task
          if (offline && pending >= MAX_LOCAL_PENDING && !backpressure) {
            backpressure = true
            send({
              backpressure: true,
              pending,
              warning: '本机听写繁忙，正在排队处理，请稍候',
            })
          }
          queue = queue
            .then(async () => {
              if (done) return
              task.started = true
              if (tail === task) tail = null
              if (local) {
                const { text, speaker, speakerReview, uncertainText, heard } = await local.run(
                  task.pcm,
                  'final',
                  segmentContext.prompt,
                )
                if (uncertainText)
                  send({
                    review: uncertainText,
                    captionCheck: true,
                    at: task.at,
                    to: task.to,
                    warning: '发现疑似无关字幕，已单独保留在「长段复听」，未送入画布。',
                  })
                const details = {
                  ...(provider === 'whisper-speakers' ? { to: task.to, speakerReview } : {}),
                  ...(heard ? { heard } : {}),
                }
                finalize(text, (finalText, auditDetails) =>
                  result(
                    finalText,
                    task.localId,
                    speaker,
                    task.at,
                    {
                      ...details,
                      ...auditDetails,
                      ...(details.heard ? { heard: details.heard } : {}),
                      ...(options.preview ? { ack: Math.round(task.to * 10) } : {}),
                    },
                  ),
                  undefined,
                  segmentContext,
                )
              } else {
                const recognized = await (options.recognize || recognize)(
                  env,
                  task.pcm,
                  segmentContext.prompt,
                )
                finalize(
                  recognized,
                  (finalText, auditDetails) =>
                    result(finalText, task.localId, undefined, task.at, auditDetails),
                  undefined,
                  segmentContext,
                )
              }
            })
            .catch(() => fail(local ? '本机听写失败，请重试' : 'Gemini 听写失败，请检查网络、模型权限和余额'))
        }
      }
    },
    ...(geminiDraft ? [10, 230] : phraseWindow(provider, options.preview)),
    // Speaker-aware windows stay short for diarization; plain local Whisper
    // gets the adaptive gate, short-burst rejection and trailing-silence trim.
    {
      adaptive: provider === 'whisper',
      minFrames: provider === 'whisper' ? 4 : 0,
      trimTail: provider === 'whisper',
    },
  )
  client.on('message', (buf, binary) => {
    if (done || finishing) return
    if (binary && buf.length === 4800) {
      audio?.push(buf)
      dash?.frame(buf)
      if (!dash || options.review) {
        input.frame(buf)
        extra.frame(buf)
      }
      clock++
      if ((options.preview || options.review) && clock % 10 === 0) {
        // Silence can be discarded only after every prior final. Keep pre-roll.
        const ack = offline && options.preview && !pending && !input.speaking ? clock - 3 : undefined
        send({ elapsed: clock / 10, ack })
      }
      if (clock % 10 === 0 && !input.speaking) extra.tick(clock / 10)
    } else if (!binary && buf.toString().startsWith('context:')) {
      const parsed = parseContextFrame(buf.toString())
      if (parsed) applyContext(buildAsrContext(parsed))
    } else if (local && !binary && buf.toString() === 'pace') queue.then(() => send({ more: true }))
    else if (!binary && buf.toString() === 'stop') {
      if (options.preview || options.review) send({ elapsed: clock / 10 })
      input.finish()
      extra.finish()
      finishing = true
      dash?.finish()
      end()
      clearTimeout(timeout)
      // CPU int8 inference plus optional caption recheck can take ~15s per
      // merged segment, so scale the drain window with the local backlog.
      const drainMs = offline ? Math.max(45000, (pending + jobs) * 20000) : 40000
      if (!done) timeout = setTimeout(() => fail('等待最后一句转写超时'), drainMs)
    } else fail('音频格式无效')
  })
  client.on('error', () => client.close())
  client.on('close', () => {
    short?.stop?.()
    clearTimeout(timeout)
    done = true
    local?.stop()
    second?.stop()
    dash?.close()
    upstream?.close()
  })
}
