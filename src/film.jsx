import { handStyle } from './visualSystem.js'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { toCanvas, getFontEmbedCSS } from 'html-to-image'
import { screenTimes, fadeOpacity } from './reel.js'
import { StageCard } from './StageCard.jsx'

const width = 1280,
  height = 720,
  fps = 30

// Reject a failed foreignObject rasterisation before it can become a blank slide.
function hasInk(canvas) {
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data
  let low = 765,
    high = 0
  for (let i = 0; i < data.length; i += 4 * 17) {
    if (data[i + 3] < 200) continue
    const value = data[i] + data[i + 1] + data[i + 2]
    low = Math.min(low, value)
    high = Math.max(high, value)
    if (high - low > 140) return true
  }
  return false
}

function encoder(stream) {
  for (const mimeType of [
    'video/mp4;codecs=avc1.42E01F',
    'video/mp4',
    'video/webm;codecs=vp8',
    'video/webm',
  ]) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue
    try {
      return new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 })
    } catch {
      // Some engines advertise a codec even if no encoder is available.
    }
  }
  throw Error('当前浏览器没有可用的视频编码器')
}

export async function renderFilm(
  scenes,
  { seconds = 5, durations, fade = true, signal, progress = () => {} } = {},
) {
  signal?.throwIfAborted()
  if (!scenes.length) throw Error('请先选择已上屏的画面')
  const times = durations ?? scenes.map(() => seconds)
  if (times.length !== scenes.length || times.some((n) => !screenTimes.includes(n)))
    throw Error('请选择每张画面的展示时长')
  const total = times.reduce((sum, n) => sum + n * 1000, 0)
  const screen = document.createElement('canvas')
  screen.width = width
  screen.height = height
  const ctx = screen.getContext('2d', { alpha: false })
  if (!ctx || !screen.captureStream || !window.MediaRecorder) throw Error('当前浏览器不支持本机视频导出')

  // The only source is an isolated public card. Never capture the desktop,
  // speaker window, microphone, or any part of the surrounding UI.
  const area = document.createElement('div')
  area.className = 'motion-off'
  area.style.cssText = 'position:fixed;top:0;left:-15000px;pointer-events:none;width:1280px;height:720px'
  area.setAttribute('aria-hidden', 'true')
  document.body.append(area)
  const root = createRoot(area)
  let stream, recorder, timer, fail
  const failure = new Promise((_, reject) => {
    fail = reject
  })
  const abort = () => fail(new DOMException('已取消导出', 'AbortError'))
  const visible = () => {
    if (document.hidden) fail(Error('窗口已隐藏，导出已停止。请保持窗口可见并重试'))
  }
  document.addEventListener('visibilitychange', visible)
  signal?.addEventListener('abort', abort, { once: true })

  let sketchFont
  async function capture(scene) {
    signal?.throwIfAborted()
    if (scene.kind === 'illustration' && !/^(data:image\/|\/art\/[^/?#]+$)/i.test(scene.img))
      throw Error('请先将插图保存为本机素材')
    flushSync(() => root.render(<StageCard key={scene.theme} scene={scene} />))
    const card = area.firstElementChild
    await Promise.all([...card.querySelectorAll('img')].map((img) => img.decode()))
    if (handStyle(scene.theme)) {
      await document.fonts.load('24px "Forma Sketch"', '织语')
      sketchFont ??= await getFontEmbedCSS(card)
    }
    await document.fonts.ready
    signal?.throwIfAborted()
    // SVG attributes that reference the theme's CSS variables lose those
    // variables when html-to-image clones the card into a separate document.
    for (const attribute of ['stroke', 'fill']) {
      for (const shape of card.querySelectorAll('svg [' + attribute + '*="var("]'))
        shape.setAttribute(attribute, getComputedStyle(shape)[attribute])
    }
    const frame = await toCanvas(card, {
      width,
      height,
      pixelRatio: 1,
      fontEmbedCSS: handStyle(scene.theme) ? sketchFont : '',
    })
    if (!hasInk(frame)) throw Error('未能生成完整画面，请换用支持画布录制的浏览器')
    return frame
  }

  try {
    visible()
    progress(0)
    let current = await Promise.race([failure, capture(scenes[0])])
    ctx.drawImage(current, 0, 0)
    stream = screen.captureStream(fps)
    recorder = encoder(stream)
    const chunks = []
    recorder.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data)
    }
    recorder.onerror = () => fail(Error('视频编码失败，请关闭其他录制后重试'))
    let finishing = false
    const stopped = new Promise((resolve) => {
      recorder.onstop = () => (finishing ? resolve() : fail(Error('录制意外中止，请重试')))
    })
    recorder.start()
    const beginning = performance.now()
    let previous,
      covered = 0
    for (let i = 0; i < scenes.length; i++) {
      const duration = times[i] * 1000
      const start = beginning + covered
      const show = new Promise((resolve) => {
        function draw() {
          const elapsed = Math.max(0, performance.now() - start)
          if (elapsed > duration + 500) return fail(Error('画面处理超时，请减少回放屏数后重试'))
          const mix = previous && fade ? fadeOpacity(elapsed) : 1
          if (mix < 1) ctx.drawImage(previous, 0, 0)
          else previous = null
          ctx.globalAlpha = mix
          ctx.drawImage(current, 0, 0)
          ctx.globalAlpha = 1
          progress(Math.min(0.9999, (covered + Math.min(elapsed, duration)) / total))
          if (elapsed >= duration) resolve()
          else timer = setTimeout(draw, Math.min(1000 / fps, duration - elapsed))
        }
        draw()
      })
      // Prepare just the next frame while the current one is being encoded.
      const next = i + 1 < scenes.length ? capture(scenes[i + 1]) : null
      const [, ready] = await Promise.race([failure, Promise.all([show, next])])
      covered += duration
      previous = current
      current = ready
    }
    finishing = true
    recorder.stop()
    timer = setTimeout(() => fail(Error('视频封装超时，请重试')), 15000)
    await Promise.race([failure, stopped])
    if (!chunks.length) throw Error('没有录到视频，请保持窗口在前台并重试')
    const type = recorder.mimeType.split(';')[0]
    const blob = new Blob(chunks, { type })
    progress(1)
    return { blob, ext: type === 'video/mp4' ? 'mp4' : 'webm' }
  } finally {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', visible)
    signal?.removeEventListener('abort', abort)
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    stream?.getTracks().forEach((track) => track.stop())
    root.unmount()
    area.remove()
    screen.width = 0
  }
}
