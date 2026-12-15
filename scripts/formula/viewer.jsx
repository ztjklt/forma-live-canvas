import React, { useRef, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowUpRight,
  Play,
  Grid2X2,
  ZoomIn,
  ZoomOut,
  Scan,
  Focus,
  ScanLine,
  Download,
  Radio,
} from 'lucide-react'
import { InfiniteStage, saveInfiniteSlice } from '../../src/InfiniteStage.jsx'
import { stabilizeField } from '../../src/fieldLayout.js'
import { planField } from '../../src/engine/plan.js'
import './viewer.css'

const { chapters, frames, cues } = JSON.parse(document.getElementById('projection-data').textContent)
let previous
const timeline = frames.map(({ at, graph }) => {
  previous = stabilizeField(planField(graph).graph, previous)
  return { at: at / 1000, graph: previous }
})
const clock = (t) => [Math.floor(t / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, '0')).join(':')
const files = ['公式与画布.mp4', '纯画布.mp4']
function Review() {
  const movie = useRef(),
    api = useRef(),
    sound = useRef()
  const [at, time] = useState(0),
    [mode, show] = useState(0),
    [view, pan] = useState(null),
    [speaking, hear] = useState(null)
  const [error, fail] = useState(''),
    [saving, save] = useState(false)
  const graph = (timeline.findLast((f) => f.at <= at) || timeline[0]).graph
  const nodes = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  const index = chapters.findLastIndex((c) => c.at <= at)
  const chapter = chapters[index]
  function stop() {
    const a = sound.current
    if (a) {
      a.pause()
      a.removeAttribute('src')
      a.load()
      sound.current = null
    }
    hear(null)
  }
  function listen(id) {
    stop()
    if (id === speaking) return
    const start = nodes.find((n) => n.id === id)?.cue
    if (start == null) return
    const end = cues.find((c) => c[0] === start)?.[1] ?? start + 16
    const a = new Audio(files[0])
    sound.current = a
    a.currentTime = start
    a.ontimeupdate = () => {
      if (sound.current === a && a.currentTime >= end) stop()
    }
    a.onended = stop
    hear(id)
    a.play().catch(() => {
      if (sound.current === a) {
        stop()
        fail('原声无法播放，请确认录屏和回看文件放在同一目录。')
      }
    })
  }
  function change(next, when = at, play = false) {
    stop()
    fail('')
    const el = movie.current
    el.pause()
    if (next !== 2) {
      if (el.getAttribute('src') !== files[next]) el.src = files[next]
      el.currentTime = when
      if (play) el.play().catch(() => fail('请用播放键继续，或直接打开本地录像。'))
    }
    if (next === 2 && when === 0) when = 439
    time(when)
    show(next)
    pan(next === 2 && when >= 486 ? { fit: true } : null)
  }
  const canvas = mode === 2
  const controls = [
    ['全图', Scan, () => api.current.fit()],
    ['聚焦', Focus, () => api.current.follow()],
    ['放大', ZoomIn, () => api.current.zoom(1.23)],
    ['缩小', ZoomOut, () => api.current.zoom(1 / 1.23)],
    ['框选', ScanLine, () => api.current.select()],
    [
      saving ? '导出中' : '存图',
      Download,
      async () => {
        if (saving) return
        save(true)
        try {
          await saveInfiniteSlice(graph, api.current)
        } catch {
          fail('未能导出，请确认取景没有变化后再试一次。')
        } finally {
          save(false)
        }
      },
    ],
  ]
  useEffect(() => {
    const exit = (e) => {
      if (e.key === 'Escape' && canvas && !api.current?.current?.selecting) change(0)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [at, canvas])
  return (
    <main>
      <header>
        <div className="brand">
          <Radio size={22} />
          织语<span>视觉引擎实测</span>
        </div>
        <a
          href="https://www.ted.com/podcasts/tedinchinese-transcripts-johnli2021"
          target="_blank"
          rel="noreferrer"
        >
          TED 中文 · John Li <ArrowUpRight size={15} />
        </a>
      </header>
      <div className="heading">
        <h1>用数学来反抗内卷</h1>
        <div className="tabs">
          {['听写与画布', '纯投影', '交互画布'].map((label, i) => (
            <button key={i} aria-pressed={mode === i} onClick={() => change(i)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="watch">
        <section>
          <div className={canvas ? 'stage interactive' : 'stage'}>
            <video
              ref={movie}
              src={files[0]}
              controls
              playsInline
              preload="metadata"
              poster="公式预览.jpg"
              hidden={canvas}
              onTimeUpdate={(e) => {
                if (!canvas) time(e.currentTarget.currentTime)
              }}
              onError={() => fail('未能加载本地录像，请确认 MP4 与回看文件在同一目录。')}
            />
            {canvas && (
              <InfiniteStage
                graph={graph}
                view={view}
                apiRef={api}
                onViewChange={pan}
                onAudio={listen}
                playing={speaking}
                motion
              />
            )}
          </div>
          <div className="note">
            {canvas ? (
              <>
                <span>
                  {clock(at)} · {graph.branches.length} 个话题
                </span>
                <div className="controls">
                  {controls.map(([t, Icon, fn]) => (
                    <button key={t} title={t} aria-label={t} onClick={fn}>
                      <Icon size={18} />
                      <span>{t}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <span>{at === 0 ? '封面选自 07:19，播放从演讲片段开头开始。' : chapter.note}</span>
                <button onClick={() => change(2)}>
                  <Grid2X2 size={16} />
                  {at === 0 ? '查看封面画布' : '进入此刻画布'}
                </button>
              </>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
        <aside>
          <div className="label">
            演讲进度 <time>08:14</time>
          </div>
          <nav>
            {chapters.map((c, i) => (
              <button
                key={i}
                aria-current={index === i}
                onClick={() => change(mode, canvas ? c.inspect : c.at, !canvas)}
              >
                <time>{clock(canvas ? c.inspect : c.at)}</time>
                <span>{c.name}</span>
                {index === i ? <ArrowRight size={17} /> : null}
              </button>
            ))}
          </nav>
          <button className="jump" onClick={() => change(0, 362, true)}>
            <Play size={16} fill="currentColor" />
            从圆的公式看起
          </button>
        </aside>
      </div>
      <footer>
        {canvas
          ? '拖动画布、滚轮缩放，点击节点可聚焦。播放键回听对应的原始发言段。'
          : '百炼实时听写 · DeepSeek 整理 · 本地公式校验与排版'}
        <span>原片 08:02–16:16 · 按实际返回时序回放 · 含一次断线续跑</span>
      </footer>
    </main>
  )
}
createRoot(document.getElementById('review')).render(<Review />)
