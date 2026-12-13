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
  Mic,
  LoaderCircle,
  ChartSpline,
  ArrowUpFromLine,
  CirclePlay,
  Layers,
  Gauge,
  Sparkles,
} from 'lucide-react'
import { api, routes, isCloud, vendors, serverAvailable, isDesktop } from './ai'
import { Library } from './CanvasLibrary.jsx'
import { ListeningArchive } from './ListeningArchive.jsx'
import { routesFor, textCanvas } from './launch'
import { visualExample, pierExample } from './editorial'
import symbol from '../desktop/icons/weave.svg?inline'
import { emphasisExample } from './FrequencyDemo'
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
const threads = Array.from({ length: 31 }, (_, i) => {
  const v = i / 30
  return (
    'M-30 ' +
    (134 - v * 104) +
    ' C72 ' +
    (132 - v * 168) +
    ' 151 ' +
    (15 + v * 130) +
    ' 240 ' +
    (89 + v * 6) +
    ' S354 ' +
    (177 - v * 123) +
    ' 438 ' +
    (118 - v * 30) +
    ' S549 ' +
    (71 + v * 48) +
    ' 616 ' +
    (90 + v * 9)
  )
})
const right = Array.from({ length: 31 }, (_, i) => {
  const v = i / 30
  return (
    'M824 ' +
    (99 - v * 8) +
    ' C917 ' +
    (90 + v * 32) +
    ' 930 ' +
    (52 + v * 68) +
    ' 1018 ' +
    (66 + v * 71) +
    ' S1150 ' +
    (146 - v * 120) +
    ' 1245 ' +
    (86 + v * 6) +
    ' S1350 ' +
    (28 + v * 132) +
    ' 1470 ' +
    (36 + v * 120)
  )
})
const Signature = React.memo(function Signature() {
  return (
    <div className="loom-signature">
      <div className="loom-silk" aria-hidden="true">
        <svg viewBox="0 0 1440 200" preserveAspectRatio="none">
          <defs>
            <linearGradient id="strandL">
              <stop stopColor="#697bff" />
              <stop offset=".52" stopColor="#1a96ff" />
              <stop offset=".84" stopColor="#0ad1c1" />
              <stop offset="1" stopColor="#20cab7" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="strandR">
              <stop stopColor="#6885ed" stopOpacity="0" />
              <stop offset=".18" stopColor="#6c79ff" />
              <stop offset=".6" stopColor="#884bff" />
              <stop offset="1" stopColor="#cf7ed8" />
            </linearGradient>
          </defs>
          {[threads, right].map((curves, i) => (
            <g key={i} stroke={i ? 'url(#strandR)' : 'url(#strandL)'} fill="none" strokeWidth=".86">
              {curves.map((d, k) => (
                <path d={d} key={d} strokeOpacity={0.15 + 0.29 * Math.sin((Math.PI * k) / 30)} />
              ))}
            </g>
          ))}
        </svg>
      </div>
      <img src={symbol} width="96" height="96" draggable={false} alt="" />
      <h1>
        织语<span>VoxWeave</span>
      </h1>
    </div>
  )
})

