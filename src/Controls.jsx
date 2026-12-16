import { ModalLayer } from './ModalLayer'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  CloudCheck,
  Ellipsis,
  FileDown,
  Fullscreen,
  Infinity as InfinityIcon,
  Keyboard,
  X,
  Pencil,
  Play,
  MonitorPlay,
  Projector,
  RotateCcw,
  ImagePlus,
  Network,
  Quote,
  ArrowLeft,
  Smartphone,
  FileImage,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react'
import { durationLabel, speakers, branches, titles } from './model'
import { serverAvailable, isDesktop } from './ai'
import { transcript } from './Player'
import symbol from '../desktop/icons/weave.svg?inline'
import { StudioMark } from './Desktop'
import { Shelf } from './Shelf'
import { useMaterials } from './materials'
import { imageTypes, readImage, Artwork } from './Media'

function Logo() {
  return (
    <span className="logotype">
      <img width="32" height="32" src={symbol} alt="" />
      织语
    </span>
  )
}

function CanvasActions({ menu, choose, live, open, poster, download }) {
  const trigger = useRef(null)
  const pendingStep = useRef(0)
  const expanded = menu === 'tools'
  function stepFocus(step) {
    const items = [...trigger.current.parentElement.querySelectorAll('.popover button:enabled')]
    const current = items.indexOf(document.activeElement)
    const start = step === 1 ? 0 : items.length - 1
    items[current < 0 ? start : (current + step + items.length) % items.length]?.focus()
  }
  useLayoutEffect(() => {
    if (expanded && pendingStep.current) stepFocus(pendingStep.current)
    pendingStep.current = 0
  }, [expanded])
  function navigate(e) {
    if (e.key === 'Escape' && expanded) {
      e.stopPropagation()
      choose('tools')
      trigger.current.focus()
      return
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    const step = e.key === 'ArrowDown' ? 1 : -1
    if (expanded) stepFocus(step)
    else {
      pendingStep.current = step
      choose('tools')
    }
  }
  return (
    <div className="menu-wrap canvas-actions" onKeyDown={navigate}>
      <button
        className={'action' + (expanded ? ' picked' : '')}
        ref={trigger}
        aria-label="更多操作"
        aria-expanded={expanded}
        title="纪要、取句与导出"
        onClick={() => choose('tools')}
      >
        <Ellipsis size={18} />
        <span>更多</span>
      </button>
      {expanded && (
        <div className="popover stage-menu" role="group" aria-label="画布操作">
          {serverAvailable && (
            <button onClick={() => open('minutes')} aria-label="AI 纪要">
              <Sparkles />
              AI 纪要
            </button>
          )}
          <button
            title={live && !live.records.length ? '有定稿后即可选取原话' : '访谈取句'}
            disabled={!!live && !live.records.length}
            onClick={() => open('interview')}
          >
            <Quote />
            访谈取句
          </button>
          <hr />
          <button onClick={poster}>
            <FileImage />
            导出全景图<kbd>PNG</kbd>
          </button>
          <button onClick={download}>
            <FileDown />
            导出纪要<kbd>MD</kbd>
          </button>
        </div>
      )}
    </div>
  )
}
export function Header({
  name,
  saved,
  menu,
  choose,
  present,
  reset,
  sidebar,
  changeSidebar,
  open,
  download,
  openAudience,
  live,
  infinite,
  toggleInfinite,
  startLive,
  exitLive,
  capturing,
  handset,
  poster,
  visualMenu,
  runCommand,
}) {
  return (
    <header className="app-header">
      <div className="left-head">
        {isDesktop ? (
          <StudioMark
            saved={saved}
            live={live}
            open={menu === 'brand'}
            toggle={() => choose('brand')}
            run={runCommand}
          />
        ) : (
          <Logo />
        )}
        <div className="v-rule" />
        {live ? (
          <button
            className="doc-title"
            title="返回首页"
            aria-label="返回首页"
            aria-description={name}
            onClick={exitLive}
          >
            <ArrowLeft size={16} />
            <span>{name}</span>
          </button>
        ) : (
          <div className="menu-wrap">
            <button
              className="doc-title"
              onClick={() => choose('document')}
              aria-expanded={menu === 'document'}
            >
              <span>{name}</span>
              <ChevronDown size={15} />
            </button>
            {menu === 'document' && (
              <div className="popover doc-menu">
                <button onClick={() => open('rename')}>
                  <Pencil />
                  重命名访谈
                </button>
                <button onClick={download}>
                  <FileDown />
                  导出访谈纪要
                </button>
                <hr />
                <button onClick={() => open('help')}>
                  <Keyboard />
                  快捷键与说明
                </button>
                <button onClick={reset}>
                  <RotateCcw />
                  恢复示例画布
                </button>
              </div>
            )}
          </div>
        )}
        {saved && !isDesktop && (
          <span className="cloud" title="保存在当前浏览器" aria-label="保存在当前浏览器">
            <CloudCheck size={17} />
          </span>
        )}
      </div>
      {live && (
        <div className="canvas-mode" role="group" aria-label="画布视图">
          <button
            aria-pressed={!infinite}
            title="思维导图"
            aria-label="思维导图"
            onClick={() => infinite && toggleInfinite()}
          >
            <Network size={16} />
            <span>思维导图</span>
          </button>
          <button
            aria-pressed={infinite}
            title="无限画布"
            aria-label="无限画布"
            onClick={() => !infinite && toggleInfinite()}
          >
            <InfinityIcon size={18} />
            <span>无限画布</span>
          </button>
        </div>
      )}
      <div className="right-head">
        {!live ? (
          <button className="action live-open" title="返回首页" aria-label="返回首页" onClick={startLive}>
            <ArrowLeft size={17} />
            <span>返回首页</span>
          </button>
        ) : capturing ? (
          <span className="rec-dot">
            {capturing.startsWith('导入') || capturing === '读取中'
              ? '转写中'
              : capturing === '正在收音'
                ? '收音中'
                : capturing}
          </span>
        ) : null}
        {visualMenu}
        <button
          className="action dr-launch"
          aria-label="讲者工作台"
          title="讲者工作台"
          onClick={() => open('director')}
        >
          <MonitorPlay size={17} />
          <span>工作台</span>
        </button>
        <button
          className="action icon-command"
          aria-label="模型设置"
          aria-haspopup="dialog"
          aria-keyshortcuts="Meta+K Control+K"
          title="模型设置"
          onClick={() => open('ai')}
        >
          <SlidersHorizontal size={17} />
          <span>模型设置</span>
        </button>
        <button
          className={'action icon-command transcript-launch' + (sidebar ? ' picked' : '')}
          aria-label="实时转写"
          aria-expanded={sidebar}
          aria-controls={sidebar ? 'transcript-window' : undefined}
          aria-keyshortcuts="T"
          title="实时转写 (T)"
          onClick={changeSidebar}
        >
          <AudioLines size={18} />
          <span>转写</span>
        </button>
        {handset.active && (
          <button
            className="top-tool linked"
            aria-label="管理手机遥控"
            title={handset.connected ? '手机已连接' : '等待手机连接'}
            onClick={() => open('remote')}
          >
            <Smartphone size={17} />
          </button>
        )}
        <CanvasActions {...{ menu, choose, live, open, poster, download }} />
        <div className="v-rule" />
        <div className="menu-wrap">
          <div className="primary-group">
            <button
              className="primary"
              onClick={present}
              aria-label="开始演示"
              title="全屏演示 (F)"
              aria-keyshortcuts="F"
            >
              <Fullscreen size={17} />
              <span>全屏演示</span>
            </button>
            <button
              className="primary-more"
              aria-label="演示选项"
              aria-expanded={menu === 'stage'}
              onClick={() => choose('stage')}
            >
              <ChevronDown size={15} />
            </button>
          </div>
          {menu === 'stage' && (
            <div className="popover stage-menu">
              <button onClick={() => open('director')}>
                <MonitorPlay />
                讲者工作台
              </button>
              <button onClick={openAudience}>
                <Projector />
                打开独立投影窗口
              </button>
              {serverAvailable && (
                <button onClick={() => open('remote')}>
                  <Smartphone />
                  手机遥控
                </button>
              )}
              {!live && (
                <button onClick={() => open('help')}>
                  <Keyboard />
                  快捷键与说明
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
export function StageTopics({ items, active, jump, labelOf }) {
  return (
    <nav className="stage-topics" aria-label="演示话题">
      <button
        className="stage-title"
        title="回到全景 (0)"
        aria-label="回到全景"
        aria-keyshortcuts="0"
        onClick={() => jump('root')}
      >
        {!active ? '回到全景' : active === 'root' ? '全景' : labelOf(active)}
      </button>
      {items.length > 1 && (
        <div>
          {items.map((id, index) => {
            const label = index ? labelOf(id) : '全景'
            return (
              <button
                key={id}
                aria-current={active === id ? 'step' : undefined}
                aria-keyshortcuts={String(index)}
                aria-label={'切换至' + label}
                data-tip={index + '  ' + label}
                onClick={() => jump(id)}
              >
                <i />
              </button>
            )
          })}
        </div>
      )}
    </nav>
  )
}
export function Transcript({ index, active, playing, jump, close, download, minutes }) {
  const chosen = useRef(null)
  useEffect(() => {
    chosen.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [index, active])
  return (
    <aside className="transcript" aria-label="访谈逐字稿">
      <div className="side-title">
        <h2>访谈转写</h2>
        <button aria-label="关闭实时转写" title="收起浮窗" className="tool" onClick={close}>
          <X />
        </button>
      </div>
      <div className="side-info">
        <AudioLines size={16} />
        模拟访谈<em>·</em>合成语音<em>·</em>2 位发言人
      </div>
      <div className="lines">
        {transcript.map((line, i) => (
          <button
            key={line.at}
            ref={index === i && active ? chosen : null}
            className={'line' + (index === i && active ? ' selected' : '')}
            onClick={() => jump(line.at)}
          >
            <span className="line-title">
              <span className={'avatar ' + (line.who ? '' : 'host')}>{speakers[line.who][0]}</span>
              {speakers[line.who]}
              <small>{line.who ? '插画师' : '主持人'}</small>
              <time>
                {index === i && playing ? <AudioLines size={15} /> : <Play size={11} />}{' '}
                {durationLabel(line.at)}
              </time>
            </span>
            <span className="words">{line.text}</span>
          </button>
        ))}
      </div>
      <div className="side-bottom">
        {serverAvailable && (
          <button className="secondary" onClick={minutes}>
            <Sparkles size={16} />
            会议纪要
          </button>
        )}
        <button className="secondary" onClick={download}>
          <FileDown size={16} />
          导出访谈纪要
        </button>
      </div>
    </aside>
  )
}
function DemoShelf(props) {
  const { items } = useMaterials()
  return <Shelf {...props} library={items} />
}
export function Dialog({ view, close, name, save, group, visuals }) {
  const [value, set] = useState(view === 'rename' ? name : '')
  const [branch, setBranch] = useState(branches.includes(group) ? group : 'idea')
  const [image, setImage] = useState(null)
  const [error, setError] = useState('')
  const input = useRef(null)
  const rename = view === 'rename',
    help = view === 'help',
    reset = view === 'reset'
  async function handleImage(e) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    try {
      setImage(await readImage(file, 2))
      setError('')
    } catch (error) {
      setError(error.message)
    }
  }
  const max = rename ? 38 : image ? 12 : 28
  return (
    <ModalLayer label="画布选项" close={close}>
      <section className={'dialog' + (view === 'shelf' ? ' demo-shelf' : '')}>
        <div className="side-title">
          <h2>
            {rename
              ? '重命名访谈'
              : help
                ? '关于这场访谈'
                : reset
                  ? '恢复示例画布？'
                  : view === 'shelf'
                    ? '本地素材库'
                    : '添加观点'}
          </h2>
          <button className="tool" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {help ? (
          <>
            <p>
              这是一段虚构的创作者访谈。点击播放，合成语音和画布会按时间同步推进。点击分支聚焦，拖动画布即可接管镜头。
            </p>
            <div className="keys">
              {[
                ['播放或暂停', '空格'],
                ['上一个 / 下一个话题', '←  →'],
                ['回到全景', '0'],
                ['进入 / 退出演示', 'F'],
                ['放大 / 缩小', '+  −'],
                ['打开实时转写', 'T'],
                ['返回 / 退出', 'Esc'],
              ].map(([a, b]) => (
                <div key={a}>
                  {a}
                  <kbd>{b}</kbd>
                </div>
              ))}
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (reset || (value.trim() && value.trim().length <= max)) save(value.trim(), branch, image)
            }}
          >
            <div className="edit-fields">
              {view === 'shelf' && (
                <DemoShelf
                  visuals={visuals}
                  choice={image}
                  select={(a) => {
                    setImage(a.src)
                    set(a.caption)
                    setError('')
                  }}
                />
              )}
              <div>
                {reset ? (
                  <p>将清除你添加的观点和配图，恢复默认名称和布局。已导出的纪要不受影响。</p>
                ) : (
                  <>
                    {!rename && (
                      <label>
                        所属分支
                        <select value={branch} onChange={(e) => setBranch(e.target.value)}>
                          {branches.map((id) => (
                            <option key={id} value={id}>
                              {titles[id]}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      {rename ? '访谈名称' : image ? '图片标题' : '观点内容'}
                      <input
                        data-initial-focus={view === 'shelf' ? undefined : ''}
                        onFocus={(e) => e.target.select()}
                        value={value}
                        maxLength={max}
                        placeholder={'最多 ' + max + ' 个字'}
                        onChange={(e) => set(e.target.value)}
                      />
                    </label>
                    {!rename && (
                      <>
                        <input type="file" hidden ref={input} onChange={handleImage} accept={imageTypes} />
                        {image ? (
                          <div className="uploaded">
                            <Artwork visuals={visuals} src={image} alt="待添加图片" />
                            <button
                              type="button"
                              className="tool"
                              aria-label="移除图片"
                              onClick={() => setImage(null)}
                            >
                              <X />
                            </button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => input.current?.click()} className="inline-add">
                            <ImagePlus size={16} />
                            上传图片或 GIF
                          </button>
                        )}
                        {(error || value.length > max) && (
                          <p className="error">{error || '图片标题最多 12 个字'}</p>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="cta">
              <button className="secondary" type="button" onClick={close}>
                取消
              </button>
              <button
                className={'confirm' + (reset ? ' danger' : '')}
                disabled={!reset && (!value.trim() || value.trim().length > max)}
              >
                {reset ? '恢复' : rename ? '保存' : '添加到画布'}
              </button>
            </div>
          </form>
        )}
      </section>
    </ModalLayer>
  )
}
