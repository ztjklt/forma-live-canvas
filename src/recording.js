// Local files stay on this computer. Send in windows and wait for the worker before adding more.
export function transcribeFile(file, service, hints, report, finish, { review = false, trial = false } = {}) {
  let pacing
  let closed = false,
    socket,
    stopping = false
  function close(error) {
    if (closed) return
    closed = true
    clearTimeout(pacing)
    socket?.close()
    finish(error)
  }
  async function run() {
    if (!service.startsWith('whisper')) return close('录音导入仅支持本机听写')
    if (file.size > 100 * 1024 * 1024) return close('单个录音最大 100 MB')
    try {
      const decoder = new OfflineAudioContext(1, 1, 24000)
      const audio = await decoder.decodeAudioData(await file.arrayBuffer())
      if (audio.duration > 1800) return close('请将录音切分成 30 分钟以内的片段')
      const tracks = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
      if (closed) return
      socket = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') +
          location.host +
          '/api/forma/listen?provider=' +
          service +
          '&live=' +
          (trial ? '1' : '0') +
          '&review=' +
          (review ? '1' : '0'),
      )
      socket.onopen = () => socket.send(hints || ' ')
      socket.onclose = () => close('本机听写已中断')
      socket.onerror = () => close('无法连接本机服务')
      let pos = 0

      const emitFrame = () => {
        const frame = new Int16Array(2400)
        for (let j = 0; j < 2400 && pos < audio.length; j++, pos++) {
          let sample = 0
          for (const channel of tracks) sample += channel[pos]
          frame[j] = Math.round(32767 * Math.max(-1, Math.min(1, sample / tracks.length)))
        }
        socket.send(frame)
      }
      socket.onmessage = (e) => {
        const item = JSON.parse(e.data)
        if (closed) return
        if (item.end || item.error) return close(item.error)
        report(item)
        if (trial && item.ready) {
          const step = () => {
            if (closed || stopping || socket.readyState !== 1) return
            emitFrame()
            if (pos >= audio.length) {
              stopping = true
              socket.send('stop')
            } else pacing = setTimeout(step, 100)
          }
          pacing = setTimeout(step, 100)
        }
        if (!trial && !stopping && (item.ready || item.more)) {
          for (let i = 0; i < 50 && pos < audio.length; i++) emitFrame()
          report({ percent: Math.min(99, Math.floor((pos / audio.length) * 100)) })
          if (pos >= audio.length) {
            stopping = true
            socket.send('stop')
          } else socket.send('pace')
        }
      }
    } catch {
      close('无法解码录音，请选择 MP3、WAV 或其他支持的格式')
    }
  }
  Promise.resolve().then(() => !closed && run())
  return {
    stop() {
      if (socket?.readyState === 1 && !stopping) {
        stopping = true
        clearTimeout(pacing)
        socket.send('stop')
      } else if (!stopping) close('已中止导入，已转写内容保留')
    },
    cancel() {
      close()
    },
  }
}

// Each local acknowledgment is a count of 100 ms frames whose final results
// have reached this browser. Keep only the unconfirmed suffix, in RAM.
// A cloud request might have been charged already, so never replay it.
export function microphoneLink({
  service,
  hints,
  review,
  clauses = false,
  report,
  start,
  finish,
  connect = () =>
    new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        '/api/forma/listen?provider=' +
        service +
        '&live=1&review=' +
        (review ? '1' : '0') + (clauses && review && service === 'aliyun' ? '&clauses=1' : ''),
    ),
  delays = [350, 1000, 2500],
}) {
  const local = service === 'whisper' || service === 'whisper-speakers'
  let socket, timer, drainTimer, overload
  let running = false,
    closed = false,
    stopping = false,
    ready = false,
    pacing = false
  let retries = 0,
    base = 0,
    offset = 0,
    replayUntil = 0,
    sent = 0
  const buffer = []
  function close(error, notify = true) {
    if (closed) return
    closed = true
    clearTimeout(timer)
    clearTimeout(drainTimer)
    buffer.length = 0
    socket?.close()
    if (notify) finish(error || overload)
  }
  function lost(ws) {
    if (closed || socket !== ws) return
    clearTimeout(timer)
    ready = false
    socket = null
    ws?.close()
    if (!running) return close('语音连接失败，请检查本机服务')
    if (!local || retries >= delays.length) return close('语音连接已中断，已保留定稿，末段可能不完整')
    report({ reconnecting: true, warning: '本机听写正在重连，未定稿声音暂存在内存中，最多 60 秒。' })
    timer = setTimeout(open, delays[retries++])
  }
  function pump() {
    if (!ready || closed || pacing || socket.readyState !== 1) return
    const end = base + buffer.length
    // Pace a backlog with the same barrier as file import. Never flood the
    // worker with many short turns at once after a reconnect.
    const until = Math.min(sent + 30, end)
    while (sent < until) socket.send(buffer[sent++ - base])
    if (until < end) {
      pacing = true
      socket.send('pace')
    } else if (stopping) socket.send('stop')
  }
  function open() {
    if (closed) return
    try {
      socket = connect()
    } catch {
      return lost(socket)
    }
    const ws = socket
    offset = sent = base
    pacing = false
    timer = setTimeout(() => lost(ws), 20000)
    ws.onopen = () => {
      if (!closed && ws === socket) ws.send(hints || ' ')
    }
    ws.onerror = ws.onclose = () => lost(ws)
    ws.onmessage = ({ data }) => {
      if (closed || socket !== ws) return
      let item
      try {
        item = JSON.parse(data)
      } catch {
        return close('语音服务响应无效')
      }
      if (item.error || item.end) return close(item.error)
      if (item.ready) {
        if (ready) return
        clearTimeout(timer)
        ready = true
        if (running) {
          // Buffered audio still belongs in the record. Keep its hypotheses
          // and any sentence straddling the outage off the live caption feed.
          replayUntil = base + buffer.length
          report({
            restart: true,
            warning:
              '已重新连接，未定稿声音将按顺序补转。' + (review ? '断线附近的长段复听可能不完整。' : ''),
          })
          pump()
        } else {
          running = true
          start()
          if (!closed) report(item)
        }
        return
      }
      if (item.more) {
        pacing = false
        pump()
        return
      }
      if (base < replayUntil && ('partial' in item || 'final' in item)) item.replayed = true
      if (local && Number.isInteger(item.ack)) {
        const next = offset + item.ack
        if (next > base && next <= sent) {
          buffer.splice(0, next - base)
          base = next
          retries = 0
        }
      }
      for (const key of ['at', 'to', 'elapsed']) {
        if (offset && item[key] != null) item[key] = (offset + Math.round(item[key] * 10)) / 10
      }
      report(item)
    }
  }
  function stop() {
    if (stopping || closed) return
    stopping = true
    drainTimer = setTimeout(() => close('收尾超时，末段可能不完整'), 60000)
    pump()
  }
  open()
  return {
    updateContext(payload) {
      if (closed || socket?.readyState !== 1) return
      try {
        const frame = JSON.stringify(payload)
        if (frame.length <= 1900) socket.send('context:' + frame)
      } catch {}
    },
    frame(data) {
      if (closed || stopping || !running) return
      if (!local) {
        if (socket?.readyState === 1) socket.send(data)
        return
      }
      buffer.push(data)
      if (buffer.length === 600) {
        // Stop capture but drain the full minute instead of discarding it.
        overload = '本机听写积压达到 60 秒，已停止收音'
        report({ stopping: true, limit: true, warning: overload })
        stop()
      } else pump()
    },
    stop,
    cancel() {
      close(undefined, false)
    },
  }
}
