import React, { useEffect, useLayoutEffect, useState, useRef } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  AudioLines,
  Columns2,
  Play,
  FileText,
  PanelTop,
  Network,
  Maximize2,
  ZoomIn,
  ZoomOut,
  X,
  ExternalLink,
  Pause,
} from 'lucide-react'
import { ModalLayer } from './ModalLayer'
import catalog from './listeningRuns.json'
import { MapProof, StageCard } from './StageCard'
import { ThemeMark } from './ThemeMark.jsx'

import { styles } from './visuals'
import { serverAvailable, api } from './ai'
import './listeningArchive.css'

const models = { deepseek: 'DeepSeek', openai: 'GPT', gemini: 'Gemini' }
const rounds = ['第一轮', '第二轮', '第三轮', '第四轮']
const clock = (s) => [Math.floor(s / 60), Math.floor(s % 60)].map((x) => String(x).padStart(2, '0')).join(':')
const totals = (row) => row?.outline?.reduce((n, b) => n + b.points.length, 0) || 0
const notes = {
  b4: '比较“必须定期给钱”和“以不同形式回馈”的区别。有人反对固定金额，却认同请客或陪伴，不能简单归为拒绝赡养。',
  b3: '两方关于宗教和历史的说法属于节目论据。请勿把它们当作已核实的事实。',
  i1: '本次在专名表中提供王虹、邓煜等标准写法。个别同音词仍需回听。重点比较第二轮与第四轮的 Gemini。',
  i2: '对照初版“梁祖”“梁主”等同音词。本次提供良渚、玉琮、玉钺等提示，并指定部分错词的替换规则。',
  s1: '注意区分食物重量、商家的经济损失和减排量。图内数字是演讲内容的摘要，未做独立事实核查。',
  s2: '这是中文 AI 配音。观察第二轮与第四轮 DeepSeek 对无聊、创意、注意力和实验结果的覆盖。',
  b2: '节目名称提到辩论，实际片段更接近圆桌。因此本期单列加测，按主题分组，不强制分为两方。',
}
function summaryFor(item, data, theme, key) {
  return {
    title: item.title,
    subtitle: 'AI 摘要 · 待核对',
    theme,
    outline: data.outline,
    archiveRef: key,
    records: [],
    sceneMode: 'auto',
    hints: '',
    speech: 'local',
    writer: 'local',
    saving: false,
    showcase: true,
    autoArt: false,
    summaryReview: data.summaryReview || '',
  }
}
function Screen({ item, data, theme, map }) {
  if (!data?.outline)
    return (
      <div className="la-empty">
        {data?.error || '未存入这一轮结果'}
        <p>原声仍可回听，切换轮次可查看其他结果。</p>
      </div>
    )
  const live = summaryFor(item, data, theme, '')
  if (map)
    return <MapProof frame={{ live, focus: 'root', positions: {}, visuals: { motion: false, theme } }} />
  const debate = item.mode === 'debate' && live.outline.length === 2
  const scene = {
    theme,
    kind: debate ? 'debate' : 'atlas',
    label: item.title,
    source: item.kind + ' · AI 摘要',
    artId: item.artId,
    items: live.outline.map((b) => ({ text: b.points[0], tag: b.label, speaker: '观点摘要' })),
  }
  return <StageCard scene={scene} />
}
function AudioReview({ item, capture, player }) {
  const [status, update] = useState(''),
    [position, track] = useState(0),
    [playing, play] = useState(false),
    [values, fill] = useState(null),
    [visible, show] = useState(false)
  const audio = useRef(null),
    pending = useRef(null)
  useEffect(() => {
    if (!serverAvailable) return
    const req = new AbortController()
    const node = audio.current
    api('listening', { id: item.id, part: 'rows' }, req.signal)
      .then(fill)
      .catch(() => {})
    return () => {
      req.abort()
      pending.current?.abort()
      pending.current = null
      node.pause()
      if (node.src) URL.revokeObjectURL(node.src)
      node.removeAttribute('src')
      node.load()
    }
  }, [item])
  async function start(at) {
    const node = audio.current
    if (!node || pending.current || !serverAvailable) return
    if (at == null && !node.paused) {
      node.pause()
      return
    }
    try {
      if (!node.src) {
        update('读取本机音频…')
        const controller = (pending.current = new AbortController())
        const response = await fetch('/api/forma/listening', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, part: 'audio' }),
          signal: controller.signal,
        })
        if (!response.ok) throw Error()
        const blob = await response.blob()
        if (controller.signal.aborted) return
        node.src = URL.createObjectURL(blob)
        pending.current = null
      }
      if (at != null) node.currentTime = Math.max(0, at)
      else if (position && !node.currentTime) node.currentTime = position
      update('')
      await node.play()
    } catch (e) {
      pending.current = null
      if (e.name !== 'AbortError') update('无法播放本机音频，可通过节目链接收听。')
    }
  }
  useEffect(() => {
    player.current = start
    return () => {
      player.current = null
    }
  })
  const transcript = values?.[capture]
  const rows = transcript
    ? [...transcript.rows, ...transcript.drafts.map((r) => ({ ...r, held: true }))].sort(
        (a, b) => a.start - b.start,
      )
    : []
  return (
    <div className="la-audio">
      <audio
        ref={audio}
        onPlay={() => play(true)}
        onPause={() => play(false)}
        onTimeUpdate={(e) => track(e.currentTarget.currentTime)}
      />
      <div className="la-transport">
        <button
          className="la-play"
          disabled={!serverAvailable}
          aria-label={playing ? '暂停原声' : '播放原声'}
          onClick={() => start()}
        >
          {playing ? <Pause size={15} /> : <Play size={15} fill="currentColor" />}
        </button>
        <span>{clock(position)}</span>
        <input
          aria-label="录音进度"
          aria-valuetext={clock(position) + ' / ' + clock(Math.round(item.duration))}
          type="range"
          min="0"
          max={item.duration}
          step=".1"
          value={position}
          disabled={!serverAvailable}
          onChange={(e) => {
            const t = Number(e.target.value)
            track(t)
            if (audio.current.src) audio.current.currentTime = t
          }}
          onPointerUp={(e) => {
            if (!audio.current.src) start(Number(e.currentTarget.value))
          }}
        />
        <span>{clock(Math.round(item.duration))}</span>
        <button
          className="la-trans"
          disabled={!transcript}
          aria-expanded={visible}
          onClick={() => show(!visible)}
        >
          <FileText size={15} />
          {visible ? '收起' : '转写'}
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      {!serverAvailable && <p>离线单页只带导图。在这台 Mac 的织语 App 或本机网页中可回听原声。</p>}
      {visible && (
        <div className="la-scroll" key={capture}>
          {rows.map((row, i) => (
            <div key={i} data-playing={position >= row.start && position < row.end}>
              <button onClick={() => start(row.start)}>{row.at}</button>
              <div>
                {row.held ? (
                  <em>疑似字幕 · 已隔离</em>
                ) : (
                  row.speaker && (
                    <em>
                      {row.speaker}
                      {row.speakerReview ? ' · 待核对' : ''}
                    </em>
                  )
                )}
                {row.text}
                {row.heard && (
                  <details>
                    <summary>查看修正前的识别</summary>
                    {row.heard}
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
function Points({ data, rows, player, standalone = false }) {
  return (
    <div className="la-points">
      {data?.outline?.map((b, i) => (
        <article key={b.label}>
          <h4>
            <small>0{i + 1}</small>
            {b.label}
          </h4>
          {b.points.map((t, j) => (
            <p key={j}>{t}</p>
          ))}
          {!standalone && data.anchors?.[b.label]?.some((n) => rows?.[n]) && (
            <div className="la-seek">
              {data.anchors[b.label].map(
                (n) =>
                  rows[n] && (
                    <button
                      key={n}
                      title="回听相关段落，核对原意"
                      onClick={() => player.current?.(rows[n].start)}
                    >
                      <AudioLines size={12} />
                      {rows[n].at}
                    </button>
                  ),
              )}
            </div>
          )}
        </article>
      )) || <p>{data?.error || '没有可展示的结果'}</p>}
    </div>
  )
}
function ArchiveZoom({ item, theme, model, map, roundsShown, initial, close }) {
  const [active, switchRound] = useState(initial)
  const [enlarged, zoom] = useState(false)
  return (
    <ModalLayer label="查看档案画面" close={close}>
      <section className="la-zoom">
        <header>
          <strong>{item.title}</strong>
          {roundsShown.length > 1 && (
            <div className="la-buttons">
              {roundsShown.map((n) => (
                <button key={n} aria-pressed={active === n} onClick={() => switchRound(n)}>
                  {rounds[n]}
                </button>
              ))}
            </div>
          )}
          <button aria-label={enlarged ? '适应窗口' : '放大细节'} onClick={() => zoom(!enlarged)}>
            {enlarged ? <ZoomOut size={19} /> : <ZoomIn size={19} />}
          </button>
          <button aria-label="关闭档案画面" onClick={close}>
            <X size={19} />
          </button>
        </header>
        <div className="la-pan" data-zoom={enlarged} tabIndex={0} aria-label="档案画面">
          <div className="la-frame">
            <Screen item={item} theme={theme} data={item.runs[active][model]} map={map} />
          </div>
        </div>
      </section>
    </ModalLayer>
  )
}

export function ListeningArchive({ close, enter, fromLibrary = false }) {
  const root = useRef(null)
  useLayoutEffect(() => {
    root.current.focus()
  }, [])
  const [query] = useState(() => new URLSearchParams(location.search))
  const initialRound = Number(query.get('round')) - 1
  const [item, select] = useState(catalog.find((s) => s.id === query.get('sample')) || catalog[0]),
    [model, setModel] = useState(Object.hasOwn(models, query.get('model')) ? query.get('model') : 'deepseek'),
    [v, version] = useState(rounds[initialRound] ? initialRound : 3),
    [view, setView] = useState(
      query.get('view') === 'compare' ? '对比' : query.get('view') === 'map' ? '导图' : '舞台',
    ),
    [style, setStyle] = useState('')
  const [expanded, expand] = useState(null)
  const [compareTo, compare] = useState(v === 1 ? 0 : 1),
    player = useRef(null),
    scroll = useRef(null)
  const theme = style || item.theme,
    capture = v < 2 ? 0 : 1
  const data = item.runs[v][model],
    other = item.runs[compareTo][model]
  const info = item.capture[capture]
  const rows = serverAvailable ? info?.starts.map((start) => ({ start, at: clock(start) })) : []
  function enlarge(n) {
    return (
      item.runs[n][model]?.outline && (
        <button className="la-expand" aria-label={'放大' + rounds[n] + '画面'} onClick={() => expand(n)}>
          <Maximize2 size={14} />
        </button>
      )
    )
  }
  function chooseVersion(n) {
    if (n === compareTo) compare(v)
    version(n)
  }
  const open = () => {
    if (data?.outline) enter(summaryFor(item, data, theme, [item.id, v, model].join('/')))
  }
  return (
    <div
      className="la-library"
      ref={root}
      tabIndex={-1}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' && !e.nativeEvent.isComposing && !e.repeat) {
          e.preventDefault()
          close()
        }
      }}
    >
      <header>
        <button onClick={close} title="返回 (Esc)">
          <ArrowLeft size={17} />
          {fromLibrary ? '画布库' : '首页'}
        </button>
        <i />
        <h1>实测档案</h1>
        <span>7 段录音 · 126 分钟</span>
        <button className="la-go" disabled={!data?.outline} onClick={open}>
          打开画布副本
          <ArrowUpRight size={16} />
        </button>
      </header>
      <div className="la-body">
        <aside>
          <h3>节目单</h3>
          {catalog.map((e) => (
            <button
              key={e.id}
              aria-pressed={e.id === item.id}
              onClick={() => {
                select(e)
                setStyle('')
                scroll.current?.scrollTo(0, 0)
              }}
            >
              <span>
                <ThemeMark theme={e.theme} size={26} />
              </span>
              <div>
                <b>{e.title}</b>
                <small>
                  {e.kind}
                  {e.id === 'b2' ? '加测' : ''} · {clock(Math.round(e.duration))}
                </small>
              </div>
            </button>
          ))}
          <p>存档保留各轮输出，修改画布副本不会更改这里的结果。</p>
        </aside>
        <main ref={scroll}>
          <div className="la-main">
            <div className="la-head">
              <div>
                <h2>{item.title}</h2>
                <div>
                  <a href={item.source} target="_blank" rel="noreferrer">
                    {item.program} <ExternalLink size={12} />
                  </a>
                  　{item.from ? clock(item.from) + ' – ' + clock(item.from + item.duration) : '完整音频'}
                </div>
              </div>
              <div className="la-buttons">
                {[0, 1, 2, 3].map((i) => (
                  <button key={i} aria-pressed={i === v} onClick={() => chooseVersion(i)}>
                    {rounds[i]}
                  </button>
                ))}
              </div>
            </div>
            <div className="la-tools">
              <div className="la-buttons">
                {Object.entries(models).map(([key, name]) => (
                  <button key={key} aria-pressed={model === key} onClick={() => setModel(key)}>
                    {name}
                  </button>
                ))}
              </div>
              <select aria-label="预览风格" value={theme} onChange={(e) => setStyle(e.target.value)}>
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="la-buttons">
                {[
                  ['舞台', PanelTop],
                  ['导图', Network],
                  ['对比', Columns2],
                ].map(([t, Icon]) => (
                  <button key={t} aria-pressed={t === view} onClick={() => setView(t)}>
                    <Icon size={15} />
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {view === '对比' ? (
              <div className="la-compare">
                <div>
                  <select
                    aria-label="参照轮次"
                    value={compareTo}
                    onChange={(e) => compare(Number(e.target.value))}
                  >
                    {rounds.map((t, i) => (
                      <option key={i} value={i} disabled={v === i}>
                        {t} · {totals(item.runs[i][model])} 个要点
                      </option>
                    ))}
                  </select>
                  <div className="la-frame">
                    <Screen item={item} theme={theme} data={other} map />
                    {enlarge(compareTo)}
                  </div>
                  <Points data={other} standalone />
                </div>
                <div>
                  <h3>
                    {rounds[v]} · {totals(data)} 个要点
                  </h3>
                  <div className="la-frame">
                    <Screen item={item} theme={theme} data={data} map />
                    {enlarge(v)}
                  </div>
                  <Points data={data} rows={rows} player={player} />
                </div>
              </div>
            ) : (
              <div className="la-frame la-stage-frame" key={[v, model, item.id, view, theme].join('-')}>
                <Screen item={item} theme={theme} data={data} map={view === '导图'} />
                {enlarge(v)}
              </div>
            )}
            <AudioReview key={item.id} item={item} capture={capture} player={player} />
            <div className="la-stats">
              <span>
                {styles.find((s) => s.id === theme)?.name}　·　{data?.outline?.length || 0} 个分支 /{' '}
                {totals(data)} 个要点　{data?.seconds?.toFixed(1)} 秒{data?.retried ? ' · 含复测' : ''}
              </span>
              <span>
                {info?.lines} 段转写　{info?.held} 段隔离　{info?.corrected} 段专名修正
              </span>
            </div>
            {data?.summaryReview && <p className="la-warning">需要人工复核 · {data.summaryReview}</p>}
            <p className="la-insight">
              <BookOpen size={17} />
              {notes[item.id]}
            </p>
            {view !== '对比' && <Points data={data} rows={rows} player={player} />}
            <details className="la-explain">
              <summary>实测方法与词表</summary>
              <p>
                第一、二轮共用初次转写。第三、四轮重新处理原音频，使用本机 Whisper
                与以下专名提示，比较不同整理规则。第三轮增加分场景提炼及结构检查，第四轮改用独立短标题、双向立场和完整短句。两场辩论的观点归属按论据整理，未验证真实发言人身份。
              </p>
              <p>{item.hints}</p>
              <p>
                舞台展示每个分支的首个要点，导图和对比保留模型整理后通过校验的完整要点，统一按当前样式渲染。时间按钮依据模型引用和文字重合定位，属于候选位置，请回听核对。隔离的疑似字幕可能含有效发言。请求时间不含本机识别，旧版单独复测的耗时只计最后一次。浏览与打开副本不会调用云模型。
              </p>
            </details>
          </div>
        </main>
      </div>
      {expanded !== null && (
        <ArchiveZoom
          item={item}
          model={model}
          theme={theme}
          map={view !== '舞台'}
          roundsShown={view === '对比' ? [compareTo, v] : [v]}
          initial={expanded}
          close={() => expand(null)}
        />
      )}
    </div>
  )
}
