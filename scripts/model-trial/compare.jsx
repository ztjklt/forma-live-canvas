import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Play, Pause, RotateCcw, Scan, Focus } from 'lucide-react'
import { InfiniteStage, CanvasTools } from '../../src/InfiniteStage.jsx'
import { useFieldPlan } from '../../src/engine/useFieldPlan.js'
import './compare.css'
const audio = document.getElementById('audio'),
  { tracks, duration } = JSON.parse(document.getElementById('data').textContent)
const names = {
  ds: 'DeepSeek · 旧版现场',
  luna: 'GPT-6 Luna · none',
  sol: 'GPT-6.2 Sol · low',
  sol0: 'GPT-6 Sol · none',
}
const ids = Object.keys(tracks)
const stamp = (n) => [Math.floor(n / 60), Math.floor(n % 60)].map((i) => String(i).padStart(2, '0')).join(':')
const scenes = [
  [122, '核心分开'],
  [437, '人工岛'],
  [512, '部门承诺'],
  [551, '暂不拆迁'],
  [569, '两案比较'],
  [742, '线路数'],
  [duration, '片尾全图'],
]
function Stage({ id, time, choose, wide, epoch, jump }) {
  const list = tracks[id],
    ending = time >= duration - 0.01
  const frame = ending ? list.at(-1) : list.findLast((f) => f.at <= time * 1000)
  const graph = frame?.graph
  return (
    <section className="sheet">
      <div className="sheet-title">
        <select aria-label="本侧模型" value={id} onChange={(e) => choose(e.target.value)}>
          {ids.map((key) => (
            <option key={key} value={key}>
              {names[key]}
            </option>
          ))}
        </select>
        <span>
          {graph
            ? graph.branches.filter((b) => b.core).length + ' 个核心 · ' + graph.branches.length + ' 区'
            : '等待第一段定稿'}
        </span>
      </div>
      {graph ? (
        <View key={id + epoch} {...{ graph, wide, id, jump }} />
      ) : (
        <div className="waiting">原声开始后，等第一段话说完</div>
      )}
    </section>
  )
}
function View({ graph, wide, id, jump }) {
  const api = useRef(),
    [view, set] = useState(wide ? { fit: true } : null)
  const plan = useFieldPlan(graph, { manual: !!view, preview: true, sessionId: id })
  const listen = (key) => {
    const point = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).find((p) => p.id === key)
    if (Number.isFinite(point?.cue)) jump(point.cue, true, false)
  }
  return (
    <>
      <div className="pan">
        <InfiniteStage
          graph={plan.graph}
          view={view}
          apiRef={api}
          onSettled={plan.onSettled}
          onViewChange={set}
          onAudio={listen}
          motion={!matchMedia('(prefers-reduced-motion: reduce)').matches}
        />
      </div>
      <div className="view-tools">
        <CanvasTools graph={plan.graph} view={view} apiRef={api} />
      </div>
    </>
  )
}
function Demo() {
  const [time, update] = useState(569),
    [playing, setPlay] = useState(false),
    [message, report] = useState(''),
    [wide, fit] = useState(true),
    [epoch, reframe] = useState(0)
  const [split, pair] = useState(!matchMedia('(max-width: 740px)').matches),
    [models, change] = useState([ids[0], ids[1] || ids[0]])
  function choose(side, key) {
    const next = models.slice()
    if (key === models[1 - side]) next[1 - side] = models[side]
    next[side] = key
    change(next)
  }
  function play() {
    report('')
    audio.play().catch(() => report('请再次点播放以启用本地录音'))
  }
  function aim(on) {
    fit(on)
    reframe((v) => v + 1)
  }
  function jump(t, listen = false, on = true) {
    if (!listen) audio.pause()
    audio.currentTime = Math.min(t, duration)
    update(t)
    aim(on)
    if (listen) play()
  }
  useEffect(() => {
    const load = () => {
      audio.currentTime = 569
    }
    if (audio.readyState) load()
    else audio.onloadedmetadata = load
    audio.onplay = () => setPlay(true)
    audio.ontimeupdate = () => update(audio.currentTime)
    audio.onpause = () => setPlay(false)
    audio.onended = () => {
      update(duration)
      aim(true)
    }
    audio.onerror = () => report('无法载入原声')
  }, [])
  return (
    <div className="compare">
      <header>
        <div>
          <b>织语</b>
          <strong>模型画布对照</strong>
        </div>
        <div className="modes">
          <button aria-pressed={!split} onClick={() => pair(false)}>
            单幅
          </button>
          <button aria-pressed={split} onClick={() => pair(true)}>
            并排
          </button>
          <button aria-pressed={wide} onClick={() => aim(true)}>
            <Scan size={16} />
            全图
          </button>
          <button aria-pressed={!wide} onClick={() => aim(false)}>
            <Focus size={16} />
            跟随
          </button>
        </div>
      </header>
      <nav>
        <button onClick={() => jump(0, true, false)}>
          <RotateCcw size={15} />
          从头听
        </button>
        {scenes.map(([s, title]) => (
          <button key={s} aria-pressed={Math.abs(s - time) < 0.1} onClick={() => jump(s)}>
            {stamp(s === duration ? Math.round(s) : s)}　{title}
          </button>
        ))}
      </nav>
      <main className={split ? 'both' : ''}>
        {models.slice(0, split ? 2 : 1).map((id, i) => (
          <Stage key={i} id={id} time={time} choose={(v) => choose(i, v)} {...{ wide, epoch, jump }} />
        ))}
      </main>
      <footer>
        <div className="transport">
          <button
            aria-label={playing ? '暂停' : '播放'}
            onClick={() =>
              playing ? audio.pause() : time >= duration - 0.01 ? jump(0, true, false) : play()
            }
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <time>{stamp(time >= duration - 0.01 ? Math.round(duration) : time)}</time>
          <input
            aria-label="演讲进度"
            value={time}
            type="range"
            min="0"
            max={duration}
            step=".01"
            onChange={(e) => jump(Number(e.target.value), playing, wide)}
          />
          <time>{stamp(Math.round(duration))}</time>
          <select
            aria-label="播放速度"
            defaultValue="1"
            onChange={(e) => (audio.playbackRate = Number(e.target.value))}
          >
            {[1, 1.5, 2, 3].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </div>
        <div className="explain">
          <span>{message || '李文洁 · 一座城市的发展方向，谁说了算？'}</span>
          <span>原声配百炼存档定稿。三组新画布按实测请求耗时还原，DeepSeek 为上次现场数据。</span>
        </div>
      </footer>
    </div>
  )
}
createRoot(document.getElementById('app')).render(<Demo />)
