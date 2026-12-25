import { ModalLayer } from './ModalLayer'
import React, { useEffect, useRef, useState, useMemo } from 'react'
import {
  X,
  Mic,
  Square,
  ArrowRight,
  FileDown,
  Archive,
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
  Undo2,
  Network,
  PanelsTopLeft,
  SlidersHorizontal,
} from 'lucide-react'
import { identifyTopics, literalTurn, mergeTopics, topicStructure, writerContext, withholdRecordedOutline } from './topicFlow.js'
import './topicFlow.css'
import { judgeTurn, repairPool, liveWait, splitLiveTurn } from './engine/liveTurns.js'
import { threadRequest, reviewSchedule } from './engine/threads.js'
import { relationSchedule } from './engine/relationWindows.js'
import { api as call, routeDefaults, routes, usable, isCloud, vendors, serviceName, serverAvailable, isDesktop } from './ai'
import { fieldWriter, group2, liveOptions } from './modelGroup.js'
import { AiSettings, SessionModels, ModelReviews } from './AiPanel'
import worklet from './pcm.js?raw'
import { recordingGroups, appendRecording } from './terms.js'
import { TermTools } from './TermTools.jsx'
import { LiveText, TranscriptHeading, MinutesButton } from './LiveText'
import { clockLabel, drafts, microphoneLevel, speakerSession } from './listen'
import { lakeAsset, soundtrack } from './model'
import { Illustrate } from './Illustrate'
import { useVisualGuide } from './VisualGuide.jsx'
import { analysisInput, attachEvents, isPrivate, forecast } from './meetingGraph.js'
import { stageView } from './editorial'
import { useAutoArt } from './useAutoArt'
import { WorkStatus } from './WorkStatus'
import { createShadow } from './engine/adapters.js'
import { prepareFocus, focusForScreen } from './engine/shortFocus.js'
import { EnginePanel } from './engine/EnginePanel.jsx'
import { useResearch } from './engine/useResearch.js'
import { useResearchPanel } from './engine/ResearchPanel.jsx'
import { useOriginal } from './engine/useOriginal.js'
import { fieldArtStage } from './engine/fieldArt.js'
import { projectStage, engineMode, bindProposals, screenSources } from './engine/project.js'
import { snapshotFor, unpackProposals } from './engine/storage.js'
import { readArrangement } from './engine/arrangementStorage.js'
import { transcribeFile, microphoneLink } from './recording'
import {
  archiveMessage,
  downloadFile,
  deskData,
  saveSession,
  saveVersion,
  listLibrary,
  loadSession,
  removeSession,
} from './sessions'
import { SaveDialog } from './CanvasLibrary.jsx'
import { parseNotes, asNotes, startsTurn, fieldTextLimits } from './live'
import { TranscriptReview } from './Corrections.jsx'
import { appendExcerpt, correctionPatch, correctionUndo, transcriptRows } from './corrections.js'

const speakerNotes = {
  short: '语音太短，未编号',
  uncertain: '音色匹配不确定',
  change: '前后音色不同，可能需要拆段',
  restart: '续录后重新编号，请确认发言人',
}
const example =
  '公共空间：把河岸留给步行的人；让街角有地方坐下\n通勤时间：步行 30 分钟；骑车 10 分钟\n城市记忆：保住老店和街坊；旧厂房变成展厅\n社区关系：在公园里认识邻居；一起照料小花园'

export function StudioSetup({ close, enter }) {
  const [keys, setKeys] = useState({})
  const [exploreChoice, startExploring] = useState(() =>
    new URLSearchParams(location.search).has('engine') ? engineMode(location.search) === 'on' : null)
  const [reviewStructure, setReviewStructure] = useState(true)
  const [reviewRelations, setReviewRelations] = useState(true)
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
          review: true,
          sample,
        })
    } catch {
      if (!controller.signal.aborted) trialState('error')
    }
  }
  const [saved, history] = useState([]),
    [saving, remember] = useState(true),
    [tab, show] = useState('new')
  const [archiveError, reportFailure] = useState('')
  useEffect(() => {
    listLibrary()
      .then(history)
      .catch((e) => {
        reportFailure(archiveMessage(e))
        remember(false)
      })
  }, [])
  const [settings, showSettings] = useState(false)
  const [overrides, select] = useState({})
  const [title, setTitle] = useState(''),
    [subtitle, setSubtitle] = useState(''),
    [hints, setHints] = useState('')
  useEffect(() => {
    if (!serverAvailable || settings) return
    const controller = new AbortController()
    call('status', {}, controller.signal).then(setKeys).catch(() => {})
    return () => controller.abort()
  }, [settings])
  const defaults = routeDefaults(keys)
  const speech = usable(keys, overrides.speech) ? overrides.speech : defaults.speech
  const writers = { ...(speech === 'local' && { local: '本地提纲' }), ...routes.writer.options }
  const writer = Object.hasOwn(writers, overrides.writer) && usable(keys, overrides.writer)
    ? overrides.writer
    : defaults.writer
  const cloud = [writer, speech].some(isCloud)
  const modelNote = cloud
    ? [isCloud(speech) && '音频送至 ' + vendors[speech], isCloud(writer) && '文字送至 ' + serviceName(writer)]
        .filter(Boolean)
        .join('，') + ' · 可能计费'
    : '本机处理 · 无 API 费用'
  const explore = exploreChoice ?? (writer === group2)
  function create(recordNow) {
    enter({
      title: title.trim() || '现场试讲',
      subtitle: subtitle.trim(),
      speech,
      writer,
      hints,
      saving,
      outline: [],
      records: [],
      review: !!keys.whisper && speech !== 'local',
      ...liveOptions(writer, explore, reviewStructure, reviewRelations),
      recordNow,
    })
  }
  return (
    <ModalLayer label="新建现场画布" close={close}>
      <section className="dialog setup">
        <div className="side-title">
          <h2>新建现场画布</h2>
          <button aria-label="关闭" className="tool" onClick={close}>
            <X />
          </button>
        </div>
        {archiveError && <p role="alert">{archiveError}</p>}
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
                <button
                  onClick={() =>
                    loadSession(entry.id)
                      .then(enter)
                      .catch((e) => reportFailure(archiveMessage(e)))
                  }
                >
                  <strong>{entry.title}</strong>
                  <small>
                    {new Date(entry.updated).toLocaleString('zh-CN')}　{entry.topics} 个话题 ·{' '}
                    {entry.versions.length} 个存档
                  </small>
                </button>
                <button
                  className="tool"
                  aria-label={'删除保存的' + entry.title}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        '永久删除「' +
                          entry.title +
                          '」及其原文、讲者备注、观众投稿和全部 ' +
                          entry.versions.length +
                          ' 个存档？',
                      )
                    )
                      return
                    try {
                      await removeSession(entry.id, entry)
                      history(await listLibrary())
                    } catch (e) {
                      reportFailure(archiveMessage(e))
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
              create(false)
            }}
          >
            <label>
              主题
              <input
                data-initial-focus=""
                maxLength={11}
                placeholder="选填，默认为现场试讲"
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
            <button
              type="button"
              className="setup-models"
              aria-haspopup="dialog"
              aria-label="模型设置"
              onClick={() => showSettings(true)}
            >
              <SlidersHorizontal size={17} />
              <span>
                模型设置
                <small>{routes.speech.options[speech]} · {writers[writer]}</small>
              </span>
              <ChevronRight size={16} />
            </button>
            {speech !== 'local' && (
              <label>
                专有名词
                <input
                  maxLength={600}
                  placeholder="人名、公司名、英文缩写，或一键载入场景词表（选填）"
                  value={hints}
                  onChange={(e) => setHints(e.target.value)}
                />
                <TermTools value={hints} onChange={setHints} />
              </label>
            )}
            <label className="save-toggle">
              <input type="checkbox" checked={explore} onChange={(e) => startExploring(e.target.checked)} />
              启用实时画布与知识补充（分享和联网另行开启）
            </label>
            {explore && fieldWriter(writer) && (reviewStructure || reviewRelations) && (
              <small className="setup-reviews">已启用云端复核，另计费。可在模型设置中调整。</small>
            )}
            <label className="save-toggle">
              <input type="checkbox" checked={saving} onChange={(e) => remember(e.target.checked)} />
              {isDesktop ? '在这台 Mac 上' : '在此浏览器'}自动保存画布、原文、讲者备注和投稿
            </label>
            <details className="setup-info">
              <summary>{modelNote}</summary>
              <p className="fine">
                {cloud
                  ? (isCloud(speech)
                      ? '音频和专名提示将发送到 ' + vendors[speech] + '。'
                      : speech.startsWith('whisper')
                        ? 'Whisper 在本机听写。'
                        : '') +
                    (isCloud(writer) ? '发言文字和提纲将发送到 ' + serviceName(writer) + '。' : '') +
                    '云端调用可能计费。'
                  : (speech.startsWith('whisper') ? 'Whisper 在本机听写。' : '') +
                    (writer === 'qwen' ? '千问 3 在本机提炼观点。' : '') +
                    '当前流程不调用收费 API。'}
                {speech !== 'local' ? '请先征得发言者同意。' : ''}
                {speech === 'whisper-speakers' ? '按声音粗分发言人。' : ''}
                {keys.whisper &&
                  speech === 'aliyun' &&
                  (explore
                    ? '百炼定稿直接送入画布，本机复听短句和公式。'
                    : '百炼实时出字，停顿后本机复听整句再定稿。')}
                {explore && fieldWriter(writer) && '定稿后会较快逐段整理，连续发言时可能增加请求次数。'}
                {keys.whisper && speech === 'gemini' && '本机实时出字，停顿后 Gemini 听完整段再定稿。'}
                {speech !== 'local' && keys.whisper ? '长段复听在本机进行，音频不落盘。' : ''}
                {writer === 'excerpt' ? '摘录保留原句片段，可随时校对。' : ''}
              </p>
            </details>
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
                className="city-example"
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
              <button className={speech === 'local' ? 'confirm' : 'secondary'} type="submit">
                创建画布
              </button>
              {speech !== 'local' && (
                <button type="button" className="confirm" onClick={() => create(true)}>
                  <Mic size={15} />
                  创建并收音
                </button>
              )}
            </div>
          </form>
        )}
      </section>
      {settings && (
        <AiSettings
          initialTab="session"
          close={() => showSettings(false)}
          onStatus={setKeys}
          onDefaultsChanged={(task) => select(({ [task]: removed, ...rest }) => rest)}
          sessionOptions={
            <SessionModels
              speech={speech}
              writer={writer}
              speechList={Object.entries(routes.speech.options).filter(([id]) => usable(keys, id))}
              writerList={Object.entries(writers).filter(([id]) => usable(keys, id))}
              onSpeech={(id) =>
                select({
                  ...overrides,
                  speech: id,
                  ...(id !== 'local' && writer === 'local' && { writer: 'excerpt' }),
                  ...(id === 'local' && writer === 'excerpt' && { writer: 'local' }),
                })
              }
              onWriter={(id) => select({ ...overrides, writer: id })}
              changed={Object.keys(overrides).length > 0 || !reviewStructure || !reviewRelations}
              reset={() => {
                select({})
                setReviewStructure(true)
                setReviewRelations(true)
              }}
            >
              {explore && fieldWriter(writer) && (
                <ModelReviews
                  writer={writer}
                  structure={reviewStructure}
                  relations={reviewRelations}
                  setStructure={setReviewStructure}
                  setRelations={setReviewRelations}
                />
              )}
              <div className="ai-note">{modelNote}</div>
            </SessionModels>
          }
        />
      )}
    </ModalLayer>
  )
}

