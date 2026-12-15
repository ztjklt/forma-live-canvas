import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Play, Pause, Scan, ScanLine, Focus, ArrowRight, Undo2, Maximize } from 'lucide-react'
import { InfiniteStage } from '../../src/InfiniteStage.jsx'
import { layoutField, enclose } from '../../src/fieldLayout.js'
import './comparison.css'

const { frames, transcript, photos, finals } = JSON.parse(document.getElementById('review').textContent)
const audio = document.getElementById('talk')
const movie = location.hash === '#movie'
const fmt = (t) => [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':')
function App() {
  const [time, at] = useState(603),
    [playing, play] = useState(false),
    [old, showOld] = useState(false)
  const [view, update] = useState(null),
    [duration, length] = useState(947.85)
  const [error, setError] = useState('')
  const api = useRef()
  const tick = frames.findLast((f) => f.at <= time) || frames[0]
  const cue = transcript.findLast((s) => s.at <= time && s.end >= time)
  const graph = useMemo(() => {
    const g = old ? tick.graph : tick.next || tick.graph
    return {
      ...g,
      activeId: old ? g.activeId : tick.focus,
      branches: g.branches.map((b) => ({
        ...b,
        groups: b.groups.map((group) => ({
          ...group,
          items: group.items.map((p) => ({ ...p, image: photos[p.image], tag: fmt(p.cue) })),
        })),
      })),
    }
  }, [tick, old])
  // Frame the entire disputed set in the reviewer only. Switch back to the
  // normal camera the moment the reviewer pans, zooms or selects a new region.
  const crop = useMemo(() => {
    if (old || !tick.group.length) return null
    const world = layoutField(graph)
    const ids = [...tick.group, world.byId.get(tick.focus).owner]
    const box = enclose(
      ids.map((id) => world.byId.get(id)),
      35,
    )
    const others = ids.map((id) => ':not([data-id="' + CSS.escape(id) + '"])').join('')
    return {
      view: { region: { ...box, w: Math.max(1040, box.w), h: Math.max(542, box.h) } },
      css: '.field-node' + others + ',.field-zone{opacity:.075;}',
    }
  }, [graph, old, tick])
  function seek(t) {
    audio.currentTime = t
    at(t)
    update(null)
  }
  function toggle() {
    if (!audio.paused) return audio.pause()
    if (audio.ended) seek(0)
    setError('')
    audio.play().catch(() => setError('音频未能播放，请重新打开本地文件'))
  }
  useEffect(() => {
    if (movie) {
      window.advanceReview = (t) => flushSync(() => at(t))
      return
    }
    let raf
    const animate = () => {
      at(audio.currentTime)
      if (!audio.paused) raf = requestAnimationFrame(animate)
    }
    const loaded = () => {
      if (Number.isFinite(audio.duration)) length(audio.duration)
    }
    audio.onloadedmetadata = loaded
    if (audio.readyState) loaded()
    audio.currentTime = 603
    audio.onplay = () => {
      play(true)
      animate()
    }
    audio.onpause = () => {
      play(false)
      cancelAnimationFrame(raf)
    }
    function key(e) {
      if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'Escape') api.current.back()
      if (e.code === 'KeyS') api.current.select()
      if (e.code === 'Digit0') api.current.fit()
      if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      cancelAnimationFrame(raf)
    }
  }, [])
  const changed = ['hold', 'explain', 'resume', 'introduce'].includes(tick.mode)
  return (
    <main className={movie ? 'movie' : ''}>
      <header>
        <div className="mast">
          <i />
          织语 <span>无聊与灵感　/　原速复盘</span>
        </div>
        <div className="badge">{movie ? '并行核对' : '离线核对 · ' + finals + ' 条定稿'}</div>
        {!movie && (
          <div className="pair">
            {['历史画布', '新版建议'].map((v, i) => (
              <button key={v} aria-pressed={old === !i} onClick={() => showOld(!i)}>
                {v}
              </button>
            ))}
          </div>
        )}
        <time>{fmt(time)}</time>
      </header>
      <div className="inspector" data-mode={tick.mode}>
        <div className="context">
          <small>历史画布</small>
          <b>{tick.legacy}</b>
        </div>
        <ArrowRight className="sep" size={26} />
        <div className="context advice">
          <small>新版建议</small>
          <b>{tick.proposed}</b>
        </div>
        <div className="why">
          <small>{changed ? '判断依据' : tick.mode === 'agree' ? '归属一致' : '当前状态'}</small>
          <b>{tick.reason}</b>
        </div>
      </div>
      <section>
        {!view && crop && <style>{crop.css}</style>}
        <InfiniteStage
          graph={graph}
          view={view || crop?.view || null}
          apiRef={api}
          onViewChange={update}
          motion={!movie || time > 605 || time < 602}
        />
        {!movie && (
          <nav>
            <button title="跟随" aria-label="跟随" aria-pressed={!view} onClick={() => update(null)}>
              <Focus />
            </button>
            <button title="全图 · 0" aria-label="全图" onClick={() => api.current.fit()}>
              <Scan />
            </button>
            <button title="框选 · S" aria-label="框选" onClick={() => api.current.select()}>
              <ScanLine />
            </button>
            <button title="返回 · Esc" aria-label="返回" onClick={() => api.current.back()}>
              <Undo2 />
            </button>
          </nav>
        )}
      </section>
      <div className="subtitle">
        <span>原声字幕</span>
        <span>{error || cue?.text || (time > 940 ? '演讲结束，等待整理完成' : '')}</span>
      </div>
      {!movie && (
        <footer>
          <button className="play" aria-label={playing ? '暂停' : '播放'} onClick={toggle}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <div className="jumps">
            {[
              ['开场', 0],
              ['转场', 603],
              ['楼梯', 626],
              ['结论', 643],
              ['修正', 675],
              ['数字', 750],
            ].map(([t, to]) => (
              <button key={to} onClick={() => seek(to)}>
                {t}
              </button>
            ))}
          </div>
          <input
            aria-label="按原速回放"
            type="range"
            min={0}
            max={duration}
            step={0.01}
            value={time}
            onChange={(e) => seek(+e.target.value)}
          />
          <span>{fmt(duration)}</span>
          <button
            aria-label="全屏"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen?.()
            }
          >
            <Maximize size={17} />
          </button>
        </footer>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
