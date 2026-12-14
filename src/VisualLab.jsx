import { useArtMist } from './useArtMist.js'
import React, { useEffect, useMemo, useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  Palette,
  Check,
  RefreshCw,
  Download,
  ArrowUpFromLine,
  Copy,
  ChevronRight,
  X,
  Trash2,
  Sparkles,
  ArrowLeft,
} from 'lucide-react'
import { StageCard, MapProof } from './StageCard'
import { ThemeMark } from './ThemeMark.jsx'
import { artworks } from './art.js'
import { catalogue, portraits, plates, examples } from './inkArt.js'
import { nativeTheme } from './visualIdentity.js'
import { Artwork } from './Media.jsx'
import { roundtable } from './roundtable.js'
import { arrange } from './composition.js'
import { styles, defaultTheme } from './visuals.js'
import { colorKeys, styleId, systemFor, specimen, parseStyle } from './visualSystem.js'
import { designPrompt } from './visualPrompt.js'
import { savedStyles, saveStyles, styleName } from './styleLibrary.js'
import { downloadFile } from './sessions.js'
import './lab.css'

const sample = roundtable('talk')
const [trend, ring] = arrange(sample.records).filter((c) => c.kind === 'bars')
const cover = {
  kind: 'atlas',
  label: sample.title,
  artId: 'river',
  source: '个人演讲',
  items: [
    { text: '城市的慢行网络', tag: '观察' },
    { text: '入园人数', tag: '趋势图' },
    { text: '出行占比', tag: '占比图' },
    { text: '一条路的未来', tag: '展望' },
  ],
}
const samples = {
  封面: cover,
  插画: null,
  导图: null,
  趋势: trend,
  占比: ring,
  金句: { kind: 'quote', text: '一座城市的步调，藏在每一个人走过的路里。', speaker: '林溪' },
}
const subtitles = {
  studio: '剪纸 · 叠景',
  sketch: '钢笔 · 手账',
  night: '月影 · 星轨',
  ink: '宋体 · 手绘版画',
  flare: '剪影 · 丝印',
  blue: '网格 · 制图',
  iris: '柔雾 · 水粉',
  press: '海报 · 套印',
}
const natives = {
  studio: ['#eff4ff', '#295bd8', '#29afa1', '#172948'],
  night: ['#0f1c34', '#8cb8ff', '#51d7be', '#ffffff'],
  sketch: ['#fff5db', '#16634e', '#de9137', '#2b3945'],
}
const fmt = (s) => JSON.stringify(s, null, 2)
function download(style) {
  downloadFile(style.name + '.zhiyu.json', new Blob([fmt(style)], { type: 'application/json' }))
}
export function LabButton({ theme, open, disabled = false }) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="vl-launch"
      onClick={open}
      aria-label="视觉系统"
      title="选择或自定义视觉系统"
    >
      <Palette size={15} />
      <span>{theme === defaultTheme ? '视觉系统' : systemFor(theme) ? styleName(theme) : '视觉系统'}</span>
    </button>
  )
}
export function VisualLab({ theme, apply, close, current, motion = true }) {
  const dialog = useRef(null),
    file = useRef(null)
  const [library, setLibrary] = useState(savedStyles)
  const [pick, select] = useState(theme)
  const [step, go] = useState('gallery')
  const [topic, describe] = useState('')
  const [raw, write] = useState('')
  const [message, notify] = useState('')
  const [remove, confirm] = useState('')
  const [page, setPage] = useState(current ? '当前页' : '封面')
  const [replay, play] = useState(0)
  const [promptVisible, showPrompt] = useState(false)
  const custom = library.map((v) => ({ id: styleId(v), name: v.name }))
  const list = [...styles, ...custom]
  if (systemFor(pick) && !list.some((s) => s.id === pick)) list.push({ id: pick, name: '当前风格' })
  const selected = list.find((s) => s.id === pick)
  const active = library.find((v) => styleId(v) === pick) || systemFor(pick)
  const validation = useMemo(() => {
    if (!raw.trim()) return {}
    try {
      return { data: parseStyle(raw) }
    } catch (e) {
      return { error: e.message }
    }
  }, [raw])
  const imported = step === 'import' && validation.data
  const id = imported ? styleId(imported) : pick
  const style = imported || active
  const customIndex = custom.findIndex((v) => v.id === pick)
  const name = imported ? imported.name : selected?.name
  const palette = style ? colorKeys.map((k) => style.colors[k]) : natives[id] || natives.studio
  const prompt = designPrompt(topic, active || specimen)
  const ink = nativeTheme(id) === 'ink'
  const pages = { ...(current && { 当前页: current }), ...samples, ...(ink && { 人物: null }) }
  const activePage = page === '人物' && !ink ? '插画' : page
  const pending = step !== 'gallery'
  const change = (next) => {
    go(next)
    notify('')
    confirm('')
  }
  useEffect(() => {
    const d = dialog.current
    d.showModal()
    d.focus()
    return () => d.close()
  }, [])
  function usePack() {
    try {
      if (imported) {
        if (list.some((v) => v.name === imported.name && v.id !== id)) {
          throw Error('已有同名风格，请在 JSON 里更改 name，再保存。')
        }
        const next = [imported, ...library.filter((v) => styleId(v) !== id)]
        saveStyles(next)
        setLibrary(next)
      }
      apply(id)
      close()
    } catch (e) {
      notify(e.message)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      notify('已复制，发给你的 Agent 即可。')
    } catch {
      showPrompt(true)
      notify('浏览器限制了复制，请选中下方提示词手动复制。')
    }
  }
  async function read(f) {
    if (!f) return
    write('')
    if (f.size > 16384) {
      notify('请选择 16 KB 以内的 JSON 文件。')
      return
    }
    try {
      write(await f.text())
      notify('')
    } catch {
      notify('文件读取失败，请粘贴 JSON。')
    }
  }
  const preview = pages[activePage]
  const display = useRef(null)
  const viewKey = id + '-' + page + '-' + replay
  useArtMist(display, viewKey, motion)
  return createPortal(
    <dialog
      ref={dialog}
      data-theme={nativeTheme(id)}
      data-step={step}
      className={'vlab' + (nativeTheme(theme) === 'ink' ? ' is-ink' : '') + (motion ? '' : ' motion-off')}
      aria-label="视觉系统库"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        close()
      }}
    >
      <header>
        <div>
          <Palette size={20} />
          视觉系统
        </div>
        <button type="button" aria-label="关闭视觉系统" onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className="vl-body">
        <aside>
          {step === 'gallery' ? (
            <>
              <button className="vl-create" onClick={() => change('prompt')}>
                <Sparkles size={17} />
                自定义视觉系统
                <ChevronRight size={17} />
              </button>
              <div className="vl-scroll">
                {list.map(({ id: key, name: title }, i) => {
                  const swatch = systemFor(key)?.colors
                  return (
                    <React.Fragment key={key}>
                      {(i === 0 || i === styles.length) && <h4>{i ? '我的风格' : '内置风格'}</h4>}
                      <button
                        className="vl-choice"
                        aria-label={'预览' + title}
                        aria-pressed={pick === key}
                        onClick={() => {
                          select(key)
                          confirm('')
                          notify('')
                        }}
                      >
                        <span className="vl-mark" style={{ background: swatch?.page || natives[key]?.[0] }}>
                          <ThemeMark theme={key} size={30} />
                        </span>
                        <span>
                          {title}
                          <small>{subtitles[key] || '本机风格包'}</small>
                        </span>
                        {key === pick && <Check size={16} />}
                      </button>
                    </React.Fragment>
                  )
                })}
              </div>
            </>
          ) : (
            <>
              <button className="vl-back" onClick={() => change('gallery')}>
                <ArrowLeft size={15} />
                返回风格库
              </button>
              <div className="vl-tabs">
                {['prompt', 'import'].map((s, i) => (
                  <button key={s} aria-pressed={step === s} onClick={() => change(s)}>
                    {i ? '2　导入风格' : '1　获取提示词'}
                  </button>
                ))}
              </div>
              <div className="vl-scroll vl-custom">
                {step === 'prompt' ? (
                  <>
                    <h3>交给你的 Agent 设计</h3>
                    <p>建议使用支持深度推理的模型。复制提示词发给它，再将返回的 JSON 导入这里。</p>
                    <label>
                      想要的感觉
                      <textarea
                        aria-label="风格要求"
                        value={topic}
                        onChange={(e) => {
                          describe(e.target.value)
                          notify('')
                        }}
                        placeholder="例如，江南雨天的美术馆，雾蓝、留白、镜头舒缓"
                        maxLength={360}
                      />
                    </label>
                    <button className="vl-primary" onClick={copy}>
                      <Copy size={15} />
                      复制完整提示词
                    </button>
                    <button className="vl-link" onClick={() => showPrompt(!promptVisible)}>
                      {promptVisible ? '收起提示词' : '查看完整提示词'}
                    </button>
                    {promptVisible && (
                      <textarea
                        aria-label="完整提示词"
                        readOnly
                        onFocus={(e) => e.target.select()}
                        value={prompt}
                      />
                    )}
                    <p>包含排版、配图、镜头、悬停和入场动效规范。仅含设计要求和参数，不含会议内容。</p>
                  </>
                ) : (
                  <>
                    <h3>导入 Agent 的设计</h3>
                    <p>粘贴 JSON 或选择 .json 文件，16 KB 以内。校验和预览都在本机完成。</p>
                    <input
                      hidden
                      ref={file}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => {
                        read(e.target.files[0])
                        e.target.value = ''
                      }}
                    />
                    <button className="vl-file" onClick={() => file.current.click()}>
                      <ArrowUpFromLine size={15} />
                      选择风格文件
                    </button>
                    <textarea
                      className="vl-code"
                      spellCheck={false}
                      aria-label="风格 JSON"
                      value={raw}
                      onChange={(e) => {
                        write(e.target.value)
                        notify('')
                      }}
                      placeholder="在此粘贴 JSON"
                    />
                    {validation.error ? (
                      <p className="vl-err" role="alert">
                        {validation.error}
                      </p>
                    ) : imported ? (
                      <p className="vl-ok">校验通过 · {name}</p>
                    ) : null}
                    <button
                      className="vl-link"
                      onClick={() => {
                        write(fmt(specimen))
                        notify('')
                      }}
                    >
                      试用「海盐」示例
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </aside>
        <main>
          <div className="vl-top">
            <strong>{name}</strong>
            {activePage === '人物' || activePage === '插画' ? (
              <small>向下滚动查看更多</small>
            ) : (
              <button onClick={() => play((v) => v + 1)} title="重播入场动效" aria-label="重播动效">
                <RefreshCw size={14} />
                重播
              </button>
            )}
          </div>
          <div className="vl-display" key={viewKey} ref={display}>
            {activePage === '人物' ? (
              <section className="vl-portraits" aria-label="人物动作和表情" tabIndex={0}>
                {Object.entries(portraits).map(([mood, [label, ...images]]) => (
                  <div key={mood}>
                    <span>
                      {label}
                      <small>「{examples[mood]}」</small>
                    </span>
                    {images.map((src, i) => (
                      <img key={i} className="ink-portrait" src={src} alt={label + ' · ' + (i + 1)} />
                    ))}
                  </div>
                ))}
              </section>
            ) : activePage === '插画' ? (
              <section
                className="vl-prints"
                aria-label="内置插画样张"
                style={{ background: palette[0], color: style?.colors.ink || natives[id]?.at(-1) }}
              >
                {(ink
                  ? [...catalogue, { id: 'lake', src: plates.lake, caption: '落日与小舟' }]
                  : artworks
                ).map(({ id: artId, src, caption }) => (
                  <div key={artId}>
                    <Artwork src={src} visuals={{ theme: id }} alt={caption} />
                    <span>{caption}</span>
                  </div>
                ))}
              </section>
            ) : preview ? (
              <StageCard scene={{ ...preview, theme: id }} surface motion={motion} />
            ) : (
              <MapProof
                surface
                frame={{
                  live: { ...sample, page: 0 },
                  positions: {},
                  focus: 'root',
                  visuals: { theme: id, motion },
                }}
              />
            )}
          </div>
          <div className="vl-scenes">
            {Object.keys(pages).map((k) => (
              <button key={k} aria-pressed={activePage === k} onClick={() => setPage(k)}>
                {k}
              </button>
            ))}
          </div>
          <div className="vl-meta">
            <div>
              {palette.map((v, i) => (
                <i key={i} style={{ background: v }} title={v} />
              ))}
            </div>
            {ink ? (
              <span>
                {activePage === '人物'
                  ? Object.keys(portraits).length + ' 种动作与表情 · 每种 3 幅'
                  : activePage === '插画'
                    ? catalogue.length + 1 + ' 幅本地插画'
                    : '沿用画布动效'}
              </span>
            ) : (
              style && (
                <span>
                  {
                    { fade: '淡入', rise: '上浮', zoom: '缩放', slide: '平移', none: '无入场' }[
                      style.motion.enter
                    ]
                  }
                  {style.motion.enter !== 'none' && ' ' + style.motion.duration + ' ms'} · 镜头{' '}
                  {style.motion.camera} ms
                </span>
              )
            )}
          </div>
          <footer>
            <div>
              {message ? (
                <span role="status">{message}</span>
              ) : (
                <>
                  {style && (
                    <button onClick={() => download(style)} title="导出风格 JSON">
                      <Download size={15} />
                      导出风格
                    </button>
                  )}
                  {!pending && customIndex >= 0 && (
                    <button
                      title="从本机风格库移除"
                      aria-label="移除风格"
                      onClick={() => {
                        if (remove !== pick) return confirm(pick)
                        try {
                          const next = library.filter((_, i) => i !== customIndex)
                          saveStyles(next)
                          setLibrary(next)
                          select(defaultTheme)
                          confirm('')
                          notify('已从风格库移除，旧画面保留原样。')
                        } catch (e) {
                          notify(e.message)
                        }
                      }}
                    >
                      <Trash2 size={15} />
                      {remove === pick ? '确认移除' : ''}
                    </button>
                  )}
                </>
              )}
            </div>
            {step === 'prompt' ? (
              <button className="vl-primary" onClick={() => change('import')}>
                下一步 · 导入
                <ChevronRight size={15} />
              </button>
            ) : (
              <button className="vl-primary" disabled={pending && !imported} onClick={usePack}>
                {pending ? '保存并应用' : current ? '应用到预览' : '应用风格'}
              </button>
            )}
          </footer>
        </main>
      </div>
    </dialog>,
    document.body,
  )
}