function microphone(service, hints, report, finish, meter, review, clauses, captions, contextPayload) {
  let context,
    stream,
    link,
    disconnected,
    stopTimer,
    worker,
    closed = false,
    reconnecting = false,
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
    clearTimeout(stopTimer)
    link?.cancel()
    finish(msg || disconnected)
  }
  async function start() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return close('当前环境不支持收音，请检查麦克风权限')
      context = new AudioContext({ sampleRate: 24000 })
      await context.resume()
      const url = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' }))
      try {
        await context.audioWorklet.addModule(url)
      } finally {
        URL.revokeObjectURL(url)
      }
      if (closed) return
      if (isDesktop && isCloud(service)) {
        try {
          await call('prepare', { provider: service })
        } catch (error) {
          return close(error.message)
        }
        if (closed) return
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (closed) {
        release()
        return
      }
      stream.getAudioTracks()[0].onended = () => {
        disconnected = '麦克风已断开，已停止收音'
        stop()
      }
      link = microphoneLink({
        service,
        hints,
        review,
        clauses,
        finish: close,
        report(item) {
          if (item.final && contextPayload) link?.updateContext(contextPayload())
          if (item.reconnecting) reconnecting = true
          if (item.restart) reconnecting = false
          if (item.stopping) stopping = true
          if (item.limit) release()
          report(item)
        },
        start() {
          try {
            worker = new AudioWorkletNode(context, 'mic-frames')
            worker.port.onmessage = ({ data }) => {
              if (closed) return
              if (data === 'stop') return drain()
              const strength = microphoneLevel(data)
              meter.current?.style.setProperty('--strength', String(strength))
              if (!stopping && !reconnecting) captions?.level(strength)
              link.frame(data)
            }
            worker.onprocessorerror = () => {
              if (closed || stopping) return
              stopping = true
              report({ stopping: true })
              disconnected = '麦克风处理异常，已停止收音'
              drain()
            }
            context.createMediaStreamSource(stream).connect(worker).connect(context.destination)
          } catch {
            close('麦克风处理器启动失败，请重试')
          }
        },
      })
    } catch (e) {
      if (e.name === 'NotAllowedError') close('未获麦克风权限，请在系统隐私设置中允许使用麦克风后重试')
      else if (e.name === 'NotFoundError') close('没有找到麦克风，请连接设备后重试')
      else close('无法收音，请确认麦克风权限和输入设备')
    }
  }
  function drain() {
    clearTimeout(stopTimer)
    release()
    link?.stop()
  }
  function stop() {
    if (!worker) return close()
    if (stopping || closed) return
    stopping = true
    report({ stopping: true })
    // A detached device can suspend the worklet before its 'stop' reply.
    stopTimer = setTimeout(drain, 400)
    worker.port.postMessage('finish')
  }
  Promise.resolve().then(() => !closed && start())
  return {
    cancel: () => close(),
    stop,
    updateContext(payload) {
      link?.updateContext(payload)
    },
  }
}

// Only public finalized turns and the current outline may inform ASR decoding.
function contextPayload(s, hints = '') {
  if (!s) return { hints, recent: [], outline: [] }
  const recent = (s.records || [])
    .filter(
      (r) =>
        r &&
        typeof r.text === 'string' &&
        !r.private &&
        !r.withdrawn &&
        !r.partial &&
        !r.draft &&
        r.speakerReview == null &&
        r.final !== false,
    )
    .slice(-3)
    .map((r) => ({ text: r.text.slice(0, 120) }))
  const outline = (s.outline || []).slice(0, 12).map((b) => ({
    label: String(b.label || '').slice(0, 14),
    points: (Array.isArray(b.points) ? b.points : []).slice(0, 2).map((p) => String(p || '').slice(0, 40)),
  }))
  return { hints: String(hints || '').slice(0, 600), recent, outline }
}

