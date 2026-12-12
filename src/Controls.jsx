import React, { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  CloudCheck,
  Download,
  FileDown,
  Fullscreen,
  Keyboard,
  X,
  Pencil,
  Play,
  Projector,
  RotateCcw,
  ImagePlus,
  PanelRight,
  Mic,
  ArrowLeft,
  Smartphone,
  FileImage,
} from 'lucide-react'
import { durationLabel, speakers, branches, titles } from './model'
import { transcript } from './Player'

function Logo() {
  return (
    <span className="logotype">
      <svg width="32" height="32" viewBox="0 0 40 40" aria-hidden="true">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => (
          <path
            key={angle}
            transform={'rotate(' + angle + ' 20 20)'}
            d="M17 2.8Q17 1 18.8 1H24.6Q26.7 1 26 3.1L21.2 17.7Q20.6 19.6 18.8 19.6H17Z"
            fill={i === 1 || i === 2 ? '#6585ff' : 'currentColor'}
          />
        ))}
      </svg>
      Forma
    </span>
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
  startLive,
  exitLive,
  capturing,
  handset,
  poster,
}) {
  return (
    <header className="app-header">
      <div className="left-head">
        <Logo />
        <div className="v-rule" />
        {live ? (
          <button className="doc-title" title="返回示例" onClick={exitLive}>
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
        {saved && (
          <span className="cloud" title="保存在当前浏览器" aria-label="保存在当前浏览器">
            <CloudCheck size={17} />
          </span>
        )}
      </div>
      <div className="right-head">
        {!live ? (
          <button className="action live-open" title="新建现场画布" aria-label="现场画布" onClick={startLive}>
            <Mic size={17} />
            <span>现场画布</span>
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
        <button
          className={'action' + (sidebar ? ' picked' : '')}
          aria-label={live ? '现场记录' : '访谈记录'}
          title={live ? '现场记录' : '访谈记录'}
          onClick={changeSidebar}
        >
          <PanelRight size={17} />
          <span>{live ? '现场记录' : '访谈记录'}</span>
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
        <div className="menu-wrap">
          <button
            className="top-tool"
            aria-label="导出"
            aria-expanded={menu === 'share'}
            title="导出"
            onClick={() => choose('share')}
          >
            <Download size={18} />
          </button>
          {menu === 'share' && (
            <div className="popover stage-menu">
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
        <div className="v-rule" />
        <div className="menu-wrap">
          <div className="primary-group">
            <button className="primary" onClick={present} aria-label="开始演示">
              <Play fill="currentColor" size={15} />
              <span>演示</span>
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
              <button onClick={present}>
                <Fullscreen />
                全屏演示<kbd>F</kbd>
              </button>
              <button onClick={openAudience}>
                <Projector />
                打开独立投影窗口
              </button>
              {import.meta.env.DEV && (
                <button onClick={() => open('remote')}>
                  <Smartphone />
                  手机遥控
                </button>
              )}
              <button onClick={poster}>
                <FileImage />
                导出全景图<kbd>PNG</kbd>
              </button>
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
export function Transcript({ index, active, playing, jump, close, download }) {
  const chosen = useRef(null)
  useEffect(() => {
    chosen.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [index, active])
  return (
    <aside className="transcript" aria-label="访谈逐字稿">
      <div className="side-title">
        <h2>访谈记录</h2>
        <button aria-label="关闭访谈记录" className="tool" onClick={close}>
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
        <button className="secondary" onClick={download}>
          <FileDown size={16} />
          导出访谈纪要
        </button>
      </div>
    </aside>
  )
}
export function Dialog({ view, close, name, save, group }) {
  const [value, set] = useState(view === 'rename' ? name : '')
  const [branch, setBranch] = useState(branches.includes(group) ? group : 'idea')
  const [image, setImage] = useState(null)
  const [error, setError] = useState('')
  const input = useRef(null)
  const rename = view === 'rename',
    help = view === 'help',
    reset = view === 'reset'
  function handleImage(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (
      !['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(file.type) ||
      file.size > 2 * 1024 * 1024
    ) {
      setError('请选择小于 2 MB 的 PNG、JPG、WebP 或 AVIF 图片。')
      return
    }
    const r = new FileReader()
    r.onload = () => {
      setImage(r.result)
      setError('')
    }
    r.readAsDataURL(file)
  }
  const max = rename ? 38 : image ? 12 : 28
  return (
    <div
      className="veil"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section className="dialog" role="dialog" aria-modal="true" aria-label="画布选项">
        <div className="side-title">
          <h2>{rename ? '重命名访谈' : help ? '关于这场访谈' : reset ? '恢复示例画布？' : '添加观点'}</h2>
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
                ['打开访谈记录', 'T'],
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
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    value={value}
                    maxLength={max}
                    placeholder={'最多 ' + max + ' 个字'}
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
                {!rename && (
                  <>
                    <input
                      type="file"
                      hidden
                      ref={input}
                      onChange={handleImage}
                      accept="image/png,image/jpeg,image/webp,image/avif"
                    />
                    {image ? (
                      <div className="uploaded">
                        <img src={image} alt="待添加图片" />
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
                        添加配图
                      </button>
                    )}
                    {(error || value.length > max) && (
                      <p className="error">{error || '图片标题最多 12 个字'}</p>
                    )}
                  </>
                )}
              </>
            )}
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
    </div>
  )
}
