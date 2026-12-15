import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Scan,
  ScanLine,
  Play,
  Pause,
  Undo2,
  X,
  Check,
  Maximize,
  Minimize,
  Download,
  ArrowRight,
} from 'lucide-react'
import { InfiniteStage, saveInfiniteSlice } from '../../src/InfiniteStage.jsx'
import { useFieldPlan } from '../../src/engine/useFieldPlan.js'
import { modules, chapters, work } from './content.mjs'
import { guideLayout } from './lenses.js'
import './guide.css'

const { graph, ids, samples, rows, report, voice, photos } = JSON.parse(
  document.getElementById('record').textContent,
)
for (const frame of samples.flat())
  for (const list of Object.values(frame.graph.resources || {}))
    for (const c of list) if (c.image) c.image.src = photos[c.image.src]
const grouped = new Map()
for (const m of modules) {
  const v = ids[m.id]
  for (const k of [v.hub, ...v.points]) grouped.set(k, m.id)
}
const guide = guideLayout(ids)
const total = voice.reduce((n, t) => n + t.duration, 0)
const stamp = (v) => [Math.floor(v / 60), Math.floor(v % 60)].map((x) => String(x).padStart(2, '0')).join(':')
const byId = (id) => modules.find((m) => m.id === id)
const labels = [
  ['map', '架构全图'],
  ['road', '三个问题'],
  ['sample', '原声实测'],
  ['audit', '关系复盘'],
]
const count = (fn) => rows.filter(fn).length
const indexOf = (mode, id) => voice.findIndex((t) => t.mode === mode && t.id === id)
const mapUrl = (revised, t) =>
  '../证据与多核心实录/' + (revised ? '修订版离线复算' : '可交互画布') + '.html#at=' + t + '&view=map'
