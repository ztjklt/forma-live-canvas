import React, { useEffect, useRef, useState, useMemo } from 'react'
import {
  X,
  Mic,
  Square,
  ArrowRight,
  FileDown,
  ImagePlus,
  TextCursorInput,
  AudioLines,
  LoaderCircle,
  Trash2,
  History,
  ChevronRight,
  ChevronLeft,
  FileAudio,
  Check,
  Pencil,
  Undo2,
} from 'lucide-react'
import worklet from './pcm.js?raw'
import { lakeAsset, durationLabel, soundtrack } from './model'
import { Illustrate } from './Illustrate'
import { stageView } from './editorial'
import { WorkStatus } from './WorkStatus'
import { transcribeFile } from './recording'
import { saveSession, listSessions, removeSession } from './sessions'
import { parseNotes, asNotes, collect, startsTurn } from './live'

const example =
  '公共空间：把河岸留给步行的人；让街角有地方坐下\n通勤时间：步行 30 分钟；骑车 10 分钟\n城市记忆：保住老店和街坊；旧厂房变成展厅\n社区关系：在公园里认识邻居；一起照料小花园'
async function call(action, body = {}) {
  const res = await fetch('/api/forma/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('请启动本机服务')
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}

export function StudioSetup({ close, enter }) {
  const [keys, setKeys] = useState({})
  const [trial, trialState] = useState('')
  const sampleRequest = useRef()
  useEffect(() => () => sampleRequest.current?.abort(), [])
  async function tryAudio() {
    trialState('loading')
    const controller = new AbortController()
    sampleRequest.current = controller
    try {
      const result = await fetch(soundtrack, { signal: controller.signal })
      if (!result.ok) throw Error()
      const sample = await result.blob()
      if (!controller.signal.aborted)
        enter({
          title: 'AI 与创造力',
          subtitle: '人类独特的价值在哪里？',
          speech: keys.speakers ? 'whisper-speakers' : 'whisper',
          hints: '人工智能、一叶小舟、构图、创作者',
          writer: keys.qwen ? 'qwen' : 'excerpt',
          saving: false,
          outline: [],
          records: [],
          sample,
        })
    } catch {
      if (!controller.signal.aborted) trialState('error')
    }
  }
  const [saved, history] = useState([]),
    [saving, remember] = useState(true),
    [tab, show] = useState('new')
  useEffect(() => {
    listSessions()
      .then(history)
      .catch(() => remember(false))
  }, [])
  const [speech, chooseSpeech] = useState('local'),
    [writer, chooseWriter] = useState('local')
  const [title, setTitle] = useState(''),
    [subtitle, setSubtitle] = useState(''),
    [hints, setHints] = useState('')
  useEffect(() => {
    if (
      import.meta.env.DEV &&
      location.protocol === 'http:' &&
      /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    )
      call('status')
        .then((data) => {
          setKeys(data)
          if (data.whisper) {
            chooseSpeech(data.speakers ? 'whisper-speakers' : 'whisper')
            chooseWriter('excerpt')
          }
          if (data.qwen) chooseWriter('qwen')
        })
        .catch(() => {})
  }, [])
  const cloud = [writer, speech].some((p) => ['gemini', 'openai'].includes(p))
  return (
    <div
      className="veil"
      onPointerDown={(e) => {
        if (e.currentTarget === e.target) close()
      }}
    >
      <section role="dialog" className="dialog setup" aria-label="新建现场画布">
        <div className="side-title">
          <h2>新建现场画布</h2>
          <button aria-label="关闭" className="tool" onClick={close}>
            <X />
          </button>
        </div>
        {!!saved.length && (
          <div className="tabs">
            <button className={tab === 'new' ? 'chosen' : ''} onClick={() => show('new')}>
              新建
            </button>
            <button className={tab === 'history' ? 'chosen' : ''} onClick={() => show('history')}>
              <History size={15} />
              最近画布 · {saved.length}
            </button>
          </div>
        )}
        {tab === 'history' && saved.length ? (
          <div className="saved-list">
            {saved.map((entry) => (
              <div key={entry.id}>
                <button onClick={() => enter(entry)}>
                  <strong>{entry.title}</strong>
                  <small>
                    {new Date(entry.updated).toLocaleString('zh-CN')}　{entry.outline.length} 个话题
                  </small>
                </button>
                <button
                  className="tool"
                  aria-label={'删除保存的' + entry.title}
                  onClick={async () => {
                    if (window.confirm('从本机删除「' + entry.title + '」的提纲和发言原文？')) {
                      await removeSession(entry.id)
                      history(await listSessions())
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (title.trim())
                enter({
                  title: title.trim(),
                  subtitle: subtitle.trim(),
                  speech,
                  writer,
                  hints,
                  saving,
                  outline: [],
                  records: [],
                })
            }}
          >
            <label>
              主题
              <input
                autoFocus
                maxLength={11}
                required
                placeholder="例如，一座好城市"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              副标题
              <input
                maxLength={16}
                placeholder="一句想讨论的问题（选填）"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </label>
            <div className="service-pair">
              <label>
                输入方式
                <select
                  value={speech}
                  onChange={(e) => {
                    const p = e.target.value
                    chooseSpeech(p)
                    if (p !== 'local' && writer === 'local') chooseWriter('excerpt')
                    if (p === 'local' && writer === 'excerpt') chooseWriter('local')
                  }}
                >
                  <option value="local">文字输入</option>
                  {keys.whisper && keys.speakers && <option value="whisper-speakers">本机听写 · 分人</option>}
                  {keys.whisper && <option value="whisper">本机听写 · 单人</option>}
                  <option value="openai" disabled={!keys.openai}>
                    OpenAI 实时转写
                  </option>
                  <option value="gemini" disabled={!keys.gemini}>
                    Gemini 分段听写
                  </option>
                </select>
              </label>
              <label>
                观点整理
                <select value={writer} onChange={(e) => chooseWriter(e.target.value)}>
                  <option value="local" disabled={speech !== 'local'}>
                    本地提纲
                  </option>
                  <option value="excerpt">原文摘录</option>
                  {keys.qwen && <option value="qwen">本机千问 3</option>}
                  <option value="gemini" disabled={!keys.gemini}>
                    Gemini
                  </option>
                  <option value="openai" disabled={!keys.openai}>
                    GPT
                  </option>
                </select>
              </label>
            </div>
            {speech !== 'local' && (
              <label>
                专有名词
                <input
                  maxLength={120}
                  placeholder="人名、公司名、英文缩写（选填）"
                  value={hints}
                  onChange={(e) => setHints(e.target.value)}
                />
              </label>
            )}
            <label className="save-toggle">
              <input type="checkbox" checked={saving} onChange={(e) => remember(e.target.checked)} />
              在此浏览器自动保存提纲、配图和发言原文
            </label>
            <p className="fine">
              {cloud
                ? '所选云服务会处理音频或文字，可能产生费用。'
                : (speech.startsWith('whisper') ? 'Whisper 在本机听写。' : '') +
                  (writer === 'qwen' ? '千问 3 在本机提炼观点。' : '') +
                  '当前流程不调用收费 API。'}
              {speech !== 'local' ? '请先征得发言者同意。' : ''}
              {speech === 'whisper-speakers' ? '按声音粗分发言人，支持校对，原始音频不落盘。' : ''}
              {writer === 'excerpt' ? '摘录保留原句片段，可随时校对。' : ''}
            </p>
            {keys.whisper && (
              <button type="button" className="trial" disabled={trial === 'loading'} onClick={tryAudio}>
                <AudioLines size={21} />
                <span>
                  {trial === 'loading'
                    ? '读取示例中…'
                    : trial === 'error'
                      ? '载入失败，点击重试'
                      : '试跑 92 秒访谈录音'}
                  <small>Whisper 转写 · {keys.qwen ? '千问 3 整理' : '原文摘录'} · 不自动保存</small>
                </span>
                <ArrowRight size={16} />
              </button>
            )}
            <div className="cta">
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  enter({
                    title: '一座湖畔城市',
                    saving: false,
                    cover: lakeAsset,
                    subtitle: '什么让我们愿意留下？',
                    speech: 'local',
                    writer: 'local',
                    outline: parseNotes(example),
                    records: [],
                  })
                }
              >
                试用城市提纲
              </button>
              <button className="confirm" disabled={!title.trim()}>
                创建画布
                <ArrowRight size={15} />
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}

function microphone(service, hints, report, finish) {
  let context,
    stream,
    socket,
    worker,
    closed = false,
    stopping = false
  const release = () => {
    stream?.getTracks().forEach((t) => t.stop())
    worker?.disconnect()
    context?.close().catch(() => {})
    context = null
  }
  const close = (msg) => {
    if (closed) return
    closed = true
    release()
    socket?.close()
    finish(msg)
  }
  async function start() {
    try {
      context = new AudioContext({ sampleRate: 24000 })
      await context.resume()
      const url = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' }))
      try {
        await context.audioWorklet.addModule(url)
      } finally {
        URL.revokeObjectURL(url)
      }
      if (closed) return
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (closed) {
        release()
        return
      }
      stream.getAudioTracks()[0].onended = () => close('麦克风已断开')
      socket = new WebSocket('ws://' + location.host + '/api/forma/listen?provider=' + service)
      socket.onopen = () => socket.send(hints || ' ')
      socket.onerror = () => close('语音连接失败，请检查本机服务')
      socket.onclose = () => close('语音连接已中断')
      socket.onmessage = (e) => {
        if (closed) return
        const item = JSON.parse(e.data)
        if (item.error || item.end) return close(item.error)
        if (item.ready) {
          try {
            worker = new AudioWorkletNode(context, 'mic-frames')
            worker.port.onmessage = ({ data }) => {
              if (socket.readyState === 1) socket.send(data)
              if (data === 'stop') release()
            }
            context.createMediaStreamSource(stream).connect(worker).connect(context.destination)
          } catch {
            return close('麦克风处理器启动失败，请重试')
          }
        }
        report(item)
      }
    } catch {
      close('无法收音，请确认麦克风权限和浏览器音频支持')
    }
  }
  start()
  return {
    cancel: () => close(),
    stop() {
      if (!worker) return close()
      if (!stopping) {
        stopping = true
        worker.port.postMessage('finish')
      }
    },
  }
}

export function useStudio({ say, openPanel, resetCamera, positions, followPage }) {
  const [session, set] = useState(null),
    [draft, type] = useState(''),
    [state, status] = useState('')
  const [partial, preview] = useState(''),
    [thinking, wait] = useState(false),
    [saved, mark] = useState(false)
  const [error, setError] = useState(''),
    [edit, setEdit] = useState(false),
    [picture, pick] = useState(false)
  const [correction, correct] = useState(null),
    [prior, setPrior] = useState(null)
  const current = useRef(null),
    capture = useRef(null),
    queue = useRef([]),
    doing = useRef(false),
    bottom = useRef(null),
    fileInput = useRef(null)
  const turn = useRef([]),
    boundary = useRef(0),
    nextBatch = useRef(),
    followNew = useRef(followPage),
    failed = useRef(false)
  followNew.current = followPage
  function update(patch) {
    current.current = { ...current.current, ...patch }
    set(current.current)
  }
  useEffect(
    () => () => {
      clearTimeout(nextBatch.current)
      capture.current?.cancel()
    },
    [],
  )
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [session?.records.length, partial])
  useEffect(() => {
    let valid = true
    if (session?.saving) {
      mark(false)
      saveSession({ ...session, positions, draft, edit })
        .then(() => {
          if (valid) mark(true)
        })
        .catch(() => {
          if (valid) say('自动保存失败，请及时导出纪要')
        })
    } else mark(false)
    return () => {
      valid = false
    }
  }, [session, draft, edit, positions, say])
  useEffect(() => {
    if (!session || (saved && !state && !thinking)) return
    const guard = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [!!session, saved, !!state, thinking])
  function enter({ sample, ...data }) {
    const next = { id: crypto.randomUUID(), page: 0, photos: {}, ...data }
    failed.current = false
    queue.current = []
    turn.current = []
    boundary.current = 0
    current.current = next
    set(next)
    type(data.draft ?? (data.writer === 'local' ? asNotes(data.outline) : ''))
    status('')
    setError('')
    setEdit(!!data.edit)
    setPrior(null)
    correct(null)
    openPanel(!data.outline.length || !!data.edit)
    if (sample) toggle(sample, next)
  }
  function apply(outline, more = {}) {
    const old = current.current
    setPrior({ outline: old.outline, page: old.page, sources: old.sources, corrected: old.corrected })
    const page = Math.min(old.page, Math.max(0, Math.ceil(outline.length / 4) - 1))
    update({ outline, page, ...more })
    if (current.current.page !== old.page) resetCamera()
  }
  function pageAfter(s, outline) {
    const last = Math.max(0, Math.ceil(s.outline.length / 4) - 1)
    return followNew.current && s.page === last ? Math.max(0, Math.ceil(outline.length / 4) - 1) : s.page
  }
  async function process() {
    clearTimeout(nextBatch.current)
    nextBatch.current = null
    if (doing.current) return
    failed.current = false
    doing.current = true
    wait(true)
    try {
      while (queue.current.length) {
        const s = current.current
        const batch = queue.current.splice(0, s.writer === 'qwen' ? 1 : 4)
        try {
          const offset = Math.max(0, Math.ceil(s.outline.length / 4) - 1) * 4
          const { outline } = await call('outline', {
            provider: s.writer,
            title: s.title,
            previous: s.outline.slice(offset),
            text: batch
              .flat()
              .map((i) => s.records[i].text)
              .join('\n'),
          })
          const merged = [...s.outline.slice(0, offset), ...outline]
          const sources = { ...s.sources }
          outline.forEach((item, i) => {
            if (JSON.stringify(item.points) !== JSON.stringify(s.outline[offset + i]?.points)) {
              const prior = Array.isArray(sources[item.label]) ? sources[item.label] : []
              sources[item.label] = [...new Set([...prior, ...batch.flat()])]
            }
          })
          apply(merged, { page: pageAfter(current.current, merged), sources })
          setError('')
        } catch (e) {
          failed.current = true
          queue.current.unshift(...batch)
          setError(e.message || '请重试')
          break
        }
      }
    } finally {
      doing.current = false
      wait(false)
    }
  }
  function flushTurn(size = turn.current.length) {
    clearTimeout(nextBatch.current)
    nextBatch.current = null
    if (!turn.current.length) return
    queue.current.push(turn.current.splice(0, size))
    boundary.current = 0
    if (!failed.current) process()
  }
  function enqueue(text, speaker = '', at, auto = false, file = false) {
    const s = current.current
    const record = {
      text,
      speaker,
      at: at != null ? durationLabel(at) : new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    }
    const records = [...s.records, record]
    if (s.writer === 'excerpt') {
      const outline = collect(s.outline, record)
      apply(outline, { records, page: pageAfter(s, outline) })
      return
    }
    update({ records })
    if (auto && s.writer === 'qwen') {
      // A very short final exchange belongs with the last answer, not on an empty page.
      const recent = turn.current.slice(boundary.current).map((i) => records[i])
      if (startsTurn(recent, record)) {
        if (file) boundary.current = turn.current.length
        else flushTurn()
      }
      turn.current.push(records.length - 1)
      if (
        boundary.current &&
        turn.current.slice(boundary.current).reduce((n, i) => n + records[i].text.length, 0) >= 40
      )
        flushTurn(boundary.current)
      if (!file && !nextBatch.current) nextBatch.current = setTimeout(() => flushTurn(), 10000)
      return
    }
    flushTurn()
    queue.current.push([records.length - 1])
    if (!failed.current) process()
  }
  function toggle(file = null, source = session) {
    if (state) {
      status('收尾中')
      capture.current?.stop()
      return
    }
    openPanel(true)
    status(file ? '读取中' : '连接中')
    let lastId,
      provisional = ''
    const run = (item) => {
      if (item.ready) status('正在收音')
      if (item.percent !== undefined) status('导入 ' + item.percent + '%')
      if (item.partial) {
        if (lastId !== item.id) provisional = ''
        lastId = item.id
        preview((provisional += item.partial))
      }
      if ('final' in item) {
        if (!item.id || item.id === lastId) preview('')
        if (item.final)
          enqueue(item.final, item.speaker ? '发言人' + item.speaker : '', item.at, true, !!file)
      }
    }
    const done = (msg) => {
      flushTurn()
      preview('')
      status('')
      capture.current = null
      if (msg) say(msg)
      else if (file) say('录音转写完成')
    }
    const args = [source.speech, source.hints, run, done]
    capture.current = file ? transcribeFile(file, ...args) : microphone(...args)
  }
  const blocked = !!state || thinking
  function exit() {
    if (blocked) {
      say('请先停止收音并等待处理完成')
      return false
    }
    if (!saved && !window.confirm('这份画布尚未保存。确定结束并返回示例？')) return false
    clearTimeout(nextBatch.current)
    queue.current = []
    set(null)
    current.current = null
    openPanel(false)
    resetCamera()
    return true
  }
  const editing = edit || session?.writer === 'local'
  const [artServices, setArtServices] = useState([])
  useEffect(() => {
    if (picture && import.meta.env.DEV)
      call('status')
        .then((data) => setArtServices(['gemini', 'openai'].filter((k) => data[k])))
        .catch(() => setArtServices([]))
  }, [picture])
  const pages = Math.max(1, Math.ceil((session?.outline.length || 0) / 4))
  const flip = (delta) => {
    if (!session || session.page + delta < 0 || session.page + delta >= pages) return
    update({ page: session.page + delta })
    resetCamera()
  }
  function submit() {
    const text = draft.trim()
    if (!text) return
    if (editing) {
      try {
        const list = parseNotes(text)
        apply(list, {
          corrected: true,
          sources: Object.fromEntries(
            list.filter((b) => session.sources?.[b.label]).map((b) => [b.label, session.sources[b.label]]),
          ),
        })
        setError('')
        resetCamera()
        if (edit) {
          type('')
          setEdit(false)
        }
        openPanel(false)
      } catch (e) {
        say(e.message)
      }
    } else {
      type('')
      enqueue(text)
    }
  }
  function fix() {
    const records = session.records.map((r, i) =>
      i === correction.index ? { ...r, speaker: correction.speaker.trim(), text: correction.text.trim() } : r,
    )
    if (session.writer === 'excerpt') {
      const outline = records.reduce((o, r) => collect(o, r), [])
      if (!session.corrected) apply(outline, { records })
      else update({ records })
    } else update({ records })
    correct(null)
    say(
      session.writer === 'excerpt' && !session.corrected ? '已更新原文和摘录' : '已修正原文，请核对相应提纲',
    )
  }
  const stage = useMemo(() => stageView(session), [session])
  const recordNodes = useRef([])
  async function refreshTopic(topic, related) {
    if (blocked || !related?.length || session.writer !== 'qwen') return
    const source = related
      .map((i) => session.records[i]?.text)
      .filter(Boolean)
      .join('\n')
    const slot = session.outline.findIndex((b) => b.label === topic)
    if (!source || slot < 0) return
    wait(true)
    try {
      const { outline } = await call('outline', {
        provider: 'qwen',
        title: session.title,
        previous: [],
        text: source,
      })
      if (!outline?.[0]?.points?.length || outline[0].label === '原文片段')
        throw Error('信息不足，已保留原提纲')
      const next = session.outline.map((b, i) => (i === slot ? { ...b, points: outline[0].points } : b))
      apply(next)
      say('已根据校对后的原文更新要点，可撤销')
    } catch (e) {
      say(e.message || '整理未完成，已保留原提纲')
    } finally {
      wait(false)
    }
  }
  function panel(download, topic) {
    const related = Object.hasOwn(session.sources || {}, topic) ? session.sources[topic] : null
    return (
      <aside className="transcript studio" aria-label="现场记录">
        <div className="side-title">
          <h2>现场记录</h2>
          <button className="tool" aria-label="关闭现场记录" onClick={() => openPanel(false)}>
            <X />
          </button>
        </div>
        <WorkStatus session={stage} state={state} thinking={thinking} saved={saved} />
        <div className="studio-actions">
          <button onClick={() => pick(true)} disabled={blocked}>
            <ImagePlus />
            配图
          </button>
          {state ? (
            <button className="stop-recording" onClick={() => toggle()} disabled={state === '收尾中'}>
              <Square />
              {state.startsWith('导入') || state === '读取中' ? '停止导入' : '停止收音'}
            </button>
          ) : (
            session.speech.startsWith('whisper') && (
              <>
                <button onClick={() => fileInput.current.click()} disabled={blocked || editing}>
                  <FileAudio />
                  导入录音
                </button>
                <input
                  hidden
                  ref={fileInput}
                  type="file"
                  accept="audio/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) toggle(file)
                    e.target.value = ''
                  }}
                />
              </>
            )
          )}
          <button
            disabled={blocked || !prior}
            onClick={() => {
              update(prior)
              if (editing) type(asNotes(prior.outline))
              setPrior(null)
              resetCamera()
            }}
          >
            <Undo2 />
            撤销
          </button>
        </div>
        {!editing && related?.length > 0 && (
          <div className="source-links">
            <button
              className="source-jump"
              onClick={() => recordNodes.current[related[0]]?.scrollIntoView({ block: 'center' })}
            >
              定位「{topic}」原文 · {related.length} 段
            </button>
            {session.writer === 'qwen' && (
              <button
                className="source-jump"
                disabled={blocked || !!correction || !!error}
                title="用本机千问重新提炼这个话题，保留标题和配图"
                onClick={() => refreshTopic(topic, related)}
              >
                重新提炼
              </button>
            )}
          </div>
        )}
        <div className="record-scroll">
          {editing ? (
            <>
              <strong>每行一个话题</strong>
              <p>
                冒号后写要点，用分号分隔。每个话题最多 6 项，每 4
                个话题自动分页。前两项单位相同或都是时长，可自动转成对比图。
              </p>
            </>
          ) : (
            <>
              {!session.records.length && (
                <p>
                  {session.speech.startsWith('whisper')
                    ? '可以直接收音，也可以导入录音。点已完成的句子可校对文字和发言人。'
                    : '输入发言或使用已配置的麦克风。点原文即可校对。'}
                </p>
              )}
              {session.records.map((r, i) =>
                correction?.index === i ? (
                  <div key={i} className="correct-row">
                    <input
                      aria-label="发言人"
                      maxLength={14}
                      placeholder="发言人"
                      value={correction.speaker}
                      onChange={(e) => correct({ ...correction, speaker: e.target.value })}
                    />
                    <textarea
                      aria-label="校对发言"
                      rows={4}
                      value={correction.text}
                      onChange={(e) => correct({ ...correction, text: e.target.value })}
                    />
                    <div className="edit-row">
                      <button onClick={() => correct(null)}>取消</button>
                      <button onClick={fix} disabled={!correction.text.trim()}>
                        保存校对
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    ref={(el) => (recordNodes.current[i] = el)}
                    className={'record-item' + (related?.includes(i) ? ' related' : '')}
                    title="校对这段发言"
                    key={i}
                    onClick={() => correct({ ...r, index: i })}
                  >
                    <span>
                      {r.speaker || '发言'}　{r.at}
                      <Pencil size={13} />
                    </span>
                    {r.text}
                  </button>
                ),
              )}
              {partial && <p className="draft">{partial}</p>}
              {error && (
                <p className="error">
                  {error}{' '}
                  <button className="link" onClick={process}>
                    重试整理
                  </button>{' '}
                  <button
                    className="link"
                    onClick={() => {
                      failed.current = false
                      queue.current = []
                      setError('')
                      say('已跳过待整理内容，原文仍可导出')
                    }}
                  >
                    仅保留原文
                  </button>
                </p>
              )}
              <div ref={bottom} />
            </>
          )}
        </div>
        <div className="studio-form">
          {!editing && session.outline.length > 0 && (
            <div className="edit-row">
              <button
                disabled={blocked || !!draft || !!error}
                onClick={() => {
                  type(asNotes(session.outline))
                  setEdit(true)
                }}
              >
                校对提纲
              </button>
              {session.writer === 'excerpt' && <small>原文摘录 · 未经 AI 改写</small>}
            </div>
          )}
          <textarea
            value={draft}
            rows={editing ? 8 : 3}
            aria-label={editing ? '画布提纲' : '补充发言'}
            maxLength={editing ? 14000 : 1400}
            placeholder={
              editing
                ? '公共空间：河岸步道；街角长椅\n通勤时间：步行 30 分钟；骑车 10 分钟'
                : '在这里补充发言…'
            }
            onChange={(e) => type(e.target.value)}
          />
          <div className="cta">
            {edit && (
              <button
                className="secondary"
                onClick={() => {
                  setEdit(false)
                  type('')
                }}
              >
                取消
              </button>
            )}
            <button className="confirm" disabled={!draft.trim()} onClick={submit}>
              {editing ? '更新画布' : session.writer === 'excerpt' ? '添加摘录' : '提炼观点'}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
        <div className="side-bottom">
          <button className="secondary" onClick={download}>
            <FileDown size={16} />
            导出现场纪要
          </button>
        </div>
      </aside>
    )
  }
  const bar = session && (
    <div className="dock session-controls">
      {session.speech !== 'local' && (
        <button
          className={'confirm' + (state ? ' danger' : '')}
          onClick={() => toggle()}
          disabled={state === '收尾中' || edit}
          title={state ? '点击停止' : ''}
        >
          {state ? <Square size={13} fill="currentColor" /> : <Mic size={16} />}
          {state === '正在收音' ? '停止收音' : state || '开始收音'}
        </button>
      )}
      <button className="action" onClick={() => openPanel(true)}>
        {thinking ? <LoaderCircle size={16} className="spin" /> : <TextCursorInput size={16} />}
        {thinking ? '整理中' : error ? '整理失败' : editing ? '编辑提纲' : '现场记录'}
      </button>
      {pages > 1 && (
        <>
          <button className="tool" aria-label="上一页" disabled={!session.page} onClick={() => flip(-1)}>
            <ChevronLeft />
          </button>
          <span>
            {session.page + 1}/{pages}
          </span>
          <button
            className="tool"
            aria-label="下一页"
            disabled={session.page >= pages - 1}
            onClick={() => flip(1)}
          >
            <ChevronRight />
          </button>
        </>
      )}
    </div>
  )
  const illustration = picture && session && (
    <Illustrate
      session={stage}
      setLibrary={(library, autoArt) => {
        update({ library, autoArt })
        pick(false)
        say(autoArt ? '已按关键词匹配本场素材' : '已关闭本场自动配图')
      }}
      close={() => pick(false)}
      services={artServices}
      draw={async (title, provider) => (await call('cover', { provider, title })).cover}
      commit={(label, photo) => {
        if (!label) {
          const { src, ...rest } = photo || {}
          update({ cover: src, coverSource: rest })
        } else update({ photos: { ...session.photos, [label]: photo } })
        pick(false)
        openPanel(false)
        resetCamera()
      }}
    />
  )
  return {
    session: stage,
    enter,
    exit,
    bar,
    panel,
    state,
    blocked,
    toggle: () => toggle(),
    saved,
    pages,
    flip,
    illustration,
    picture,
    hidePicture: () => pick(false),
  }
}