function Route({ kind, id, values, change, icon: Icon }) {
  return (
    <label className="loom-route" title={kind === 'speech' ? '选择转写方式' : '选择观点整理模型'}>
      <Icon size={15} />
      <b>{values.find(([p]) => p === id)?.[1] || '未配置'}</b>
      <ChevronDown size={13} />
      <select
        aria-label={kind === 'speech' ? '输入方式' : '观点整理'}
        value={id}
        onChange={(e) => change(e.target.value)}
      >
        {values.map(([key, name]) => (
          <option value={key} key={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Home({ enter, demo, visuals, setVisuals, open, modal, menu, choose, initialMode }) {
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
  const isText = mode === 'text',
    importing = mode === 'file'
  const speechList = options.speech.filter(
    ([id]) =>
      (!importing || id.startsWith('whisper')) &&
      (id === 'whisper-speakers' ? status?.whisper && status.speakers : status?.[id]),
  )
  const writerList = options.writer.filter(([id]) => id === 'excerpt' || status?.[id])
  const cloudAudio = isCloud(speech),
    cloudText = isCloud(writer)
  const notice =
    (cloudAudio ? '音频发送至 ' + vendors[speech] + '。' : '') +
    (cloudText
      ? '文字发送至 ' +
        vendors[writer] +
        '。' +
        (importing || isText ? '长文要点不足时最多自动重试一次，按调用计费。' : '')
      : '')
  const ready = status && !busy && (isText ? !!text.trim() : !!speech && (!importing || !!file))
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
  if (drawer === 'archive') return <ListeningArchive close={() => library(true)} enter={enter} />
  if (scenes) return <Scenarios close={() => preview(false)} modal={modal} />
  return (
    <section className="loom-home" aria-label="织语首页">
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
          <button className="loom-scenarios" onClick={() => preview(true)} disabled={busy}>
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
          {serverAvailable && (
            <>
              <i />
              <button aria-label="用量与费用" title="用量与费用" onClick={() => open('usage')}>
                <Gauge size={17} />
              </button>
              <button
                className="loom-settings"
                onClick={() => {
                  select({})
                  open('ai')
                }}
                aria-label="AI 设置"
              >
                <SlidersHorizontal size={16} />
                AI 设置
              </button>
            </>
          )}
        </div>
      </header>
      <div className="loom-scroll">
        <div className="loom-center">
          <Signature />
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
                      maxLength={12000}
                      value={text}
                      onChange={(e) => type(e.target.value)}
                      placeholder="粘贴发言原文、访谈逐字稿或会议笔记…"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e)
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
                      <span className="loom-tip">{sceneHints[sceneMode]}</span>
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
                        <input
                          value={hints}
                          onChange={(e) => hint(e.target.value)}
                          maxLength={120}
                          placeholder={
                            speech.startsWith('whisper')
                              ? '专名词表，如 良渚=梁祖/梁主'
                              : '人名、产品名等专有名词（选填）'
                          }
                          title={
                            speech.startsWith('whisper')
                              ? '逗号分隔。只填专名用于提示，正字=误写/误写 还会替换同场错词，可核对原识别。'
                              : '专有名词'
                          }
                          aria-label="专有名词"
                        />
                      )}
                    </div>
                  )}
                </div>
                <div className="loom-submit">
                  <div className="loom-routes">
                    {status && !isText && !!speech && (
                      <Route
                        icon={Mic}
                        kind="speech"
                        id={speech}
                        values={speechList}
                        change={(id) => select({ ...preferred, [importing ? 'fileSpeech' : 'speech']: id })}
                      />
                    )}
                    {status && (
                      <Route
                        icon={Sparkles}
                        kind="writer"
                        id={writer}
                        values={writerList}
                        change={(id) => select({ ...preferred, writer: id })}
                      />
                    )}
                    {!status && <small>正在读取本机配置…</small>}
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
                  <button className="loom-go" type="submit" disabled={!ready}>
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
              {error ? (
                <strong>
                  {error}
                  {notice && '。' + notice + '云端调用可能计费。'}
                </strong>
              ) : offline ? (
                '本机服务暂时不可用，可先粘贴文字做本地摘录'
              ) : !status ? (
                ''
              ) : !isText && !speech ? (
                <strong>
                  {importing
                    ? '导入录音需要本机 Whisper 听写环境'
                    : '请在 AI 设置中配置语音转写，或粘贴文字生成'}
                </strong>
              ) : (
                (status.waiting
                  ? '正在读取可用服务，可先在本机处理。'
                  : notice
                    ? notice + '云端调用可能计费。'
                    : '在本机处理，不调用付费 API。') + (!isText ? '请先征得发言者同意。' : '')
              )}
            </div>
            <SceneShelf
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
      {drawer && <Library close={() => library(false)} listening={() => library('archive')} enter={enter} />}
    </section>
  )
}
