import { plates } from './inkArt.js'
import { SceneShelf, hints as sceneHints } from './SceneShelf.jsx'
import { roundtable } from './roundtable.js'
import React, { useState, useEffect, useRef } from 'react'
import {
  PanelLeft,
  AudioLines,
  FileAudio,
  TextAlignStart,
  SlidersHorizontal,
  ChevronDown,
  ArrowRight,
  Settings2,
  Infinity as InfinityIcon,
  LoaderCircle,
  ChartSpline,
  ArrowUpFromLine,
  CirclePlay,
  Layers,
  Workflow,
} from 'lucide-react'
import { api, routes, isCloud, serviceName, usable, serverAvailable, isDesktop } from './ai'
import { fieldWriter, group2, liveOptions } from './modelGroup.js'
import { AiSettings, SessionModels, ModelReviews } from './AiPanel'
import { Library } from './CanvasLibrary.jsx'
import { ListeningArchive } from './ListeningArchive.jsx'
import { routesFor, textCanvas, textLimit } from './launch'
import { visualExample, pierExample } from './editorial'
import { RidgeSignature } from './RidgeSignature.jsx'
import { emphasisExample } from './FrequencyDemo'
import { TermTools } from './TermTools.jsx'
import { Scenarios } from './Scenarios'

const modes = [
  ['voice', '现场收音', AudioLines],
  ['file', '导入录音', FileAudio],
  ['text', '粘贴文字', TextAlignStart],
]
const options = {
  speech: [
    ['whisper-speakers', '本机听写 · 分人'],
    ['whisper', '本机听写'],
    ['aliyun', '百炼 Fun-ASR'],
    ['openai', 'GPT 实时'],
    ['gemini', 'Gemini 分段'],
  ],
  writer: Object.entries(routes.writer.options),
}
export function Home({
  enter,
  demo,
  voiceDemo,
  visuals,
  setVisuals,
  open,
  modal,
  settings,
  menu,
  choose,
  initialMode,
}) {
  const [sceneMode, setSceneMode] = useState('auto')
  const [mode, switchMode] = useState(initialMode || (serverAvailable ? 'voice' : 'text'))
  const [status, setStatus] = useState(serverAvailable ? null : {})
  const [preferred, select] = useState({})
  const [title, name] = useState('')
  const [hints, hint] = useState('')
  const [text, type] = useState('')
  const [file, attach] = useState(null)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [details, detail] = useState(false)
  const [exploreChoice, setExplore] = useState(() => {
    const engine = new URLSearchParams(location.search).get('engine')
    return engine === null ? null : engine === 'on'
  })
  const [structure, setStructure] = useState(true)
  const [relations, setRelations] = useState(true)
  const picker = useRef(null)
  const [offline, unavailable] = useState(false)
  const [drawer, library] = useState(() => {
    const target = new URLSearchParams(location.search).get('open') || document.documentElement.dataset.start
    return target === 'archive' ? 'archive' : target === 'library'
  })
  const [scenes, preview] = useState(() => new URLSearchParams(location.search).get('open') === 'scenes')
  const pending = useRef(false)
  useEffect(() => {
    if (!serverAvailable || modal === 'ai') return
    let valid = true
    // Keep offline recording available while the app discovers installed services.
    if (isDesktop)
      api('local')
        .then((next) => {
          if (valid) setStatus((old) => old || { ...next, waiting: true })
        })
        .catch(() => {})
    api('status')
      .then((next) => {
        if (!valid) return
        setStatus(next)
        unavailable(false)
        if (!next.whisper && !next.openai && !next.gemini && !next.aliyun) switchMode('text')
      })
      .catch(() => {
        if (valid) {
          setStatus({})
          unavailable(true)
          switchMode('text')
        }
      })
    return () => {
      valid = false
    }
  }, [modal])
  useEffect(() => {
    const handle = (e) => {
      if (e.key === 'Escape') {
        detail(false)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  const { speech, writer } = routesFor(status || {}, mode, preferred)
  const explore = exploreChoice ?? (mode === 'voice' && writer === group2)
  const isText = mode === 'text',
    importing = mode === 'file'
  const speechList = options.speech.filter(
    ([id]) =>
      (!importing || id.startsWith('whisper')) &&
      (id === 'whisper-speakers' ? status?.whisper && status.speakers : status?.[id]),
  )
  const writerList = options.writer.filter(([id]) => usable(status || {}, id))
  const length = isText ? text.trim().length : 0
  const ready =
    status && !busy && (isText ? length > 0 && length <= textLimit : !!speech && (!importing || !!file))
  function pick(f) {
    if (!f) return
    attach(null)
    if (f.size > 104857600) return fail('单个录音最多 100 MB')
    if (!f.type.startsWith('audio/') && !/\.(mp3|wav|m4a|flac|ogg|aac|webm)$/i.test(f.name))
      return fail('请选择音频文件')
    attach(f)
    fail('')
  }
  async function submit(e) {
    e.preventDefault()
    if (!ready || pending.current) return
    pending.current = true
    wait(true)
    fail('')
    try {
      const titleValue = title.trim()
      const data = {
        title:
          titleValue ||
          (importing ? file.name.replace(/\.[^.]+$/, '').slice(0, 11) : '现场记录') ||
          '录音画布',
        subtitle: '',
        hints: hints.trim(),
        sceneMode,
        saving: true,
        ...(mode === 'voice'
          ? explore || writer === group2
            ? liveOptions(writer, explore, structure, relations)
            : {}
          : exploreChoice === true
            ? { startExploring: true }
            : {}),
        speech,
        writer,
        outline: [],
        records: [],
        review: !!status?.whisper && speech !== 'local',
      }
      if (isText) Object.assign(data, await textCanvas({ title: titleValue, text, writer, sceneMode }))
      else if (importing) data.audioFile = file
      else data.recordNow = true
      enter(data)
    } catch (e) {
      fail(e.message || '暂时无法整理，原文已保留')
      wait(false)
      pending.current = false
    }
  }
  const chosen = [
    !isText && speechList.find(([id]) => id === speech)?.[1],
    writerList.find(([id]) => id === writer)?.[1],
  ].filter(Boolean)
  const reviewEnabled = mode === 'voice' && explore && fieldWriter(writer) && (structure || relations)
  const models = settings && (
    <AiSettings
      {...settings}
      onStatus={setStatus}
      onDefaultsChanged={(task) =>
        select((current) => {
          const next = { ...current }
          delete next[task]
          if (task === 'speech') delete next.fileSpeech
          return next
        })
      }
      sessionOptions={
        <SessionModels
          speech={speech}
          writer={writer}
          speechList={speechList}
          writerList={writerList}
          onSpeech={
            isText ? undefined : (id) => select({ ...preferred, [importing ? 'fileSpeech' : 'speech']: id })
          }
          onWriter={(id) => select({ ...preferred, writer: id })}
          reset={() => {
            select({})
            setStructure(true)
            setRelations(true)
          }}
          changed={!!Object.keys(preferred).length || !structure || !relations}
        >
          {mode === 'voice' && explore && fieldWriter(writer) && (
            <ModelReviews {...{ writer, structure, relations, setStructure, setRelations }} />
          )}
        </SessionModels>
      }
    />
  )
  if (drawer === 'archive')
    return (
      <>
        <ListeningArchive close={() => library(false)} enter={enter} />
        {models}
      </>
    )
  if (scenes)
    return (
      <>
        <Scenarios motion={visuals.motion} theme={visuals.theme} close={() => preview(false)} modal={modal} />
        {models}
      </>
    )
  const home = (
    <section
      className="loom-home"
      style={{ '--paper-grain': 'url(' + plates.paper + ')' }}
      aria-label="织语首页"
    >
      <header className="loom-top">
        <div className="ca-shortcuts">
          <button aria-label="画布库" className="loom-library" onClick={() => library(true)} disabled={busy}>
            <PanelLeft size={17} />
            画布库
          </button>
          <button
            aria-label="实测档案"
            title="实测档案"
            className="ca-shortcut"
            onClick={() => library('archive')}
            disabled={busy}
          >
            <AudioLines size={16} />
            实测档案
          </button>
        </div>
        <div className="loom-tools">
          <button
            className="loom-scenarios"
            aria-label="场景预览"
            onClick={() => preview(true)}
            disabled={busy}
          >
            <Layers size={16} />
            场景预览
          </button>
          <div className="menu-wrap">
            <button aria-expanded={menu === 'examples'} onClick={() => choose('examples')} disabled={busy}>
              <CirclePlay size={16} />
              示例画布
              <ChevronDown size={13} />
            </button>
            {menu === 'examples' && (
              <div className="popover loom-examples">
                <button onClick={voiceDemo}>
                  <InfinityIcon />
                  春日书展<small>无限画布 · 00:50</small>
                </button>
                <button onClick={demo}>
                  <AudioLines />
                  创作者访谈<small>01:32</small>
                </button>
                <button onClick={() => enter({ ...roundtable(), openDesk: true })}>
                  <Layers />
                  滨水步道夜谈<small>辩论与控场</small>
                </button>
                <button onClick={() => enter(emphasisExample())}>
                  <Layers />
                  反复提及<small>动态重点</small>
                </button>
                <button onClick={() => enter(visualExample())}>
                  <ChartSpline />
                  河岸的周末<small>图表</small>
                </button>
                <hr />
                <p>同稿实测 · 离线查看</p>
                {['deepseek', 'openai'].map((id) => (
                  <button key={id} onClick={() => enter(pierExample(id))}>
                    <Layers />
                    老码头市集<small>{id === 'deepseek' ? 'DeepSeek Flash' : 'GPT-4o mini'}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <i />
          <button
            className="loom-settings"
            disabled={busy}
            onClick={() => open('ai')}
            aria-label="模型设置"
            aria-haspopup="dialog"
            title="模型设置 · ⌘ / Ctrl K"
          >
            <SlidersHorizontal size={16} />
            模型设置
          </button>
        </div>
      </header>
      <div className="loom-scroll">
        <div className="loom-center">
          <RidgeSignature motion={visuals.motion} mode={mode} scene={sceneMode} />
          <div className="loom-content">
            <form className="loom-compose" onSubmit={submit}>
              <fieldset disabled={busy}>
                <div className="loom-tabs" role="group" aria-label="创建方式">
                  {modes
                    .filter(([key]) => serverAvailable || key === 'text')
                    .map(([key, label, Icon]) => (
                      <button
                        type="button"
                        key={key}
                        aria-pressed={mode === key}
                        onClick={() => {
                          switchMode(key)
                          fail('')
                        }}
                      >
                        <Icon size={16} />
                        {label}
                      </button>
                    ))}
                </div>
                <div className="loom-body">
                  {isText ? (
                    <textarea
                      aria-label="发言原文"
                      aria-invalid={length > textLimit}
                      value={text}
                      onChange={(e) => type(e.target.value)}
                      placeholder="粘贴发言原文、访谈逐字稿或会议笔记…"
                      onKeyDown={(e) => {
                        if (!e.nativeEvent.isComposing && e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                          submit(e)
                      }}
                    />
                  ) : importing ? (
                    <button
                      type="button"
                      className="loom-drop"
                      onClick={() => picker.current.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        pick(e.dataTransfer.files[0])
                      }}
                    >
                      <ArrowUpFromLine size={20} />
                      <span>
                        {file ? file.name : '拖入录音，或点此选择文件'}
                        <small>本机听写 · 最长 30 分钟 · 100 MB 以内</small>
                      </span>
                    </button>
                  ) : (
                    <>
                      <input
                        className="loom-title"
                        value={title}
                        maxLength={11}
                        onChange={(e) => name(e.target.value)}
                        placeholder="这次想聊什么？"
                        aria-label="画布主题"
                      />
                      <span className="loom-tip">
                        {explore ? '实时转写并生成无限画布，分享和外查需另行开启' : sceneHints[sceneMode]}
                      </span>
                    </>
                  )}
                  <input
                    hidden
                    ref={picker}
                    type="file"
                    accept="audio/*,.m4a,.mp3,.wav,.flac"
                    onChange={(e) => {
                      pick(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  {details && (
                    <div className="loom-extra">
                      {mode !== 'voice' && (
                        <input
                          value={title}
                          onChange={(e) => name(e.target.value)}
                          maxLength={11}
                          placeholder="画布主题（选填）"
                          aria-label="画布主题"
                        />
                      )}
                      {!isText && (
                        <>
                          <input
                            value={hints}
                            onChange={(e) => hint(e.target.value)}
                            maxLength={600}
                            placeholder={
                              speech.startsWith('whisper')
                                ? '专名词表，可选场景词表或导入；正字=误写/误写'
                                : '人名、产品名等专有名词（选填）'
                            }
                            title={
                              speech.startsWith('whisper')
                                ? '逗号分隔。只填专名用于提示，正字=误写/误写 还会替换同场错词，可核对原识别。'
                                : '专有名词'
                            }
                            aria-label="专有名词"
                          />
                          <TermTools value={hints} onChange={hint} />
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div className="loom-submit">
                  <div className="loom-routes">
                    <button
                      type="button"
                      aria-label="本次模型"
                      className="session-choice"
                      aria-haspopup="dialog"
                      title={'本次模型 · ' + chosen.join(' / ')}
                      onClick={() => open('session')}
                    >
                      <Workflow size={16} />
                      <span>{status ? chosen.join(' · ') || '本次模型' : '读取配置中…'}</span>
                      <ChevronDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="loom-infinite"
                      aria-label="无限画布"
                      title="创建后直接打开无限画布"
                      aria-pressed={explore}
                      onClick={() => setExplore(!explore)}
                    >
                      <InfinityIcon size={17} />
                      无限画布
                    </button>
                    <button
                      type="button"
                      title="主题与专有名词"
                      aria-label="更多设置"
                      aria-expanded={details}
                      className="loom-more"
                      onClick={() => detail(!details)}
                    >
                      <Settings2 size={16} />
                    </button>
                  </div>
                  <button
                    className="loom-go"
                    type="submit"
                    disabled={!ready}
                    title={isText ? '生成画布 (⌘ / Ctrl + Enter)' : undefined}
                  >
                    {busy ? (
                      <LoaderCircle size={17} className="spin" />
                    ) : mode === 'voice' ? (
                      <AudioLines size={17} />
                    ) : (
                      <ArrowRight size={17} />
                    )}
                    {busy ? '整理中…' : mode === 'voice' ? '开始收音' : importing ? '转写并生成' : '生成画布'}
                  </button>
                </div>
              </fieldset>
            </form>
            <div className="loom-scope" role="status">
              {length > textLimit ? (
                <strong>
                  原文已保留。每次最多 {textLimit} 字，超出 {length - textLimit} 字，请分段生成。
                </strong>
              ) : error ? (
                <strong>{error}</strong>
              ) : offline ? (
                '本机服务暂时不可用，可先粘贴文字做本地摘录'
              ) : status && !status.waiting && !isText && !speech ? (
                <strong>
                  {importing
                    ? '导入录音需要本机 Whisper 听写环境'
                    : '请在模型设置中配置语音转写，或粘贴文字生成'}
                </strong>
              ) : (
                [
                  !isText && isCloud(speech) && '音频发送至 ' + serviceName(speech),
                  writer === group2
                    ? mode !== 'voice'
                      ? 'GPT-6.2 Sol 整理文字'
                      : explore
                        ? '公开文字按需发送至 OpenAI、DeepSeek' + (relations ? ' 和 Gemini' : '')
                        : 'GPT-6 Luna 整理文字'
                    : isCloud(writer) && '文字发送至 ' + serviceName(writer),
                ]
                  .filter(Boolean)
                  .join('，') +
                (reviewEnabled
                  ? '，含云端复核，另计费'
                  : isCloud(speech) || isCloud(writer)
                    ? '，可能计费'
                    : '')
              )}
            </div>
            <SceneShelf
              motion={visuals.motion}
              mode={sceneMode}
              change={setSceneMode}
              theme={visuals.theme}
              setTheme={(theme) => setVisuals({ theme })}
              disabled={busy}
              trial={
                !file && !text && !hints && !title
                  ? () => enter({ ...roundtable(sceneMode), sceneMode, openDesk: true })
                  : null
              }
            />
          </div>
        </div>
      </div>
    </section>
  )
  return (
    <>
      {drawer !== 'library-archive' && home}
      {models}
      {drawer && (
        <Library
          close={() => library(false)}
          enter={enter}
          archive={drawer === 'library-archive'}
          showArchive={(show) => library(show ? 'library-archive' : true)}
        />
      )}
    </>
  )
}
