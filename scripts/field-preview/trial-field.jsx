import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { InfiniteStage, CanvasTools } from '../../src/InfiniteStage.jsx'
import { planField } from '../../src/engine/plan.js'
import { stabilizeField, placeCores } from '../../src/fieldLayout.js'
import './trial-field.css'

const modal = document.getElementById('canvas-modal')
const film = document.getElementById('film')
const app = createRoot(document.getElementById('canvas-app'))
const format = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, '0')).join(':')
const points = (g) => g.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
const landmarks = [
  [
    [9.5, '开场'],
    [240, '第一次归组前'],
    [245, '归组后'],
    [388, '拆分前'],
    [394, '拆分后'],
    [473, '三处重点'],
  ],
  [
    [255.5, '关系待核'],
    [460, '模拟断网'],
    [633, '同词回访'],
    [1144, '回退'],
    [1149, '恢复'],
  ],
  [
    [27.9, '案例暂存'],
    [45.3, '确认归属'],
    [76.3, '旧版修正'],
  ],
]
function layout(timeline, images, recomputed) {
  let previous
  return timeline.map(({ at, graph, review }) => {
    const change = recomputed && review
    const value = {
      ...graph,
      weights: change ? review.weights : graph.weights,
      branches: graph.branches.map((b) => ({
        ...b,
        core: change ? review.ids.includes(b.id) : b.core,
        groups: b.groups.map((g) => ({
          ...g,
          items: g.items.map((p) => {
            const item = p.image ? { ...p, image: images[p.image] } : { ...p }
            if (item.cue != null && item.cue > at) delete item.cue
            return item
          }),
        })),
      })),
    }
    const stable =
      value.engineVersion === 2
        ? stabilizeField(planField(value).graph, previous)
        : { ...value, slots: placeCores(value, previous?.slots) }
    previous = stable
    return { at, graph: stable }
  })
}
function Inspect({ index, timeline, images, final }) {
  const [recomputed, recompute] = useState(index === 0)
  const steps = useMemo(() => layout(timeline, images, recomputed), [timeline, images, recomputed])
  const end = Number.isFinite(film.duration) ? film.duration : [951, 1152, 79][index]
  const [at, setTime] = useState(final ? end : film.currentTime)
  const [view, setView] = useState(final ? { fit: true } : null)
  const [playing, setPlaying] = useState(false)
  const [speaking, setSpeaking] = useState(null)
  const [err, error] = useState('')
  const api = useRef(null),
    audio = useRef(null),
    stopAt = useRef(0)
  const now = steps.findLast((s) => s.at <= at) || steps[0]
  const graph = now.graph
  const priorities = graph.branches.filter((b) => b.core).map((b) => b.label)
  const nodes = points(graph)
  const active = nodes.find((n) => n.id === graph.activeId)
  const moving =
    at >= 239 && at < 258 && index === 0
      ? '相当于一个四口之家两顿的饭量'
      : at >= 381 && at < 407 && index === 0
        ? '为减少食物浪费贡献一份力量'
        : null
  const moved = moving && nodes.find((n) => n.text === moving)
  const parent = moved && graph.branches.find((b) => b.groups.some((g) => g.items.includes(moved)))
  function quiet() {
    if (audio.current) {
      audio.current.pause()
      audio.current.removeAttribute('src')
      audio.current.load()
      audio.current = null
    }
    setSpeaking(null)
  }
  function hear(id) {
    quiet()
    if (speaking === id) return
    const start = nodes.find((n) => n.id === id)?.cue
    if (!Number.isFinite(start)) return
    film.pause()
    const a = new Audio(film.currentSrc || film.src)
    audio.current = a
    const next = Math.min(...nodes.filter((n) => n.cue > start).map((n) => n.cue))
    stopAt.current = Math.min(next, start + 12, end)
    a.currentTime = start
    a.ontimeupdate = () => {
      if (audio.current === a && a.currentTime >= stopAt.current) quiet()
    }
    a.onended = () => {
      if (audio.current === a) quiet()
    }
    a.play().catch(() => {
      if (audio.current === a) {
        quiet()
        error('这段原声暂时无法播放')
      }
    })
    setSpeaking(id)
  }
  function play() {
    quiet()
    if (!film.paused) film.pause()
    else {
      if (at >= end) film.currentTime = 0
      film.play().catch(() => error('未能播放，请检查本地视频'))
    }
  }
  function seek(value, overview = false) {
    quiet()
    film.pause()
    film.currentTime = value
    setTime(value)
    if (overview) setView({ fit: true })
  }
  useEffect(() => {
    if (final) film.currentTime = end
    const tick = () => setTime(film.currentTime)
    const state = () => setPlaying(!film.paused)
    const escape = (e) => {
      e.preventDefault()
      if (!api.current?.back()) modal.close()
    }
    const key = (e) => {
      if (e.key === '0') api.current?.fit()
      if (e.key.toLowerCase() === 's') api.current?.select()
    }
    modal.addEventListener('cancel', escape)
    modal.addEventListener('keydown', key)
    film.addEventListener('timeupdate', tick)
    film.addEventListener('play', state)
    film.addEventListener('pause', state)
    return () => {
      film.pause()
      audio.current?.pause()
      modal.removeEventListener('cancel', escape)
      modal.removeEventListener('keydown', key)
      film.removeEventListener('timeupdate', tick)
      film.removeEventListener('play', state)
      film.removeEventListener('pause', state)
    }
  }, [])
  return (
    <section className="revisit">
      <div className="map-bar">
        <strong>织语　/　画布回看</strong>
        <div className="map-jumps">
          {landmarks[index].map(([at, label]) => (
            <button key={at} onClick={() => seek(at, label === '三处重点')}>
              {label}
            </button>
          ))}
          <button onClick={() => seek(end, true)}>全场</button>
        </div>
        {index === 0 && (
          <div className="map-weights" aria-label="画布权重">
            <button aria-pressed={!recomputed} onClick={() => recompute(false)}>
              录制原貌
            </button>
            <button aria-pressed={recomputed} onClick={() => recompute(true)}>
              复算重点
            </button>
          </div>
        )}
        <button className="map-exit" onClick={() => modal.close()}>
          回到录像 ×
        </button>
      </div>
      <div className="map-space">
        <InfiniteStage
          graph={graph}
          view={view}
          motion={!matchMedia('(prefers-reduced-motion:reduce)').matches}
          apiRef={api}
          onViewChange={setView}
          onAudio={hear}
          playing={speaking}
        />
        {!nodes.length && <div className="map-tip">等待第一句完整发言，可点播放或选择上方时刻</div>}
      </div>
      <div className="map-status">
        <b>
          {graph.branches.length} 个主题 · {nodes.length} 个要点
        </b>
        {err ? (
          <span>{err}</span>
        ) : parent ? (
          <button onClick={() => api.current?.focus(moved.id)}>
            定位「{moving}」 → {parent.label}
          </button>
        ) : (
          <span>
            {priorities.length
              ? '重点 · ' + priorities.join('、')
              : active?.text || '点选核心、拖动画布，按 S 框选切片'}
          </span>
        )}
        <div className="map-tools">
          <CanvasTools apiRef={api} graph={graph} view={view} />
        </div>
      </div>
      <div className="map-play">
        <button onClick={play}>{playing ? '暂停' : '播放'}</button>
        <time>{format(at)}</time>
        <input
          aria-label="画布回放进度"
          type="range"
          min="0"
          max={end}
          step="0.05"
          value={at}
          onChange={(e) => seek(+e.target.value)}
        />
        <time>{format(end)}</time>
      </div>
    </section>
  )
}
let key = 0
window.inspectGraph = (index, timeline, images, final) => {
  film.pause()
  modal.showModal()
  app.render(<Inspect key={++key} {...{ index, timeline, images, final }} />)
}
modal.addEventListener('close', () => app.render(null))
