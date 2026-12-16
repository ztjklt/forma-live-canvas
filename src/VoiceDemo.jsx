import React, { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { drafts, microphoneLevel } from './listen.js'

// Local narrated rehearsal. These are ASR hypotheses and approved example
// outlines only. The normal Studio projection decides placement and motion.
const lines = [
  [0, 5700, '开场', '这次的书展筹备，包括场馆选择、乙馆试展和入场路线。'],
  [7500, 3500, '选址', '今年的春日书展，我们在看两个场地。'],
  [12800, 5300, '两馆对比', '对比一下，甲馆总容量 300 人，乙馆总容量 200 人。'],
  [19900, 4400, '乙馆试展', '先看乙馆。周六，我们会举办一场内部试展。'],
  [26100, 5100, '入场路线', '读者从南门入场，沿着花园小径，走到绘本区。'],
  [33000, 5300, '回到甲馆', '再说说甲馆。扣掉设备区，可用座位只有 260 个。'],
  [40100, 4000, '取消试展', '刚收到通知，乙馆周六的试展已经取消了。'],
]
const overview = 46600
export function bookFair(step) {
  const outline = [],
    sources = {}
  function branch(label, items) {
    const pointSources = items.map(([, i]) => i)
    outline.push({ label, points: items.map(([point]) => point), pointSources })
    sources[label] = [...new Set(pointSources)]
  }
  if (step) {
    branch('书展筹备', [])
    sources['书展筹备'] = [0]
  }
  if (step >= 2) {
    const venues =
      step === 2
        ? [['两个候选场馆', 1]]
        : [
            ['甲馆总容量 300 人', 2],
            ['乙馆总容量 200 人', 2],
          ]
    if (step >= 6) venues.push(['甲馆可用座位 260 个', 5])
    branch('场馆选择', venues)
  }
  if (step >= 4) branch('乙馆试展', [step >= 7 ? ['周六试展已取消', 6] : ['周六举办内部试展', 3]])
  if (step >= 5)
    branch('入场路线', [
      ['南门入场', 4],
      ['沿花园小径到绘本区', 4],
    ])
  return {
    title: '春日书展',
    subtitle: '现场试讲',
    theme: 'ink',
    speech: 'local',
    writer: 'excerpt',
    saving: false,
    showcase: true,
    voiceDemo: true,
    topicStep: step,
    overview: true,
    records: lines.slice(0, step).map(([, , , text]) => ({ text })),
    outline,
    sources,
  }
}

function events() {
  const cues = []
  for (const [id, [start, duration, , text]] of lines.entries()) {
    const words = Array.from(text)
    for (let k = 1; k < words.length; k++) {
      if (/\d/u.test(words[k]) && /\d/u.test(words[k - 1])) continue
      const partial = words.slice(0, k).join('')
      cues.push({
        at: start + Math.round(((duration - 380) * k) / words.length),
        item: {
          id,
          replace: true,
          partial: id === 2 && k <= 9 ? partial.replace('甲馆', '甲管') : partial,
        },
      })
    }
    cues.push({ at: start + duration - 120, item: { id, final: text } })
    cues.push({ at: start + duration + 350, step: id + 1 })
  }
  return cues
}
const timeline = events()

export function VoiceDemo({
  channel,
  live,
  advance,
  camera,
  stage,
  paused,
  onBlocked,
  controller,
  onPlaying,
  onDraft,
  reading,
}) {
  const [playing, play] = useState(false)
  const [chapter, show] = useState(0)
  const [error, warn] = useState(false)
  const audio = useRef(null),
    progress = useRef(null),
    engine = useRef(null)
  const latest = useRef()
  const draft = useRef('')
  const chapters = useRef(null)
  latest.current = { live, advance, reading, paused }
  const done = chapter === lines.length
  useEffect(() => {
    if (!stage) chapters.current?.children[chapter]?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [chapter, stage])
  function toggle() {
    if (!audio.current.paused) return audio.current.pause()
    if (paused) return onBlocked()
    if (done) engine.current.seek(0)
    engine.current.run()
  }
  function jump(i) {
    if (paused) return onBlocked()
    engine.current.seek(i)
    if (i === lines.length) audio.current.pause()
    else engine.current.run()
  }
  useImperativeHandle(controller, () => ({
    toggle,
    step: (delta) => jump((chapter + delta + lines.length + 1) % (lines.length + 1)),
  }))
  useEffect(() => {
    if (reading) onDraft(draft.current)
  }, [reading, onDraft])
  useEffect(() => {
    onPlaying(playing)
  }, [playing, onPlaying])
  useEffect(() => {
    const player = audio.current
    const reset = () => drafts(channel, () => latest.current.live)
    let merge = reset(),
      index = 0,
      timer,
      context,
      analyser,
      pcm,
      fitted = false
    function tick() {
      if (latest.current.paused) return
      const time = player.currentTime * 1000
      while (index < timeline.length && timeline[index].at <= time) {
        const cue = timeline[index++]
        if (cue.item) draft.current = merge(cue.item) || cue.item.final || ''
        else {
          draft.current = ''
          latest.current.advance(bookFair(cue.step))
        }
        if (latest.current.reading) onDraft(draft.current)
      }
      if (analyser) {
        analyser.getFloatTimeDomainData(pcm)
        channel.level(microphoneLevel(pcm))
      }
      if (time >= overview && !fitted) {
        fitted = true
        if (!camera.current?.current.mode && !camera.current?.current.selecting) camera.current?.fit()
      }
      show(
        time >= overview
          ? lines.length
          : Math.max(
              0,
              lines.findLastIndex(([start]) => time >= start),
            ),
      )
      progress.current.value = time
    }
    const stop = () => {
      clearInterval(timer)
      play(false)
      channel.level(0)
    }
    const start = () => {
      play(true)
      clearInterval(timer)
      timer = setInterval(tick, 40)
      tick()
    }
    function seek(i) {
      channel.clear()
      draft.current = ''
      onDraft('')
      merge = reset()
      fitted = false
      const at = lines[i]?.[0] ?? overview
      player.currentTime = at / 1000
      index = timeline.findIndex((c) => c.at >= at)
      if (index < 0) index = timeline.length
      latest.current.advance(bookFair(i))
      if (i === lines.length) camera.current?.fit()
      else camera.current?.follow()
      show(i)
      progress.current.value = at
    }
    engine.current = {
      seek,
      run() {
        if (!context && window.AudioContext) {
          context = new AudioContext()
          analyser = context.createAnalyser()
          analyser.fftSize = 2048
          pcm = new Float32Array(analyser.fftSize)
          context.createMediaElementSource(player).connect(analyser).connect(context.destination)
        }
        context?.resume()
        warn(false)
        player.play().catch((e) => {
          if (e.name !== 'AbortError') warn(true)
        })
      },
    }
    player.addEventListener('playing', start)
    player.addEventListener('pause', stop)
    return () => {
      player.removeEventListener('playing', start)
      player.removeEventListener('pause', stop)
      clearInterval(timer)
      player.pause()
      context?.close()
      channel.clear()
      onDraft('')
      onPlaying(false)
    }
  }, [channel, camera, onDraft, onPlaying])
  useEffect(() => {
    if (paused) audio.current.pause()
  }, [paused])
  return (
    <div className="voice-demo" hidden={stage} role="group" aria-label="书展现场试讲">
      <audio src="/art/book-fair.mp3" ref={audio} preload="auto" />
      <button type="button" className="voice-run" onClick={toggle}>
        {playing ? <Pause size={15} /> : done ? <RotateCcw size={15} /> : <Play size={15} />}
        {playing ? '暂停' : done ? '重新试讲' : audio.current?.currentTime ? '继续试讲' : '播放试讲'}
      </button>
      <span>{error ? '声音加载失败，请重试' : '合成旁白 · 模拟转写'}</span>
      <div ref={chapters}>
        {[...lines.map((l) => l[2]), '全图'].map((name, i) => (
          <button
            type="button"
            key={name}
            aria-current={chapter === i ? 'step' : undefined}
            onClick={() => jump(i)}
          >
            {name}
          </button>
        ))}
      </div>
      <progress ref={progress} max={49900} value={0} aria-label="试讲进度" />
    </div>
  )
}