export function useStudio({
  say,
  captionInput,
  openPanel,
  panelOpen,
  openMinutes,
  resetCamera,
  positions,
  followPage,
  visuals,
  paused,
  width,
  infinite,
  fieldArt,
  canvasView,
  resetField,
  artBlocked,
  fieldDecision,
}) {
  const [desk, setDesk] = useState(deskData)
  const [archive, showArchive] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [session, set] = useState(null),
    [draft, type] = useState(''),
    [state, status] = useState('')
  const [listening, listen] = useState(false),
    [seconds, setSeconds] = useState(0),
    [warning, warn] = useState('')
  const [partial, preview] = useState(''),
    [checking, setChecking] = useState(false),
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
    inFlight = useRef([]),
    jumpTo = useRef(null),
    doing = useRef(false),
    bottom = useRef(null),
    fileInput = useRef(null)
  const meter = useRef(null)
  // Presenter only. This ref is deliberately outside session, stage and canvas().
  const shadow = useRef(null)
  const sound = useOriginal(say)
  const activeEngine = useRef('legacy')
  // A capture callback outlives the render that launched it. In particular
  // "start and record" switches views and creates the microphone together.
  const liveCanvas = useRef(infinite)
  liveCanvas.current = infinite
  const [mode, setMode] = useState('legacy')
  const previousProjection = useRef(null)
  const architecture = useRef(null)
  const relationLane = useRef(null)
  const [quick, setQuick] = useState(null)
  const [proofs, setProofs] = useState(new Map())
  const [formulaReviews, setFormulaReviews] = useState([])
  // Key by record identity, never a mutable row number. This is presenter
  // state only. It is neither included in sessions nor sent to viewers.
  const [unpublished, setUnpublished] = useState(new Map())
  const repairs = useRef(null)
  if (!repairs.current) repairs.current = repairPool()
  const shortGate = useRef(null)
  function clearProofs() {
    repairs.current = repairPool()
    setUnpublished(new Map())
    setQuick(null)
    setProofs(new Map())
    setFormulaReviews([])
  }
  const trial = useRef(false)
  function connectEngine(next, value) {
    activeEngine.current = value
    setMode(value)
    if (value === 'on' || value === 'preview' || next.guardSources || next.engineV2) trial.current = true
    if (!shadow.current && (value !== 'legacy' || trial.current)) {
      shadow.current = createShadow(next.id)
      shadow.current.sync(
        next.records,
        next.outline.map((b) => ({ id: b.topicId, label: b.label })),
        { restoring: true, snapshot: next.engineV2 },
      )
      next.judgments = next.engineV2?.actions || []
      next.suggestions = unpackProposals(next.engineV2, shadow.current.rows)
      if (!next.routeBook && next.engineV2?.arrangement) {
        const book = readArrangement(next, next.engineV2.sources, next.engineV2.arrangement)
        if (book) next.routeBook = book
      }
    }
    if (value === 'legacy' && !trial.current) shadow.current = null
  }
  function changeEngine(nextMode) {
    setQuick(null)
    const next = { ...current.current, artLimit: 0 }
    connectEngine(next, nextMode)
    current.current = next
    set(next)
    resetField()
    say(
      nextMode === 'on'
        ? '本场已启用新版画布，自动生图需单独授权'
        : nextMode === 'preview'
          ? '仅讲者预览新版画布'
          : '独立投影沿用原版画布',
    )
  }
  const turn = useRef([]),
    boundary = useRef(0),
    nextBatch = useRef(),
    followNew = useRef(followPage),
    browsing = useRef(false),
    showingOverview = useRef(false),
    failed = useRef(false)
  followNew.current = followPage
  function update(patch) {
    if (!followNew.current && patch.records && !Object.hasOwn(patch, 'overview'))
      patch = { ...patch, overview: showingOverview.current }
    if (patch.outline) patch = { ...patch, outline: identifyTopics(patch.outline, current.current?.outline) }
    if (patch.records && shadow.current)
      shadow.current.sync(
        patch.records,
        (current.current?.outline || []).map((b) => ({ id: b.topicId, label: b.label })),
      )
    current.current = { ...current.current, showcase: false, ...patch }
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
    if (jumpTo.current != null || recordNodes.current?.filtered) return
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [session?.records.length, partial])
  // Use exactly the same payload for a named version and the working copy.
  // Restore interrupted requests as manual retries, never as automatic calls.
  function canvas() {
    const pendingBatches = [...inFlight.current, ...queue.current]
    if (turn.current.length) pendingBatches.push([...turn.current])
    const data = { ...session, pendingBatches, desk, positions, draft, edit, theme: visuals.theme }
    delete data.structureReview
    delete data.relationReview
    delete data.reviewRelations
    if (trial.current) data.guardSources = true
    if (mode === 'on' && shadow.current)
      data.engineV2 = snapshotFor(data, shadow.current, session.judgments, session.suggestions, projection)
    else if (trial.current && mode === 'legacy') delete data.engineV2
    return data
  }
  async function storeVersion(name) {
    const info = await saveVersion(canvas(), name)
    if (current.current?.id !== session.id) return
    if (!session.saving) update({ saving: true })
    else if (current.current === session) {
      setSaveError(false)
      mark(true)
    }
    say('已存档「' + info.name + '」')
  }
  function openArchive() {
    if (correction) return say('请先完成或取消当前校对')
    showArchive(true)
  }
  useEffect(() => {
    if (!session) return
    function shortcut(e) {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 's' || e.altKey || e.shiftKey) return
      e.preventDefault()
      if (
        e.repeat ||
        e.isComposing ||
        document.querySelector('.app.presenting, .director, dialog[open], .veil')
      )
        return
      openArchive()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [!!session, correction, say])
  useEffect(() => {
    let valid = true
    setSaveError(false)
    if (session?.saving) {
      mark(false)
      saveSession(canvas())
        .then(() => {
          if (valid) mark(true)
        })
        .catch(() => {
          if (valid) {
            setSaveError(true)
            say('自动保存失败，请及时导出纪要并另存工作台内容')
          }
        })
    } else mark(false)
    return () => {
      valid = false
    }
  }, [session, desk, draft, edit, positions, say, visuals.theme])
  const hasDesk = !!(
    desk.notes ||
    desk.ideas.length ||
    desk.history?.length ||
    desk.stars?.length ||
    desk.topicRules?.length ||
    desk.poll
  )
  const untouched =
    session?.showcase &&
    !hasDesk &&
    (draft === asNotes(session.outline) || (session.topicStep != null && !draft)) &&
    !Object.keys(positions).length
  useEffect(() => {
    if ((!session && !hasDesk) || untouched || (saved && !state && !thinking)) return
    const guard = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [!!session, saved, !!state, thinking, untouched, hasDesk])
  function enter({ sample, audioFile, recordNow, startExploring, desk: restored, ...data }) {
    captionInput?.clear()
    if (typeof startExploring === 'boolean') liveCanvas.current = startExploring
    clearProofs()
    sound.stop()
    showArchive(false)
    setDesk(deskData(restored))
    const next = { id: crypto.randomUUID(), page: 0, photos: {}, ...data, artLimit: 0 }
    next.outline = identifyTopics(next.outline)
    browsing.current = false
    next.records = transcriptRows(next.records || [])
    shadow.current = null
    previousProjection.current = null
    architecture.current = reviewSchedule()
    relationLane.current = relationSchedule()
    trial.current = false
    connectEngine(
      next,
      startExploring === true
        ? 'on'
        : startExploring === false
          ? 'legacy'
          : engineMode(
              location.search || (document.documentElement.dataset.field === 'trial' ? '?engine=on' : ''),
            ),
    )
    queue.current = (next.pendingBatches || []).map((ids) => [...ids])
    failed.current = !!queue.current.length
    inFlight.current = []
    jumpTo.current = null
    turn.current = []
    boundary.current = 0
    current.current = next
    setSeconds(next.elapsed || 0)
    listen(false)
    preview('')
    warn('')
    set(next)
    type(data.draft ?? (data.writer === 'local' ? asNotes(data.outline) : ''))
    status('')
    setError(failed.current ? '有未完成的整理任务。' : '')
    setEdit(!!data.edit)
    setPrior(null)
    correct(null)
    const needsText = next.speech === 'local' && !next.showcase && !next.records.length && !next.outline.length
    openPanel(needsText || !!data.edit || failed.current)
    if (sample) toggle(sample, next, true)
    else if (audioFile) toggle(audioFile, next)
    else if (recordNow && next.speech !== 'local') toggle(null, next)
  }
  function apply(outline, more = {}) {
    const old = current.current
    setPrior({
      outline: old.outline,
      page: old.page,
      sources: old.sources,
      overview: old.overview,
      rejectedGroups: old.rejectedGroups,
      corrected: old.corrected,
      needsReview: old.needsReview,
    })
    const page = Math.min(old.page, Math.max(0, Math.ceil(outline.length / 4) - 1))
    update({ outline, page, ...(!followNew.current ? { overview: showingOverview.current } : {}), ...more })
    if (current.current.page !== old.page && !showingOverview.current) resetCamera()
  }
  function applyTurn({ outline, sources, grouped, active = outline.length - 1 }, records) {
    const s = current.current
    const follow = followNew.current && !browsing.current && active >= 0
    const page = follow ? Math.floor(active / 4) : s.page
    apply(outline, { sources, page, ...(records ? { records } : {}) })
    if (grouped) {
      const change = topicStructure(current.current, [], false).groups.at(-1)
      if (change && change.ref === current.current.records.length - 1)
        setPrior((old) => ({ ...old, rejectedGroups: [...(s.rejectedGroups || []), change.signature] }))
      else setPrior(null)
    }
    if (active >= 0 && active < s.outline.length - 1 && s.outline[active]?.label === outline[active]?.label)
      say('已补充「' + outline[active].label + '」')
  }
  function observeCommit(ticket, indices) {
    if (!ticket) return
    const s = current.current
    const owners = indices.map((i) => s.outline.find((b) => s.sources?.[b.label]?.includes?.(i))?.label)
    shadow.current?.mark('commit', ticket, undefined, owners)
  }
  // Only pursue gaps when the main queue is idle. The supplemental response
  // has no authority to move a new topic back to a previous speaker.
  async function fillGap(turn) {
    const owner = current.current
    const adapter = shadow.current
    if (!capture.current || queue.current.length || turn.coverage.length === 0 ||
        activeEngine.current !== 'on' || !adapter || !liveCanvas.current) return
    const request = repairs.current.take(turn, owner, adapter)
    if (!request) return
    const { ticket, refs, input, focus } = request
    adapter.mark('repair-request', ticket)
    try {
      const result = await call('outline', input)
      const live = current.current
      if (!live || owner.id !== live.id || adapter !== shadow.current || activeEngine.current !== 'on' ||
          live.outline !== owner.outline || live.records.length !== owner.records.length ||
          live.needsReview || live.summaryReview || !fieldWriter(live.writer) ||
          screenSources(stageView(live), adapter.rows).blocked.has(focus.ref)) return
      const next = judgeTurn({ ...request, live, result, shadow: adapter })
      if (!next.change) return
      adapter.mark('repair-decision', ticket)
      if (next.extras.routeBook) update({routeBook:next.extras.routeBook})
      applyTurn({ ...next.change, active: -1 })
      observeCommit(ticket, refs)
      const remain = turn.coverage.filter((r) => r.ref === focus.ref && (r.status === 'held' || (r.status === 'missing' && (r.start !== focus.start || r.end !== focus.end))))
      setUnpublished((before) => {
        const after = new Map(before)
        if (!remain.length) after.delete(live.records[focus.ref])
        else after.set(live.records[focus.ref], '部分已整理，另有 ' + remain.length + ' 处待核')
        return after
      })
    } catch {
      // The first pass is already committed. Keep the presenter's retry entry.
      adapter.mark('repair-held', ticket)
    }
  }
  async function process() {
    clearTimeout(nextBatch.current)
    nextBatch.current = null
    if (doing.current) return
    failed.current = false
    setError('')
    doing.current = true
    wait(true)
    try {
      while (queue.current.length) {
        const s = current.current
        const first = queue.current[0]
        const wholeFile = isCloud(s.writer) && first.length > 0 && first.every((i) => s.records[i]?.imported)
        if (wholeFile) {
          const groups = recordingGroups(s.records, first)
          if (groups.length !== 1 || groups[0].length !== first.length) {
            queue.current.splice(0, 1, ...groups)
            continue
          }
        }
        const batch = queue.current.splice(0, wholeFile || ['qwen', 'deepseek', group2].includes(s.writer) ? 1 : 4)
        inFlight.current = batch
        try {
          if (wholeFile) {
            const approved = first.filter((i) => !isPrivate(s.records[i].text))
            if (!approved.length) continue
            const ticket = shadow.current?.batch(approved)
            shadow.current?.mark('request', ticket)
            const result = await call('transcript', {
              provider: s.writer,
              title: s.title,
              sceneMode: s.sceneMode,
              text: approved.map((i) => s.records[i].text).join('\n'),
            })
            if (s.id !== current.current?.id) return
            shadow.current?.mark('decision', ticket)
            const summaryReview = [s.summaryReview, result.summaryReview].filter(Boolean).join('、')
            apply(appendRecording(s.outline, result.outline), { summaryReview })
            observeCommit(ticket, approved)
            if (summaryReview) warn('请检查提纲 · ' + summaryReview)
            continue
          }
          const refs = batch.flat().filter((i) => !isPrivate(s.records[i].text) && !forecast(s.records[i]))
          if (!refs.length) continue
          const ticket = shadow.current?.batch(refs)
          const direct = refs.length === 1 && literalTurn(s, s.records[refs[0]], refs[0])
          if (direct) {
            shadow.current?.mark('local', ticket)
            applyTurn(direct)
            observeCommit(ticket, refs)
            continue
          }
          const text = refs.map((i) => s.records[i].text).join('\n')
          const previous = writerContext(s.outline, text)
          const context = fieldWriter(s.writer) ? analysisInput(s, refs) : null
          shadow.current?.mark('request', ticket)
          const fieldRequest =
            activeEngine.current === 'on' && liveCanvas.current && context?.turns.length === refs.length
          const response = await call('outline', {
            ...(context?.turns.length === refs.length ? context : {}),
            ...(fieldRequest && { engineVersion: 2 }),
            ...(fieldRequest && refs.every((i) => s.records[i].recorded && !s.records[i].imported) && {
              threads: threadRequest(previousProjection.current),
              ...(s.writer === group2 && { sessionId: s.id, liveReview: true }),
            }),
            provider: s.writer,
            title: s.title,
            previous,
            text,
          })
          const { outline: delivered, warning, events, proposals } = response
          if (s.id !== current.current?.id) return
          shadow.current?.mark('decision', ticket)
          if (
            s.outline !== current.current.outline ||
            (fieldRequest && !shadow.current?.valid(ticket)) ||
            refs.some((i) => s.records[i] !== current.current.records[i])
          )
            throw Error('提纲或原文已更新，已保留当前画面')
          if (warning) say(warning)
          const recorded = batch.flat().map((index) => s.records[index])
          const checkSpoken = fieldRequest && recorded.every((r) => r.recorded)
          if (checkSpoken) {
            if (activeEngine.current !== 'on') continue
            const turn = judgeTurn({ live: s, refs, context, previous, result: response, shadow: shadow.current, ticket, writerModel: response.writerModel })
            if (turn.stale) continue
            repairs.current.count()
            setUnpublished((before) => {
              const next = new Map(before)
              for (const ref of refs) {
                const row = s.records[ref]
                if (turn.notices.has(ref)) next.set(row, turn.notices.get(ref))
                else next.delete(row)
              }
              return next
            })
            if (Object.keys(turn.extras).length) update(turn.extras)
            if (turn.change) applyTurn(turn.change)
            if (turn.change || turn.relationOnly) observeCommit(ticket, refs)
            else if (turn.reason) say('这段原文已保存，未能提炼成要点，暂不上屏')
            if (turn.reason) void fillGap(turn)
            setError('')
            continue
          }
          if (withholdRecordedOutline(delivered, previous, recorded)) {
            setError('')
            say('这段原文已保存，未能提炼成要点，暂不上屏')
            continue
          }
          if (fieldRequest && activeEngine.current === 'on' && proposals?.length) {
            const valid = bindProposals(proposals, context, shadow.current, ticket)
            if (valid.length)
              update({ suggestions: [...(current.current.suggestions || []), ...valid].slice(-300) })
          }
          if (events?.length) update({ semanticEvents: attachEvents(s, events, refs, response.writerModel || 'deepseek-flash') })
          applyTurn(mergeTopics(s, delivered, refs, previous))
          observeCommit(ticket, refs)
          setError('')
        } catch (e) {
          if (s.id !== current.current?.id) return
          failed.current = true
          queue.current.unshift(...batch)
          setError(e.message || '请重试')
          break
        } finally {
          inFlight.current = []
        }
      }
    } finally {
      if (current.current) update({ pendingBatches: [...queue.current] })
      capture.current?.updateContext?.(contextPayload(current.current, current.current?.hints))
      doing.current = false
      wait(false)
    }
  }
  function flushTurn(size = turn.current.length) {
    clearTimeout(nextBatch.current)
    nextBatch.current = null
    if (!turn.current.length) return
    const queued = turn.current.splice(0, size)
    queue.current.push(queued)
    shadow.current?.mark('queued', shadow.current.batch(queued))
    boundary.current = 0
    if (!failed.current) process()
    else update({ pendingBatches: [...queue.current] })
  }
  function enqueue(
    text,
    speaker = '',
    at,
    auto = false,
    file = false,
    to,
    speakerReview,
    heard,
    wholeFile = false,
    original,
  ) {
    const s = current.current
    const record = {
      ...(auto ? { recorded: true } : {}),
      ...(heard ? { heard } : {}),
      ...(wholeFile ? { imported: true } : {}),
      ...(s.speech === 'whisper-speakers' && Object.hasOwn(speakerNotes, speakerReview)
        ? { speakerReview }
        : {}),
      ...(to != null ? { to: clockLabel(to) } : {}),
      text,
      speaker,
      at:
        typeof at === 'string'
          ? at
          : at != null
            ? clockLabel(at)
            : new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    }
    const records = [...s.records, record]
    if (original) sound.retain(record, original.file, original.start, original.end)
    shadow.current?.sync(
      records,
      s.outline.map((b) => ({ id: b.topicId, label: b.label })),
      {
        begin: at,
        end: to,
      },
    )
    if (s.writer === 'excerpt') {
      const indices = [records.length - 1]
      const ticket = shadow.current?.batch(indices)
      const next =
        literalTurn(s, record, records.length - 1) ||
        appendExcerpt(s.outline, s.sources, record, records.length - 1)
      shadow.current?.mark('local', ticket)
      applyTurn(next, records)
      observeCommit(ticket, indices)
      return
    }
    setPrior(null)
    update({ records })
    if (wholeFile) {
      // Hold until the last phrase. One coherent summary instead of sending
      // a cloud request every few seconds of a prerecorded debate.
      turn.current.push(records.length - 1)
      return
    }
    if (auto && (['qwen', 'deepseek', group2].includes(s.writer) || !file)) {
      // A very short final exchange belongs with the last answer, not on an empty page.
      const recent = turn.current.slice(boundary.current).map((i) => records[i])
      const realtime = !file && activeEngine.current === 'on' && fieldWriter(s.writer) && liveCanvas.current
      if (startsTurn(recent, record) || (realtime && splitLiveTurn(recent.at(-1), record))) {
        if (file) boundary.current = turn.current.length
        else flushTurn()
      }
      turn.current.push(records.length - 1)
      if (
        boundary.current &&
        turn.current.slice(boundary.current).reduce((n, i) => n + records[i].text.length, 0) >= 40
      )
        flushTurn(boundary.current)
      if (!file && !nextBatch.current)
        nextBatch.current = setTimeout(
          () => flushTurn(),
            realtime
            ? liveWait(record.text, doing.current || queue.current.length > 0)
            : fieldWriter(s.writer) && !s.outline.length
              ? 3800
              : 10000,
        )
      return
    }
    flushTurn()
    queue.current.push([records.length - 1])
    shadow.current?.mark('queued', shadow.current.batch([records.length - 1]))
    if (!failed.current) process()
    else update({ pendingBatches: [...queue.current] })
  }
  function showRecords() {
    listen(false)
    openPanel(true)
  }
  function editOutline() {
    type(asNotes(session.outline))
    setEdit(true)
    showRecords()
  }
  function showText() {
    listen(true)
    openPanel(true)
  }
  function toggle(file = null, source = session, trial = false) {
    if (state) {
      status('收尾中')
      capture.current?.stop()
      return
    }
    if (capture.current || !source || (source === session && (correction || doing.current || failed.current)))
      return
    warn('')
    const wholeFile = !!file && !trial && isCloud(source.writer)
    const baseline = source.elapsed || 0
    let elapsed = baseline
    const captions = file ? null : captionInput
    const merge = drafts(captions, () => current.current?.id === source.id ? current.current : null)
    let activeDraft = ''
    const speakers = speakerSession(source.records, source.speakerHighWater)
    const handles = new Map()
    let prepared
    status(file ? '读取中' : '连接中')
    const run = (item) => {
      if (item.phrase) {
        const event = item.phrase
        shadow.current?.phrase(event)
        if (event.action === 'cancel') {
          if (prepared?.key === event.key) prepared = null
          setQuick((old) => (old?.key === event.key ? null : old))
        } else if (shortGate.current && ['on', 'preview'].includes(activeEngine.current)) {
          const graph = previousProjection.current?.graph
          if (event.action === 'prepare') {
            prepared = prepareFocus(graph, current.current, event)
            setQuick(null)
          }
          if (event.action === 'verified') {
            const id = focusForScreen(prepared, event, graph)
            setQuick(id ? { ...prepared, id: item.id } : null)
          }
        }
        return
      }
      if (item.independent) {
        const row = handles.get(item.id)
        if (row && shadow.current?.current(row.sourceId)?.revision === row.revision)
          setProofs((old) =>
            new Map(old).set(row.sourceId, { revision: row.revision, text: item.independent }),
          )
        handles.delete(item.id)
        return
      }
      if (item.stopping) status('收尾中')
      if (item.stopping || item.reconnecting || item.restart) merge(item)
      if (item.restart) {
        setQuick(null)
        handles.clear()
        prepared = null
        speakers.restart()
        activeDraft = ''
        preview('')
        setChecking(false)
      }
      if (item.ready) status(trial ? '试跑中' : file ? '导入 0%' : '正在收音')
      if (item.percent !== undefined && !trial) status('导入 ' + item.percent + '%')
      if (item.elapsed != null || item.at != null || item.to != null) {
        elapsed = Math.max(elapsed, baseline + (item.elapsed ?? item.to ?? item.at))
        setSeconds(elapsed)
      }
      if (item.warning) warn(item.warning)
      if (item.review) {
        const segment = {
          text: item.review,
          ...(item.captionCheck ? { captionCheck: true } : {}),
          at: clockLabel(baseline + item.at),
          to: clockLabel(baseline + item.to),
        }
        update({ reviews: [...(current.current.reviews || []), segment], elapsed })
      }
      const voice = item.final && speakers.identify(item.speaker, item.speakerReview)
      if ('partial' in item || 'final' in item) {
        if ('final' in item) setQuick((old) => (old?.id === item.id ? null : old))
        if (item.partial && !item.final)
          shadow.current?.draft(
            undefined,
            item.at != null ? baseline + item.at : undefined,
            item.to != null ? baseline + item.to : undefined,
          )
        setChecking(!!item.checking)
        activeDraft = merge(item, voice?.review)
        preview(activeDraft)
      }
      if (item.final) {
        const { speaker, review, highWater } = voice
        current.current = { ...current.current, elapsed, speakerHighWater: highWater }
        enqueue(
          item.final,
          speaker,
          baseline + (item.at ?? 0),
          true,
          !!file && !trial,
          item.to != null ? baseline + item.to : undefined,
          review,
          item.heard,
          wholeFile,
          file ? { file, start: item.at, end: item.to } : null,
        )
        const last = shadow.current?.rows.at(-1)
        if (item.id && last) {
          handles.set(item.id, { sourceId: last.sourceId, revision: last.revision })
          if (handles.size > 32) handles.delete(handles.keys().next().value)
        }
      }
    }
    const done = (msg) => {
      captions?.clear()
      setQuick(null)
      if (current.current) {
        // Keep incomplete hypotheses private. They never enter records, the
        // summarizer, or the projector as if the speaker had said them.
        const lost = msg && activeDraft.trim()
        if (lost) {
          const drafts = current.current.interruptedDrafts || []
          update({ elapsed, interruptedDrafts: [...drafts, { at: clockLabel(elapsed), text: activeDraft }] })
        } else update({ elapsed })
      }
      if (wholeFile && turn.current.length) {
        // Split very long files on complete speech boundaries. The backend
        // accepts at most 12,000 characters per independent outline.
        const records = current.current?.records || []
        const groups = recordingGroups(records, turn.current)
        turn.current = []
        queue.current.push(...groups)
        if (shadow.current)
          for (const group of groups) shadow.current.mark('queued', shadow.current.batch(group))
        if (msg) {
          failed.current = true
          update({ pendingBatches: [...queue.current] })
          setError('导入中断，已保留识别文字，核对后可重试整理。')
        } else process()
      } else flushTurn()
      preview('')
      setChecking(false)
      status('')
      capture.current = null
      if (msg) {
        say(msg)
        warn(msg)
      } else if (file) say('录音转写完成')
    }
    const args = [source.speech, source.hints, run, done]
    capture.current = file
      ? transcribeFile(file, ...args, { trial, review: source.review })
      : microphone(
          ...args,
          meter,
          source.review,
          ['on', 'preview'].includes(activeEngine.current),
          captions,
          () => contextPayload(current.current, source.hints),
        )
  }
  const previewBlocked = !!(correction || edit || draft)
  const blocked = !!state || thinking
  const recordDisabled = state === '收尾中' || edit || (!state && (thinking || !!correction || !!error))
  function retryRecord(index) {
    const s = current.current
    if (!s || s !== session || blocked || doing.current || correction || capture.current ||
        queue.current.length || turn.current.length || !infinite || activeEngine.current !== 'on' ||
        !fieldWriter(s.writer) || s.needsReview || !shadow.current) return
    const record = s.records[index]
    if (!unpublished.has(record) || !record.recorded || record.imported ||
        !analysisInput(s, [index]).turns.length || screenSources(stageView(s), shadow.current.rows).blocked.has(index))
      return say('这段原文已变化或不允许公开，未发送')
    queue.current.push([index])
    shadow.current.mark('queued', shadow.current.batch([index]))
    process()
  }
  function exit() {
    if (archive) return false
    if (correction) {
      showRecords()
      say('请先保存或取消校对')
      return false
    }
    if (blocked) {
      say('请先停止收音并等待处理完成')
      return false
    }
    if (
      !saved &&
      !untouched &&
      !window.confirm(
        hasDesk ? '画布和工作台记录尚未保存。确定结束并返回首页？' : '这份画布尚未保存。确定结束并返回首页？',
      )
    )
      return false
    clearTimeout(nextBatch.current)
    queue.current = []
    sound.stop()
    captionInput?.clear()
    clearProofs()
    set(null)
    current.current = null
    shadow.current = null
    openPanel(false)
    resetCamera()
    return true
  }
  const editing = edit || (session?.writer === 'local' && !session.records.length)
  const [artServices, setArtServices] = useState([])
  useEffect(() => {
    if (!picture || !serverAvailable) return
    let open = true
    setArtServices([])
    call('status')
      .then((data) => {
        if (!open) return
        const { art } = routeDefaults(data)
        setArtServices(
          art === 'local' ? [] : [...new Set([art, 'deepseek', 'gemini', 'openai'])].filter((p) => data[p]),
        )
      })
      .catch(() => open && setArtServices([]))
    return () => {
      open = false
    }
  }, [picture])
  const pages = Math.max(1, Math.ceil((session?.outline.length || 0) / 4))
  const flip = (delta) => {
    if (!session || session.page + delta < 0 || session.page + delta >= pages) return
    browsing.current = session.page + delta < pages - 1
    update({ page: session.page + delta, overview: false })
    resetCamera()
  }
  function submit() {
    const text = draft.trim()
    if (!text || correction || thinking || error) return
    if (editing) {
      try {
        const list = parseNotes(
          text,
          [],
          session.outline.some((b) => !b.points.length),
          (infinite && mode === 'on') || session.outline.some(
            (b) => b.label.length > 6 || b.points.some((p) => p.length > 20),
          ) ? fieldTextLimits : undefined,
        )
        apply(list, {
          corrected: true,
          needsReview: false,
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
      const rows = transcriptRows(
        text
          .split(/\n+/u)
          .map((line) => ({ text: line.trim() }))
          .filter((r) => r.text),
      )
      if (rows.some((r) => r.speaker) || (session.writer === 'excerpt' && rows.length > 1)) {
        for (const r of rows) enqueue(r.text, r.speaker, r.at || '')
      } else enqueue(text)
    }
  }
  const stage = useMemo(
    () =>
      stageView(
        session && { ...session, theme: visuals.theme, sceneMode: desk.sceneMode || session.sceneMode },
        visuals.emphasis,
        desk.topicRules,
        visuals.reactions,
      ),
    [session, visuals.emphasis, desk.topicRules, desk.sceneMode, visuals.reactions, visuals.theme],
  )
  const projection = useMemo(() => {
    if (!stage || !shadow.current || !trial.current) return null
    try {
      if (mode === 'legacy' || mode === 'shadow') return screenSources(stage, shadow.current.rows)
      return projectStage(
        stage,
        shadow.current,
        {
          hidden: desk.hideNames,
          theme: visuals.theme,
          actions: session.judgments,
          proposals: session.suggestions,
          formulaReviews,
          playable: sound.has,
          protectedPublicIds: canvasView?.anchor?.ids || [canvasView?.focusId].filter(Boolean),
        },
        previousProjection.current,
      )
    } catch {
      return {
        failed: true,
        fallback: {
          ...stage,
          title: '',
          subtitle: '',
          records: [],
          cover: null,
          outline: [],
          photos: {},
          structure: { groups: [] },
        },
      }
    }
  }, [stage, mode, desk.hideNames, visuals.theme, canvasView?.anchor, canvasView?.focusId, formulaReviews])
  shortGate.current = !!(infinite && !artBlocked && !canvasView && !correction && !edit)
  const quickFocus =
    shortGate.current && quick?.revision === projection?.graph?.revision ? quick?.nodeId : null
  useEffect(() => {
    if (!quickFocus) return
    const previous = shadow.current
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => {
        if (!document.hidden && document.querySelector('.field-mention'))
          previous?.phrase({ action: 'display', key: quick.key })
      })
    })
    const timeout = setTimeout(() => setQuick((old) => (old === quick ? null : old)), 4200)
    return () => {
      cancelAnimationFrame(id)
      clearTimeout(timeout)
    }
  }, [quickFocus, quick])
  React.useLayoutEffect(() => {
    if (projection?.graph) previousProjection.current = projection
  }, [projection])
  useEffect(()=>{
    if(!capture.current||!infinite||mode!=='on'||!session?.reviewStructure||!fieldWriter(session.writer)||session.needsReview||session.summaryReview||edit||correction||archive||!projection?.architecture)return
    const schedule=architecture.current
    const row=session.records.at(-1)
    if(!row?.recorded||row.imported||row.private||row.withdrawn||row.speakerReview||row.partial)return
    const task=schedule?.take(projection,performance.now(),true)
    if(!task)return
    const adapter=shadow.current
    const ticket=adapter.batch(session.records.map((_,i)=>i))
    call('architecture', { ...task.input, provider: session.writer }).then(answer=>{
      const result=task.finish(answer,previousProjection.current)
      const now=current.current
      if(!result||!capture.current||now?.id!==session.id||adapter!==shadow.current||!adapter.valid(ticket)||schedule!==architecture.current||!now.reviewStructure||now.needsReview||now.summaryReview||now.writer!==session.writer||activeEngine.current!=='on'||!liveCanvas.current)return
      update({structureReview:result})
    }).catch(()=>task.finish(null,null))
  },[projection,session,infinite,mode,edit,correction,archive])
  useEffect(() => {
    if (!capture.current || !infinite || mode !== 'on' || !session?.reviewRelations ||
        !fieldWriter(session.writer) || session.needsReview || session.summaryReview ||
        edit || correction || archive || !projection?.relationPoints?.length) return
    const schedule = relationLane.current
    const adapter = shadow.current
    const row = session.records.at(-1)
    if (!adapter || !row?.recorded || row.imported || row.private || row.withdrawn || row.speakerReview || row.partial) return
    const task = schedule?.take(projection, session.records, performance.now(), true)
    if (!task) return
    const ticket = adapter.batch(session.records.map((_, i) => i))
    call('relations', { ...task.input, provider: session.writer }).then(answer => {
      const result = task.finish(answer, previousProjection.current)
      const now = current.current
      if (!result || !capture.current || now?.id !== session.id || adapter !== shadow.current ||
          !adapter.valid(ticket) || schedule !== relationLane.current || !now.reviewRelations ||
          now.needsReview || now.summaryReview || now.writer !== session.writer ||
          activeEngine.current !== 'on' || !liveCanvas.current) return
      update({ relationReview: result })
    }).catch(() => task.finish(null, null))
  }, [projection, session, infinite, mode, edit, correction, archive])
  const pauseResearch = !!(artBlocked || correction || archive || edit || picture || state.startsWith('导入'))
  const research = useResearch({
    projection,
    stage,
    shadow,
    mode,
    infinite,
    paused: pauseResearch,
    manual: !!canvasView,
    hidden: desk.hideNames,
  })
  const researchPanel = useResearchPanel({
    research,
    stage,
    showRecord,
    rows: shadow.current?.rows,
    projection,
    proofs,
    reviews: formulaReviews,
    setReviews: setFormulaReviews,
    paused: pauseResearch,
    authority: shadow,
  })
  function playableRecord(id) {
    const point = projection?.knowledge?.nodes.find((n) => projection.publicIds.get(n.id) === id)
    if (!point?.refs.length) return
    const ref = point.refs[0]
    const index = shadow.current.rows.findIndex(
      (r) => r.sourceId === ref.sourceId && r.revision === ref.revision,
    )
    if (index < 0 || projection.blocked.has(index)) return
    return stage.records[index]
  }
  useEffect(() => {
    if (sound.playing && (!infinite || artBlocked || playableRecord(sound.playing) !== sound.record))
      sound.stop()
  }, [infinite, projection, sound.playing, artBlocked])
  const guide = useVisualGuide({
    live: infinite ? null : projection?.fallback || stage,
    current,
    update,
    width,
    visuals,
    mode: desk.sceneMode || stage?.sceneMode,
    names: !desk.hideNames,
    say,
    paused: paused || !followPage || !!picture || !!correction || editing || archive,
  })
  const drawing = useAutoArt({
    stage,
    field:
      infinite && (mode === 'on' || mode === 'preview')
        ? mode === 'on' && !projection?.failed
          ? (fieldArt ?? null)
          : null
        : undefined,
    current,
    theme: visuals.theme,
    update,
    say,
    paused: !!(
      artBlocked ||
      projection?.failed ||
      mode === 'preview' ||
      picture ||
      archive ||
      edit ||
      correction ||
      thinking ||
      error ||
      checking ||
      state.startsWith('导入') ||
      session?.pendingBatches?.length
    ),
  })
  showingOverview.current = !!stage?.overview
  function showTopic(index) {
    browsing.current = true
    update({ page: Math.floor(index / 4), overview: false, showcase: session.showcase })
    resetCamera()
  }
  function switchOverview() {
    browsing.current = false
    update({ overview: !stage.overview, showcase: session.showcase })
    resetCamera()
  }
  const recordNodes = useRef(null)
  const speakerChecks = useMemo(
    () =>
      session?.speech === 'whisper-speakers'
        ? session.records.flatMap((r, i) => (r.speakerReview ? [i] : []))
        : [],
    [session?.speech, session?.records],
  )
  useEffect(() => {
    if (jumpTo.current == null) return
    if (recordNodes.current) {
      recordNodes.current.jump(jumpTo.current)
      jumpTo.current = null
    }
  })
  function showRecord(index) {
    const r = current.current?.records[index]
    if (!r) return
    showRecords()
    if (edit) return say('请先完成提纲校对')
    if (correction && correction.index !== index) return say('请先完成当前发言的校对')
    if (!blocked && !correction) {
      correct({ index, speaker: r.speaker || '', text: r.text, original: r })
    } else jumpTo.current = index
  }
  function fix(confirmOnly = false) {
    const s = current.current
    if (
      blocked ||
      doing.current ||
      capture.current ||
      turn.current.length ||
      s?.records[correction.index] !== correction.original
    )
      throw Error('原文正在更新，请稍后重新选择')
    const before = { ...s, pendingBatches: [...queue.current] }
    const patch = confirmOnly
      ? { ...correctionUndo(before), records: [...before.records] }
      : correctionPatch(before, correction)
    // A bulk rename cannot verify the identity of every other uncertain turn.
    // A split verifies both halves of this specific turn.
    if (correction.original.speakerReview) {
      const count = correction.second == null ? 1 : 2
      for (let i = correction.index; i < correction.index + count; i++) {
        const { speakerReview, ...checked } = patch.records[i]
        patch.records[i] = checked
      }
    }
    const page = Math.min(s.page, Math.max(0, Math.ceil(patch.outline.length / 4) - 1))
    setPrior(correctionUndo(before))
    queue.current = [...patch.pendingBatches]
    jumpTo.current = correction.index
    shadow.current?.sync(patch.records, [], { split: correction.second == null ? -1 : correction.index })
    update({ ...patch, page })
    correct(null)
    if (page !== s.page) resetCamera()
    say(
      confirmOnly
        ? '已核对这段署名，可撤销'
        : patch.needsReview
          ? '已校对原文，原提纲保留待核对'
          : '原文已校对，可撤销',
    )
  }
  async function refreshTopic(topic, related) {
    if (blocked || !related?.length || !['qwen', 'deepseek', group2].includes(session.writer)) return
    const source = related
      .map((i) => session.records[i]?.text)
      .filter(Boolean)
      .join('\n')
    const slot = session.outline.findIndex((b) => b.label === topic)
    if (!source || slot < 0) return
    wait(true)
    try {
      const { outline } = await call('outline', {
        provider: session.writer,
        title: session.title,
        previous: [],
        text: source,
      })
      if (current.current?.id !== session.id || current.current.records !== session.records) return
      if (!outline?.[0]?.points?.length || outline[0].label === '原文片段')
        throw Error('信息不足，已保留原提纲')
      const label = outline[0].label
      const rename =
        topic.startsWith('原文片段') &&
        !session.outline.some((b) => b.label === label) &&
        !Object.hasOwn(session.photos || {}, topic)
      const next = session.outline.map((b, i) => {
        if (i !== slot) return b
        const { pointSources, ...original } = b
        return { ...original, label: rename ? label : topic, points: outline[0].points }
      })
      const patch = {}
      if (rename) {
        patch.sources = { ...session.sources, [label]: related }
        delete patch.sources[topic]
      }
      apply(next, patch)
      say('已根据校对后的原文更新要点，可撤销')
    } catch (e) {
      say(e.message || '整理未完成，已保留原提纲')
    } finally {
      wait(false)
    }
  }
  function panel(download, topic) {
    const heading = (
      <TranscriptHeading
        reading={listening}
        switchView={listening ? showRecords : showText}
        close={() => openPanel(false)}
      />
    )
    const minutes = openMinutes && (
      <MinutesButton
        open={openMinutes}
        available={!!(session.records.length || session.outline.length)}
        primary={listening && session.speech === 'local'}
      />
    )
    if (listening)
      return (
        <LiveText
          heading={heading}
          minutes={minutes}
          session={session}
          partial={partial}
          clearDrafts={() => update({ interruptedDrafts: [] })}
          state={state}
          seconds={seconds}
          checking={checking}
          reviewing={!!session.review}
          recordDisabled={recordDisabled}
          toggle={() => toggle()}
          meter={meter}
          say={say}
          warning={
            error ||
            warning ||
            (!state && speakerChecks.length
              ? speakerChecks.length + ' 段发言人待核对，请打开「现场记录」。'
              : '')
          }
        />
      )
    const related = Object.hasOwn(session.sources || {}, topic) ? session.sources[topic] : null
    return (
      <aside className="transcript studio" aria-label="现场记录">
        {heading}
        <div className="studio-body">
          {!editing && !correction && guide.button}
          <WorkStatus
            session={stage}
            drawing={drawing}
            stopDrawing={() => update({ artLimit: 0 })}
            state={state}
            thinking={thinking}
            saved={saved}
            confirmReview={() => update({ needsReview: false })}
            disabled={blocked || !!correction || editing}
          />
          {stage.structure.groups.length > 0 && !editing && (
            <div className="topic-links">
              {stage.structure.groups.map((g) => (
                <div key={g.signature}>
                  <button disabled={!!correction} onClick={() => showRecord(g.ref)} title="查看分组依据">
                    <strong>{g.label}</strong>
                    <span>{g.children.map((i) => session.outline[i].label).join('、')}</span>
                  </button>
                  <button
                    onClick={() => {
                      update({
                        rejectedGroups: [...(session.rejectedGroups || []), g.signature],
                        overview: true,
                      })
                      setPrior(null)
                      resetCamera()
                    }}
                  >
                    撤销分组
                  </button>
                </div>
              ))}
            </div>
          )}
          {!!session.rejectedGroups?.length && !editing && (
            <button
              className="link topic-restore"
              onClick={() => {
                update({ rejectedGroups: [], overview: true })
                resetCamera()
              }}
            >
              恢复自动分组
            </button>
          )}
          {state === '正在收音' && (
            <div className="mic-level" aria-label="麦克风输入电平" ref={meter}>
              <span />
            </div>
          )}
          <div className="studio-actions">
            <button onClick={() => pick(true)} disabled={!!correction}>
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
                  <button
                    onClick={() => fileInput.current.click()}
                    disabled={blocked || editing || !!correction || !!error}
                  >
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
              disabled={blocked || !prior || !!correction || (!!error && !prior?.records)}
              onClick={() => {
                if (prior.records) {
                  shadow.current?.sync(prior.records)
                  queue.current = [...(prior.pendingBatches || [])]
                  jumpTo.current = prior.records.findIndex((r, i) => session.records[i] !== r)
                  if (jumpTo.current < 0) jumpTo.current = null
                }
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
                disabled={!!correction}
                onClick={() => recordNodes.current?.jump(related[0], true)}
              >
                定位「{topic}」原文 · {related.length} 段
              </button>
              {['qwen', 'deepseek', group2].includes(session.writer) && (
                <button
                  className="source-jump"
                  disabled={blocked || !!correction || !!error}
                  title={
                    fieldWriter(session.writer)
                      ? '用 ' + (session.writer === group2 ? 'GPT-6 Luna' : 'DeepSeek') + ' 重新提炼这个话题，可能计费'
                      : '用本机千问重新提炼这个话题，保留标题和配图'
                  }
                  onClick={() => refreshTopic(topic, related)}
                >
                  重新提炼
                </button>
              )}
            </div>
          )}
          {session.summaryReview && <p role="status">请检查提纲 · {session.summaryReview}</p>}
          <div className="record-scroll">
            {editing ? (
              <>
                <strong>每行一个话题</strong>
                <p>
                  {infinite
                    ? '冒号后写要点，用分号分隔。每个话题最多 6 项。所有话题都保留在同一张画布上。'
                    : '冒号后写要点，用分号分隔。每个话题最多 6 项，每 4 个话题自动分页。前两项单位相同或都是时长，可自动转成对比图。'}
                </p>
              </>
            ) : (
              <>
                {!session.records.length && (
                  <p>
                    {state === '连接中'
                      ? '正在连接麦克风和转写服务，看到「正在收音」再开始说话。'
                      : state === '正在收音'
                        ? '现在可以讲话了。说完一句稍作停顿，文字会出现在这里，随后自动整理到画布。'
                        : session.speech.startsWith('whisper')
                          ? '可以直接收音，也可以导入录音。点已完成的句子可校对文字和发言人。'
                          : '输入发言或使用已配置的麦克风。点原文即可校对。'}
                  </p>
                )}
                {!!session.records.length && (
                  <TranscriptReview
                    key={session.id}
                    ref={recordNodes}
                    rows={session.records}
                    draft={correction}
                    change={correct}
                    save={fix}
                    blocked={blocked}
                    open={showRecord}
                    related={related}
                    checks={speakerChecks}
                    notes={speakerNotes}
                    unpublished={infinite && mode === 'on' ? unpublished : null}
                    retryRecord={!error && !session.needsReview && fieldWriter(session.writer) ? retryRecord : null}
                  />
                )}
                {partial && <p className="draft">{partial}</p>}
                {error && (
                  <p className="error">
                    {error}{' '}
                    {session.pendingBatches?.length > 0 &&
                      '待整理 ' + session.pendingBatches.length + ' 批。'}
                    {isCloud(session.writer) && '重试将发送至 ' + serviceName(session.writer) + '，可能计费。'}{' '}
                    <button className="link" disabled={blocked || !!correction} onClick={process}>
                      重试整理
                    </button>{' '}
                    <button
                      className="link"
                      disabled={blocked || !!correction}
                      onClick={() => {
                        failed.current = false
                        queue.current = []
                        setPrior(null)
                        update({ pendingBatches: [] })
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
          {!correction && (
            <div className="studio-form">
              {!editing && session.outline.length > 0 && (
                <div className="edit-row">
                  <button
                    disabled={blocked || (!!draft && session.writer !== 'local') || !!error}
                    onClick={editOutline}
                  >
                    校对提纲
                  </button>
                  {session.writer === 'excerpt' && <small>原文摘录 · 未经 AI 改写</small>}
                </div>
              )}
              {(editing || session.writer !== 'local') && (
                <>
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
                          type(session.writer === 'local' ? asNotes(session.outline) : '')
                        }}
                      >
                        取消
                      </button>
                    )}
                    <button
                      className="confirm"
                      disabled={!draft.trim() || thinking || !!error}
                      onClick={submit}
                    >
                      {editing ? '更新画布' : session.writer === 'excerpt' ? '添加摘录' : '提炼观点'}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {infinite && (
            <EnginePanel
              tools={researchPanel}
              mode={mode}
              change={changeEngine}
              decision={fieldDecision?.current}
              art={mode === 'on' ? fieldArtStage(stage, fieldArt ?? null)?.artPlan : null}
              projection={mode === 'on' || mode === 'preview' ? projection : null}
              rows={shadow.current?.rows}
              actions={session.judgments || []}
              decide={(judgments) => update({ judgments })}
              showRecord={showRecord}
            />
          )}
          {shadow.current && mode !== 'legacy' && (
            <button
              className="link"
              onClick={() =>
                downloadFile(
                  '织语-并行核对.json',
                  new Blob([JSON.stringify(shadow.current.report(), null, 2)], { type: 'application/json' }),
                )
              }
            >
              导出并行核对记录 · 仅本机
            </button>
          )}
        </div>
        <div className="side-bottom">
          {minutes}
          <button className="secondary" onClick={openArchive}>
            <Archive size={16} />
            存档
          </button>
          <button className="secondary" aria-label="导出现场纪要" onClick={download}>
            <FileDown size={16} />
            导出纪要
          </button>
        </div>
      </aside>
    )
  }
  const recordsOpen = panelOpen && !listening
  const showInput = session?.speech === 'local' || editing || correction || error
  const canEditOutline =
    !editing &&
    !correction &&
    !error &&
    !blocked &&
    session?.outline.length > 0 &&
    (!draft || session.writer === 'local')
  const bar = session && (
    <div className="dock session-controls">
      {session.speech !== 'local' && (
        <button
          className={'confirm' + (state ? ' danger' : '')}
          onClick={() => toggle()}
          disabled={recordDisabled}
          title={state ? '点击停止' : ''}
        >
          {state ? <Square size={13} fill="currentColor" /> : <Mic size={16} />}
          {state === '正在收音' ? '停止收音' : state || '开始收音'}
        </button>
      )}
      {!!showInput && (
        <button
          className="action"
          aria-expanded={!!recordsOpen}
          onClick={canEditOutline ? editOutline : recordsOpen ? () => openPanel(false) : showRecords}
        >
          {thinking ? <LoaderCircle size={16} className="spin" /> : <TextCursorInput size={16} />}
          {thinking
            ? '整理中'
            : error
              ? '整理失败'
              : editing || canEditOutline
                ? '编辑提纲'
                : correction
                  ? '继续校对'
                  : '补充发言'}
        </button>
      )}
      <button
        className="action ca-save-button"
        aria-label="存档当前画布"
        aria-keyshortcuts="Meta+S Control+S"
        data-error={saveError}
        title="存档当前画布 · ⌘S / Ctrl+S"
        onClick={openArchive}
      >
        <Archive size={16} />
        <span>存档</span>
      </button>
      {!infinite && stage.canOverview && (
        <button
          className="action topic-map-toggle"
          aria-pressed={stage.overview}
          aria-label={stage.overview ? '查看分屏详情' : '查看全场总览'}
          title={stage.overview ? '查看分屏详情' : '查看全场总览'}
          onClick={switchOverview}
        >
          {stage.overview ? <PanelsTopLeft size={16} /> : <Network size={16} />}
          <span>{stage.overview ? '分屏' : '总览'}</span>
        </button>
      )}
      {!infinite && pages > 1 && !stage.overview && (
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
      visuals={visuals}
      initialLabel={typeof picture === 'string' ? picture : ''}
      session={stage}
      setLibrary={(library, autoArt, artLimit) => {
        update({ library, autoArt, artLimit })
        pick(false)
        say(
          artLimit
            ? '本场优先使用素材库，缺图时由 GPT 补图'
            : autoArt
              ? '已按关键词匹配本场素材'
              : '已关闭本场自动配图',
        )
      }}
      close={() => pick(false)}
      services={artServices}
      draw={async (title, provider, placement) =>
        (await call('cover', { provider, title, placement, theme: visuals.theme })).cover
      }
      commit={(label, photo) => {
        if (prior?.records) setPrior(null)
        if (!label) {
          const { src, ...rest } = photo || {}
          update({ cover: src ?? null, coverSource: rest })
        } else update({ photos: { ...session.photos, [label]: photo } })
        pick(false)
        openPanel(false)
        resetCamera()
      }}
    />
  )
  return {
    session: stage,
    playingOriginal: sound.playing,
    playOriginal: (id) => sound.play(id, playableRecord(id)),
    mode,
    projection,
    fieldGraph: research.graph,
    quickFocus,
    quickLabel: quickFocus ? quick.term : null,
    quickKey: quickFocus ? quick.key : null,
    shadow,
    guide,
    desk,
    setDesk,
    saveError,
    clearDesk: () => setDesk(deskData()),
    previewRows: (records) => {
      if (current.current?.repeatSample && current.current?.showcase) update({ records, showcase: true })
    },
    previewBlocked,
    previewTopics: ({ topicStep, outline, records, sources }) => {
      const currentSample = current.current
      if (!currentSample?.showcase || currentSample.topicStep == null || previewBlocked) {
        say('请先完成当前编辑')
        return
      }
      setPrior(null)
      browsing.current = false
      // A rehearsal step appends the next utterance. Reuse unmodified rows
      // so a point already open on another screen retains its evidence.
      const next = transcriptRows(records).map((r, i) => {
        const old = currentSample.records[i]
        return old?.text === r.text && old.speaker === r.speaker && old.at === r.at ? old : r
      })
      update({ topicStep, outline, records: next, sources, showcase: true, overview: true, page: 0 })
    },
    showRecords,
    showText: edit || correction || error ? showRecords : showText,
    previewPartial: preview,
    showRecord,
    listening,
    saveReport: (aiReport) => update({ aiReport }),
    enter,
    exit,
    bar,
    panel,
    state,
    partial,
    warning,
    blocked,
    recordDisabled,
    toggle: () => toggle(),
    saved,
    pages,
    flip,
    showTopic,
    illustration: (
      <>
        {illustration}
        {guide.dialog}
        {session && archive && (
          <SaveDialog
            session={session}
            recording={!!state}
            save={storeVersion}
            close={() => showArchive(false)}
          />
        )}
      </>
    ),
    picture,
    showPicture: (label) => pick(label || true),
    hidePicture: () => pick(false),
  }
}
