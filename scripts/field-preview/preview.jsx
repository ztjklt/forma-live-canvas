import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Play,
  Pause,
  Undo2,
  Scan,
  ScanLine,
  Maximize,
  Minimize,
  Plus,
  Minus,
  AudioLines,
  Focus,
} from 'lucide-react'
import { InfiniteStage } from '../../src/InfiniteStage.jsx'
import './preview.css'

const { graph, events, mark, transcript, timeline, photos } = JSON.parse(
  document.getElementById('data').textContent,
)
const duration = timeline ? 947.85 : 940.3
const sound = document.getElementById('talk')
const fmt = (t) =>
  String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t) % 60).padStart(2, '0')
function App() {
  const [view, setView] = useState({ fit: true }),
    [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [full, setFull] = useState(false)
  const [show, setShow] = useState(true)
  const [voice, setVoice] = useState(null)
  const controller = useRef(null),
    end = useRef(null),
    browsing = useRef(true)
  // During reference playback freeze the graph at the point of selection.
  // Seeking a quote must not rewind the board or remove later nodes.
  const [clock, setClock] = useState(null)
  const frame = timeline && clock !== null ? timeline.findLast((f) => f.at <= clock).graph : graph
  const at = events.findLast((e) => e.at <= time)
  const activeId = voice || (timeline ? frame.activeId : at?.id || 'screen')
  const board = useMemo(
    () => ({
      ...frame,
      activeId,
      branches: !timeline
        ? frame.branches
        : frame.branches.map((b) => ({
            ...b,
            groups: b.groups.map((g) => ({
              ...g,
              items: g.items.map((n) => ({ ...n, tag: fmt(n.cue), image: photos[n.image] })),
            })),
          })),
    }),
    [frame, activeId],
  )
  const points = useMemo(() => board.branches.flatMap((b) => b.groups.flatMap((g) => g.items)), [board])
  function getEvent(id) {
    if (!timeline) return events.find((e) => e.id === id)
    const n = points.find((n) => n.id === id)
    return n?.cue != null ? { id, at: n.cue, end: n.end } : undefined
  }
  const source = getEvent(view?.focusId)
  const caption = transcript.findLast((t) => t.at <= time && t.end >= time)
  function toggle() {
    end.current = null
    setVoice(null)
    if (playing) sound.pause()
    else {
      browsing.current = false
      if (!time || sound.ended || (clock === null && timeline)) {
        sound.currentTime = 0
        setClock(0)
        controller.current.follow()
      } else if (timeline) {
        sound.currentTime = clock
      }
      sound.play().catch(() => setPlaying(false))
    }
  }
  function hear(id) {
    const event = getEvent(id)
    if (!event) return
    if (playing && voice === id) {
      sound.pause()
      return
    }
    browsing.current = true
    end.current = event.end
    sound.currentTime = event.at
    setVoice(id)
    setTime(event.at)
    sound.play().catch(() => setPlaying(false))
  }
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else if (full) setFull(false)
    else if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen().catch(() => setFull(true))
    else setFull(true)
  }
  useEffect(() => {
    let timer, raf
    const wake = () => {
      setShow(true)
      clearTimeout(timer)
      timer = setTimeout(() => setShow(false), 2650)
    }
    function tick() {
      if (sound.paused) return
      const t = sound.currentTime
      if (end.current != null && t >= end.current) {
        sound.pause()
        return
      }
      setTime(t)
      if (timeline && !browsing.current && end.current === null) setClock(t)
      if (!sound.paused) raf = requestAnimationFrame(tick)
    }
    function play() {
      cancelAnimationFrame(raf)
      setPlaying(true)
      tick()
    }
    function pause() {
      cancelAnimationFrame(raf)
      setPlaying(false)
      setVoice(null)
      end.current = null
    }
    const change = () => {
      setFull(!!document.fullscreenElement)
      wake()
    }
    sound.addEventListener('play', play)
    sound.addEventListener('pause', pause)
    document.addEventListener('fullscreenchange', change)
    window.addEventListener('pointermove', wake)
    window.addEventListener('pointerdown', wake)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      sound.removeEventListener('play', play)
      sound.removeEventListener('pause', pause)
      document.removeEventListener('fullscreenchange', change)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('pointerdown', wake)
    }
  }, [])
  useEffect(() => {
    function key(e) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT') return
      const c = controller.current
      const act = {
        s: () => c.select(),
        0: () => c.fit(),
        escape: () => {
          if (!c.back() && full && !document.fullscreenElement) setFull(false)
        },
        f: fullscreen,
        '+': () => c.zoom(1.24),
        '=': () => c.zoom(1.24),
        '-': () => c.zoom(0.81),
        ' ': toggle,
      }[e.key.toLowerCase()]
      if (act) {
        e.preventDefault()
        act()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function all() {
    if (timeline) {
      browsing.current = true
      sound.pause()
      setClock(null)
      setVoice(null)
      end.current = null
      sound.currentTime = 0
      setTime(0)
    }
    controller.current.fit()
  }
  const label = board.branches.length + ' 个主题　' + points.length + ' 个要点'
  const Icon = playing ? Pause : Play
  return (
    <main className={'demo' + (full ? ' projection' : '') + (!show ? ' quiet' : '')}>
      <header>
        <div>
          <img src={mark} />
          <b>织语</b>
          <i />
          无聊与灵感
        </div>
        <small>Manoush Zomorodi　·　TED 中文配音{timeline ? '　·　逐句回放' : ''}</small>
        <div>
          {' '}
          {timeline && (
            <button className="reset-film" onClick={all} title="停止回放，查看全部整理结果">
              完整画布
            </button>
          )}
          <span className="range-hint">
            {view?.fit
              ? '全图'
              : view?.region
                ? '框选区域'
                : view?.focusId
                  ? '局部取景'
                  : !view
                    ? '跟随发言'
                    : '自由取景'}
          </span>
          <button onClick={fullscreen} aria-label={full ? '退出全屏' : '全屏'}>
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </header>
      <section className="scene">
        <InfiniteStage
          graph={board}
          view={view}
          motion
          apiRef={controller}
          onViewChange={setView}
          onAudio={hear}
          playing={voice}
        />
      </section>
      <footer>
        <div className="transport">
          <button
            className="play"
            onClick={toggle}
            title="播放或暂停整场演讲"
            aria-label={playing ? '暂停' : '播放整场演讲'}
          >
            <Icon size={16} fill="currentColor" />
          </button>
          <span>{fmt(time)}</span>
          <input
            type="range"
            min="0"
            max={duration}
            step=".1"
            value={time}
            aria-label="演讲进度"
            onChange={(e) => {
              const v = +e.target.value
              setVoice(null)
              end.current = null
              sound.currentTime = v
              setTime(v)
              if (timeline) {
                browsing.current = false
                setClock(v)
                if (clock === null) controller.current.follow()
              }
            }}
          />
          <span>{fmt(duration)}</span>
        </div>
        <div className="actions">
          <button
            title="返回上一个取景 · Esc"
            onClick={() => controller.current.back()}
            aria-label="返回上一个取景"
          >
            <Undo2 />
          </button>
          <button
            onClick={() => controller.current.fit()}
            aria-pressed={!!view?.fit}
            title="查看所有核心 · 0"
          >
            <Scan />
            全图
          </button>
          <button onClick={() => controller.current.select()} title="按 S 或按住 Shift 拖动">
            <ScanLine />
            框选切片
          </button>
          <button onClick={() => controller.current.follow()} aria-pressed={!view} title="跟随发言">
            <Focus />
            跟随发言
          </button>
          <i />
          <button onClick={() => controller.current.zoom(0.8)} aria-label="缩小">
            <Minus />
          </button>
          <button onClick={() => controller.current.zoom(1.25)} aria-label="放大">
            <Plus />
          </button>
        </div>
        <div className="context">
          {source && !playing ? (
            <button className="listen" onClick={() => hear(source.id)}>
              <AudioLines />
              听原话 · {fmt(source.at)}
            </button>
          ) : (
            <span>{label}</span>
          )}
        </div>
      </footer>
      {playing && caption && <output>{caption.text}</output>}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
