// Local files stay on this computer. Send in windows and wait for the worker before adding more.
export function transcribeFile(file, service, hints, report, finish) {
  let closed = false,
    socket,
    stopping = false
  function close(error) {
    if (closed) return
    closed = true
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
      socket = new WebSocket('ws://' + location.host + '/api/forma/listen?provider=' + service)
      socket.onopen = () => socket.send(hints || ' ')
      socket.onclose = () => close('本机听写已中断')
      socket.onerror = () => close('无法连接本机服务')
      let pos = 0
      socket.onmessage = (e) => {
        const item = JSON.parse(e.data)
        if (closed) return
        if (item.end || item.error) return close(item.error)
        if ('final' in item) report(item)
        if (!stopping && (item.ready || item.more)) {
          for (let i = 0; i < 50 && pos < audio.length; i++) {
            const frame = new Int16Array(2400)
            for (let j = 0; j < 2400 && pos < audio.length; j++, pos++) {
              let sample = 0
              for (const channel of tracks) sample += channel[pos]
              frame[j] = Math.round(32767 * Math.max(-1, Math.min(1, sample / tracks.length)))
            }
            socket.send(frame)
          }
          report({ percent: Math.min(99, Math.floor((pos / audio.length) * 100)) })
          if (pos >= audio.length) {
            stopping = true
            socket.send('stop')
          } else socket.send('pace')
        }
      }
    } catch {
      close('无法解码录音，请选择 MP3、WAV 或浏览器支持的格式')
    }
  }
  run()
  return {
    stop() {
      close('已中止导入，已转写内容保留')
    },
    cancel() {
      close()
    },
  }
}