function Part({ m, go }) {
  return (
    <div className="content" key={m.id}>
      <h2>{m.question}</h2>
      <p>{m.text}</p>
      <h3>已经做到</h3>
      <p>{m.done}</p>
      <h3 className="umber">仍有缺口</h3>
      <p>{m.gap}</p>
      <h3>下一步</h3>
      <p>{m.next}</p>
      {m.check && (
        <p className="check">
          <Check size={16} />
          {m.check}
        </p>
      )}
      <div className="related">
        <button onClick={() => go('sample', m.at)}>
          看 {stamp(chapters[m.at].time)} 的画布 <ArrowRight size={15} />
        </button>
        {m.id === 'relation' && (
          <button onClick={() => go('audit')}>
            逐条复盘 <ArrowRight size={15} />
          </button>
        )}
      </div>
      <details>
        <summary>对应代码</summary>
        {m.files.map((n) => (
          <a key={n} href={'../../' + n} target="_blank" rel="noopener">
            {n}
            <ArrowUpRight size={14} />
          </a>
        ))}
      </details>
    </div>
  )
}
function Audit({ go }) {
  const [filter, select] = useState('成立')
  const filt = [
    ['成立', (v) => v.grade === 'valid'],
    ['线索', (v) => v.grade === 'weak'],
    ['不成立', (v) => v.grade === 'invalid'],
    ['全部', () => true],
  ]
  return (
    <div className="content audit">
      <h2>13 条提议，6 条有依据</h2>
      <p>
        第三轮有 21 次关系复核，9 次没有提议。逐条复看后，6 条成立，3 条只够作线索，4
        条不成立。还没有独立双人盲标。
      </p>
      <div className="totals">
        {[
          [count((c) => c.added), '现场新增'],
          [count((c) => c.revisedAdded), '离线复算新增'],
          [count((c) => c.existing), '原图已有'],
        ].map(([n, s]) => (
          <div key={s}>
            <b>{n}</b>
            {s}
          </div>
        ))}
      </div>
      <p>
        <strong>独立复核新增的跨核心关系为 0 条。</strong>{' '}
        片尾的两条跨区语义关系由其他路径建立。录后补回了收益与代价的对照，以及总数与子集的包含。
      </p>
      <div className="filters">
        {filt.map(([n, fn]) => (
          <button aria-pressed={filter === n} key={n} onClick={() => select(n)}>
            {n} {count(fn)}
          </button>
        ))}
      </div>
      {rows.filter(filt.find(([n]) => filter === n)[1]).map((c) => (
        <details className="item" key={c.n}>
          <summary>
            #{c.n}　{stamp(c.at)}　{c.kind} · {c.status}
          </summary>
          <p>
            {c.a} {['对照', '并列'].includes(c.kind) ? '↔' : '→'} {c.b}
          </p>
          <p>{c.why}</p>
          <strong>离线复算 · {c.revised}</strong>
          <a href={mapUrl(false, c.at)} target="_blank" rel="noopener">
            查看这一刻 <ArrowUpRight size={14} />
          </a>
        </details>
      ))}
      <details>
        <summary>上一版的 17 条怎么了？</summary>
        <p>
          当时把分组和关系放在同一个请求中。17 条进入核验的提议只有 11
          条当时跨区，也有重复和把讲述顺序误作步骤的情况。零新增不能解释成模型全错或核验器全错。现在两路复核分开，选点、引文、方向和重复分别记录。
        </p>
      </details>
    </div>
  )
}
function Trials({ id, revised, go }) {
  const c = chapters[id]
  return (
    <div className="content sample" key={id}>
      <div className="switch">
        <button onClick={() => go('sample', id)} aria-pressed={!revised}>
          第三轮现场
        </button>
        <button onClick={() => go('revised', id)} aria-pressed={revised}>
          修订后复算
        </button>
      </div>
      <h2>
        {stamp(c.time)}　{c.title}
      </h2>
      <p>
        {revised
          ? [
              '复算保留原来三条要点。核验器调整的是关系，不会补造原声里没有的内容。',
              '复算保留两个核心和原声时间。',
              '这段话在提炼时就被拦下，后续调整关系与构图无法找回它。',
              '湿地一侧由全国填海规划改为加强滨海湿地保护，旧城一侧仍只能选到线路穿过历史街区。',
              '核验器新增了总数和子集的核对。可以找到十一条与其中四条的包含关系，仍在原分区内。',
              '修订没有增减要点、核心和分区。关系复核由新增 3 条变成新增 5 条，另 1 条归为已有。',
            ][id]
          : c.note}
      </p>
      <div className="jumps">
        {chapters.map((item, i) => (
          <button key={i} aria-current={id === i} onClick={() => go(revised ? 'revised' : 'sample', i)}>
            <time>{stamp(item.time)}</time>
            {item.title}
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
      <h3>同一场演讲的历次实测</h3>
      <table>
        <thead>
          <tr>
            <th>版本</th>
            <th>双核心</th>
            <th>换区</th>
            <th>提议</th>
            <th>新增</th>
          </tr>
        </thead>
        <tbody>
          {report.map((r, i) => (
            <tr key={i}>
              <td>{['上一版', '第一轮', '第二轮', '第三轮'][i]}</td>
              <td>{stamp(r.first)}</td>
              <td>{r.shifts}</td>
              <td>{r.count}</td>
              <td>{r.added}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>双核心为首次出现时间。换区按要点累计。上一版含分组复核，三轮新实测单列 Pro 关系复核。</small>
      <a href={mapUrl(revised, c.time)} target="_blank" rel="noopener">
        打开同刻完整原声画布 <ArrowUpRight size={14} />
      </a>
    </div>
  )
}
function App() {
  const [page, setPage] = useState({ mode: 'map', id: '' })
  const [view, viewAt] = useState({ fit: true })
  const [step, toStep] = useState(-1),
    [playing, play] = useState(false),
    [full, enlarge] = useState(false),
    [error, warn] = useState('')
  const api = useRef(),
    sound = useRef(),
    progress = useRef(),
    panel = useRef()
  const { mode, id } = page
  const revised = mode === 'revised',
    sample = mode === 'sample' || revised,
    route = mode === 'road',
    audit = mode === 'audit'
  const selected = mode === 'part' ? byId(id) : null
  const frame = sample ? samples[+revised][id].graph : graph
  const story = useFieldPlan(frame, {
    manual: !!view,
    sessionId: sample ? 'reference' : 'presentation',
    preview: true,
  })
  const art = story.graph
  const inTour = step >= 0
  const music = voice[step]
  const auto = () => {
    const a = sound.current
    a.play()
      .then(() => {
        if (!a.paused) play(true)
      })
      .catch((e) => {
        if (e.name !== 'AbortError') {
          play(false)
          warn('请再次点播放，或用左右键翻看')
        }
      })
  }
  function stop() {
    sound.current.pause()
    play(false)
    toStep(-1)
  }
  function go(mode, id = '', fromTour = false) {
    if (!fromTour) stop()
    if (mode === 'sample' && id === '') id = 3
    setPage({ mode, id })
    viewAt({
      fit: true,
      route: mode === 'road',
      audit: mode === 'audit',
      part: mode === 'part' ? id : undefined,
    })
    panel.current?.scrollTo(0, 0)
    warn('')
  }
  function jump(n, run = true) {
    if (n >= voice.length) {
      stop()
      return
    }
    const i = Math.max(0, n)
    const s = voice[i]
    const a = sound.current
    a.pause()
    a.src = s.src
    a.currentTime = 0
    toStep(i)
    go(s.mode, s.id, true)
    play(false)
    if (run) auto()
  }
  function toggle() {
    if (!inTour) jump(0)
    else if (playing) {
      sound.current.pause()
      play(false)
    } else auto()
  }
  function change(v) {
    if (inTour) stop()
    viewAt(v)
  }
  function focus(hit) {
    if (sample) return
    const next = grouped.get(hit)
    if (!next) return
    // A tap in the overview opens the chapter. Once inside the chapter,
    // its individual notes use the normal camera for closer reading.
    if (!selected || selected.id !== next) go('part', next)
  }
  function reset() {
    if (sample) viewAt({ fit: true })
    else go('map')
  }
  function back() {
    if (inTour) {
      stop()
      return
    }
    if (!view?.fit) {
      if (!api.current.back()) go(mode, id)
      return
    }
    go('map')
  }
  useEffect(() => {
    const handler = (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.target.closest('input,textarea')) return
      if (e.key === 'Escape') back()
      else if (e.key === '0') reset()
      else if (e.key.toLowerCase() === 's') api.current?.select()
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        const start = inTour ? step : indexOf(mode, id)
        jump(Math.max(0, Math.min(voice.length - 1, start + (e.key === 'ArrowLeft' ? -1 : 1))), playing)
      } else if (e.code === 'Space' && !e.target.closest('button,a,summary')) {
        e.preventDefault()
        toggle()
      }
    }
    const onFull = () => enlarge(!!document.fullscreenElement)
    window.addEventListener('keydown', handler)
    document.addEventListener('fullscreenchange', onFull)
    return () => {
      window.removeEventListener('keydown', handler)
      document.removeEventListener('fullscreenchange', onFull)
    }
  })
  const title = selected
    ? selected.label
    : audit
      ? 'Pro 选对了哪些关系？'
      : sample
        ? '一座城市的发展方向，谁说了算？'
        : route
          ? '先保住事实，再连对关系，最后选构图'
          : '一句话怎样变成一张画布？'
  const desc = selected
    ? '模块 ' + String(modules.indexOf(selected) + 1).padStart(2, '0') + ' / 06'
    : sample
      ? revised
        ? '固定听写与模型回复 · 离线复算'
        : '第三轮原声实测 · 公开快照'
      : audit
        ? '区内关系与跨核心关系分开统计'
        : route
          ? '三个问题都只解决了一部分，点开查看下一步和验收方法'
          : '中间是实时路径，上下两路在后台复核。点任一模块查看细节。'
  const active = selected ? 'map' : sample ? 'sample' : mode
  const rate = () => {
    if (!progress.current || step < 0) return
    progress.current.value =
      voice.slice(0, step).reduce((s, t) => s + t.duration, 0) + sound.current.currentTime
  }
  return (
    <main
      className={
        'app ' + (sample ? 'real' : 'authored') + (inTour ? ' touring' : '') + (route ? ' roadmap' : '')
      }
      data-page={mode}
      data-part={id}
    >
      <audio ref={sound} onEnded={() => jump(step + 1)} onTimeUpdate={rate} />
      <header className="mast">
        <button className="logo" onClick={() => go('map')}>
          <b>织语</b>
          <span>视觉引擎</span>
        </button>
        <nav>
          {labels.map(([key, value]) => (
            <button key={key} aria-pressed={active === key} onClick={() => go(key)}>
              {value}
            </button>
          ))}
        </nav>
        <button className="listen" onClick={toggle}>
          {playing ? <Pause size={17} /> : <Play size={16} fill="currentColor" />}
          {playing ? '暂停讲解' : inTour ? '继续讲解' : '播放讲解'}
          <time>{stamp(total)}</time>
        </button>
      </header>
      <div className={'body ' + (selected || sample || audit ? 'divided' : '')}>
        <section className="workspace">
          <div className="headline">
            <h1>{title}</h1>
            <p>{desc}</p>
          </div>
          <div className="stage">
            <InfiniteStage
              key={sample ? 'recording' : 'canvas'}
              graph={art}
              view={view}
              motion={!matchMedia('(prefers-reduced-motion: reduce)').matches}
              onSettled={story.onSettled}
              apiRef={api}
              onViewChange={change}
              onFocus={focus}
              overviewLayout={sample ? undefined : guide}
            />
          </div>
          <div className="toolrow">
            <span>
              {!view?.fit
                ? '自由浏览 · 拖动平移，滚轮缩放'
                : sample
                  ? frame.branches.length +
                    ' 个分区 · ' +
                    frame.branches.filter((b) => b.core).length +
                    ' 个核心'
                  : route
                    ? '按修改顺序排列 · 尚待新样本验收'
                    : '按代码路径编排 · 点击节点展开'}
            </span>
            <div className="tools">
              <button title="返回" aria-label="返回" onClick={back}>
                <Undo2 />
              </button>
              <button
                title="框选切片"
                aria-label="框选切片"
                onClick={() => {
                  if (inTour) stop()
                  api.current.select()
                }}
              >
                <ScanLine />
              </button>
              <button
                title="导出当前切片"
                aria-label="导出当前切片"
                onClick={async () => {
                  try {
                    await saveInfiniteSlice(art, api.current)
                  } catch {
                    warn('当前切片未能保存，请重新取景')
                  }
                }}
              >
                <Download />
              </button>
              <button title="查看全图" onClick={reset}>
                <Scan />
                全图
              </button>
              {document.fullscreenEnabled && (
                <button
                  aria-label="全屏"
                  title="全屏"
                  onClick={() =>
                    document.fullscreenElement
                      ? document.exitFullscreen()
                      : document.documentElement.requestFullscreen()
                  }
                >
                  {full ? <Minimize /> : <Maximize />}
                </button>
              )}
            </div>
          </div>
        </section>
        {(selected || audit || sample) && (
          <aside className="reader" ref={panel}>
            <div className="headnote">
              {selected ? '工作原理与进展' : audit ? '独立复核 · 逐条核对' : '李文洁 · TED 中文演讲'}
              <button aria-label="收起详情" onClick={() => go('map')}>
                <X size={19} />
              </button>
            </div>
            {selected ? (
              <Part m={selected} go={go} />
            ) : audit ? (
              <Audit go={go} />
            ) : (
              <Trials id={id} revised={revised} go={go} />
            )}
          </aside>
        )}
      </div>
      <footer>
        {inTour ? (
          <div className="track">
            <progress
              ref={progress}
              max={total}
              value={voice.slice(0, step).reduce((n, t) => n + t.duration, 0)}
            />
            <button aria-label="上一段" disabled={step === 0} onClick={() => jump(step - 1, playing)}>
              <ChevronLeft />
            </button>
            <div className="counter">
              <b>
                {String(step + 1).padStart(2, '0')} / {voice.length}
              </b>
              <small>合成讲解</small>
            </div>
            <div className="caption">{music.line}</div>
            <button
              aria-label="下一段"
              disabled={step === voice.length - 1}
              onClick={() => jump(step + 1, playing)}
            >
              <ChevronRight />
            </button>
            <button aria-label="结束讲解" onClick={stop}>
              <X size={18} />
            </button>
          </div>
        ) : (
          <div className="shortcuts">
            <span>{selected ? '切换模块' : '优先修复'}</span>
            {selected
              ? modules.map((m) => (
                  <button key={m.id} aria-current={selected.id === m.id} onClick={() => go('part', m.id)}>
                    {m.label}
                  </button>
                ))
              : work.map((k, i) => (
                  <button key={k} onClick={() => go('part', k)}>
                    <em>0{i + 1}</em>
                    {byId(k).issue}
                    <ArrowUpRight size={16} />
                  </button>
                ))}
            <button className="footback" onClick={() => go(mode === 'map' ? 'sample' : 'map')}>
              {mode === 'map' ? '看实测案例' : '返回架构'}
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </footer>
      {error && (
        <div role="alert" onClick={() => warn('')}>
          {error}
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
