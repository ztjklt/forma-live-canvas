import React, { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Play, Pause, RotateCcw, BookOpen, Scan, CornerUpLeft, Network, Split } from 'lucide-react'
import { InfiniteStage, CanvasTools } from '../../src/InfiniteStage.jsx'
import { useFieldPlan } from '../../src/engine/useFieldPlan.js'
import './replay.css'

const voice = document.querySelector('#voice')
const { frames, duration, credit } = JSON.parse(document.querySelector('#recording').textContent)
const revisit = (f) => f.graph.branches.find((b) => (b.collection || b.revisit) && b.id === f.graph.activeId)
const back = frames.find(revisit)
const card = frames.find((f) => Object.keys(f.graph.resources || {}).length)
const topic = card && Object.entries(card.graph.resources)[0]
const cores = (f) => f.graph.branches.filter((b) => b.core)
const multiple = frames.find((f) => cores(f).length >= 2)
const bridge = frames.find((f) => f.graph.bridge?.verified)
const contrast = frames.find((f) => f.graph.links?.some((e) => e.kind === 'compare' || e.kind === 'rebut'))
const arrival = (frame) => Math.min(duration, frame.at / 1000 + 0.2)
const cue = new URLSearchParams(location.hash.slice(1))
const requested = Number(cue.get('at'))
const initial =
  cue.has('at') && Number.isFinite(requested)
    ? Math.max(0, Math.min(requested, duration - 0.05))
    : arrival(multiple || contrast || back || card || frames[0])
const stamp = (seconds) =>
  [Math.floor(seconds / 60), Math.floor(seconds) % 60].map((n) => String(n).padStart(2, '0')).join(':')
function Surface({ graph, view, setView, api, jump, mode }) {
  const planned = useFieldPlan(graph, { manual: !!view, sessionId: mode, preview: true })
  function hear(id) {
    const note = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).find((p) => p.id === id)
    if (Number.isFinite(note?.cue)) jump(note.cue, null, true)
  }
  return (
    <InfiniteStage
      graph={planned.graph}
      view={view}
      motion={!matchMedia('(prefers-reduced-motion: reduce)').matches}
      onViewChange={setView}
      onSettled={planned.onSettled}
      apiRef={api}
      onAudio={hear}
    />
  )
}
function Preview() {
  const api = useRef()
  const [time, update] = useState(initial)
  const [view, setView] = useState(cue.get('view') === 'map' ? { fit: true } : null)
  const [playing, play] = useState(false)
  const [mode, reset] = useState(0)
  const [error, report] = useState('')
  const frame = frames.findLast((f) => f.at <= time * 1000) || frames[0]
  const graph = frame.graph
  const start = () => voice.play().catch(() => report('请点播放按钮启用原声'))
  function jump(seconds, next = null, listen = false) {
    if (!listen) voice.pause()
    setView(next)
    reset((k) => k + 1)
    voice.currentTime = seconds
    update(seconds)
    if (listen) start()
  }
  useEffect(() => {
    let timer
    function tick() {
      update(voice.currentTime)
      if (!voice.paused) timer = requestAnimationFrame(tick)
    }
    voice.onplay = () => {
      report('')
      play(true)
      cancelAnimationFrame(timer)
      tick()
    }
    voice.onpause = () => {
      play(false)
      cancelAnimationFrame(timer)
      update(voice.currentTime)
    }
    voice.onended = () => {
      setView({ fit: true })
      update(duration)
    }
    const ready = () => {
      if (!playing && !voice.currentTime) voice.currentTime = initial
    }
    if (voice.readyState) ready()
    else voice.onloadedmetadata = ready
    return () => {
      cancelAnimationFrame(timer)
    }
  }, [])
  return (
    <div className="playback">
      <header className="bar">
        <b>织语</b>
        <h1>{graph.title}</h1>
        <span className="mode">
          {view ? '自由浏览' : '跟随发言'}　·　{graph.branches.length} 个分区　·　{cores(frame).length} 个核心
        </span>
      </header>
      <nav aria-label="原声章节">
        <button onClick={() => jump(0, null, true)}>
          <RotateCcw />
          从头听
        </button>
        {contrast && (
          <button onClick={() => jump(arrival(contrast))}>
            <Split />
            {stamp(arrival(contrast))}　观点对照
          </button>
        )}
        {multiple && (
          <button onClick={() => jump(arrival(multiple))}>
            <Network />
            {stamp(arrival(multiple))}　多个核心
          </button>
        )}
        {bridge && bridge !== contrast && (
          <button onClick={() => jump(arrival(bridge))}>
            <Split />
            {stamp(arrival(bridge))}　跨区{bridge.graph.bridge.label}
          </button>
        )}
        {back && (
          <button onClick={() => jump(arrival(back))}>
            <CornerUpLeft />
            {stamp(arrival(back))}　回到{revisit(back).label}
          </button>
        )}
        {card && (
          <button onClick={() => jump(card.at / 1000 + 0.12, { focusId: topic[0] })}>
            <BookOpen />
            {stamp(Math.ceil(card.at / 1000))}　{topic[1][0].name}资料
          </button>
        )}
        <button onClick={() => jump(duration - 0.5, { fit: true })}>
          <Scan />
          结尾全图
        </button>
      </nav>
      <main>
        <Surface graph={graph} view={view} setView={setView} api={api} jump={jump} mode={mode} />
      </main>
      <footer className="controls">
        <div className="transport">
          <button
            className="toggle"
            aria-label={playing ? '暂停原声' : '播放原声'}
            onClick={() => (playing ? voice.pause() : start())}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <time>{stamp(time)}</time>
          <input
            aria-label="原声进度"
            type="range"
            min="0"
            max={duration}
            step=".05"
            value={time}
            onChange={(e) => jump(Number(e.target.value), view?.fit ? { fit: true } : null, playing)}
          />
          <time>{stamp(Math.round(duration))}</time>
        </div>
        <div className="toolbox">
          <CanvasTools view={view} graph={graph} apiRef={api} />
        </div>
        <div className="credit">
          {error || '原声回放 · 可拖动画布，点开节点或框选切片'}
          <span>{credit}</span>
        </div>
      </footer>
    </div>
  )
}
createRoot(document.querySelector('#app')).render(<Preview />)
