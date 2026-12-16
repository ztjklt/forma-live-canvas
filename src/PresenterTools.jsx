import React, { useEffect, useLayoutEffect, useRef } from 'react'
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Ellipsis,
  Maximize,
  Mic,
  Minimize,
  Pause,
  Play,
  Scan,
  SlidersHorizontal,
  Square,
  Undo2,
} from 'lucide-react'
import { CanvasTourButton, CanvasTools } from './InfiniteStage'
import { StageTopics } from './Controls'

// The window lives beside the viewport. Moving it must never re-fit the
// camera, change the audience framing or dispatch gestures to the map.
export function TranscriptWindow({ children }) {
  const windowRef = useRef(null)
  const drag = useRef(null)
  useLayoutEffect(() => {
    const panel = windowRef.current
    const opener = document.activeElement
    const bounds = panel.parentElement
    function constrain() {
      if (!panel.style.left) return
      place(panel, panel.offsetLeft, panel.offsetTop)
    }
    const observer = new ResizeObserver(constrain)
    observer.observe(bounds)
    observer.observe(panel)
    if (!panel.contains(opener)) panel.focus({ preventScroll: true })
    return () => {
      observer.disconnect()
      if (panel.contains(document.activeElement) && opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  function place(panel, x, y) {
    const parent = panel.parentElement
    const margin = 8
    panel.style.left = Math.max(margin, Math.min(x, parent.clientWidth - panel.offsetWidth - margin)) + 'px'
    panel.style.top = Math.max(margin, Math.min(y, parent.clientHeight - panel.offsetHeight - margin)) + 'px'
  }
  function start(e) {
    if (e.button !== 0 || !e.isPrimary || !e.target.closest('.side-title') || e.target.closest('button'))
      return
    const el = windowRef.current
    el.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, dx: e.clientX - el.offsetLeft, dy: e.clientY - el.offsetTop }
  }
  return (
    <div
      id="transcript-window"
      className="transcript-window"
      tabIndex={-1}
      ref={windowRef}
      role="region"
      aria-label="转写与记录浮窗"
      onPointerDown={start}
      onPointerMove={(e) => {
        const d = drag.current
        if (d?.id === e.pointerId) place(windowRef.current, e.clientX - d.dx, e.clientY - d.dy)
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onDoubleClick={(e) => {
        if (e.target.closest('.side-title') && !e.target.closest('button')) {
          windowRef.current.style.left = ''
          windowRef.current.style.top = ''
        }
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        const panel = windowRef.current
        place(panel, e.key === 'ArrowLeft' ? 12 : panel.parentElement.clientWidth, panel.offsetTop)
      }}
    >
      {children}
    </div>
  )
}

function Tool({ icon: Icon, name, hint, ...props }) {
  return (
    <button type="button" className="tool" aria-label={name} title={hint || name} {...props}>
      <Icon size={17} />
    </button>
  )
}

export function StageControls({
  tools,
  tour,
  play,
  playing,
  voice,
  step,
  topics,
  recording,
  toggleMic,
  micDisabled,
  quote,
  back,
  push,
  transcript,
  toggleTranscript,
  settings,
  exit,
  more,
  toggleMore,
  expanded,
  expand,
  collapse,
}) {
  const controls = useRef(null)
  const show = expanded || more || transcript
  useEffect(() => {
    if (!show || more || transcript) return
    const bar = controls.current
    let timer
    function reset() {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const hovering = matchMedia('(hover: hover)').matches && bar.matches(':hover')
        if (!hovering && !bar.querySelector(':focus-visible')) collapse()
      }, 3800)
    }
    reset()
    bar.addEventListener('pointerleave', reset)
    bar.addEventListener('focusout', reset)
    return () => {
      clearTimeout(timer)
      bar.removeEventListener('pointerleave', reset)
      bar.removeEventListener('focusout', reset)
    }
  }, [show, more, transcript, collapse])
  return (
    <div
      ref={controls}
      className="stage-controls dock menu-wrap"
      role="group"
      aria-label="演示控件"
      data-open={show}
    >
      {recording && (
        <Tool
          icon={Square}
          className="tool stage-stop"
          name={
            recording.startsWith('导入') || recording === '读取中'
              ? '停止导入'
              : recording === '试跑中'
                ? '停止试跑'
                : '停止收音'
          }
          disabled={micDisabled}
          onClick={toggleMic}
        />
      )}
      {!show ? (
        <Tool icon={Ellipsis} name="展开演示控件" aria-expanded={false} onClick={expand} />
      ) : (
        <>
          {quote ? (
            <Tool name="返回导图" icon={Undo2} onClick={back} />
          ) : (
            <>
              {play && (
                <Tool
                  icon={playing ? Pause : Play}
                  name={playing ? '暂停' : '播放'}
                  aria-keyshortcuts="Space"
                  hint={(playing ? '暂停' : '播放') + ' · 空格'}
                  onClick={play}
                />
              )}
              <CanvasTourButton tour={tour} compact />
              {step && <Tool icon={ChevronLeft} name="上一话题" onClick={() => step(-1)} />}
              {topics && <StageTopics {...topics} />}
              {step && <Tool icon={ChevronRight} name="下一话题" onClick={() => step(1)} />}
              {tools && (tour || voice) && (
                <Tool
                  icon={Scan}
                  name="回到全景"
                  hint="查看全图 · 0"
                  onClick={() => tools.apiRef.current?.fit()}
                />
              )}
            </>
          )}
          <Tool
            icon={AudioLines}
            name="实时转写"
            hint="实时转写 · T"
            aria-expanded={transcript}
            aria-keyshortcuts="T"
            onClick={toggleTranscript}
          />
          <Tool icon={Ellipsis} name="更多演示工具" aria-expanded={more} onClick={toggleMore} />
          <Tool
            icon={Minimize}
            name="退出演示"
            hint="退出全屏演示 · F"
            aria-keyshortcuts="F"
            onClick={exit}
          />
          {!transcript && <Tool icon={ChevronsRight} name="收起演示控件" onClick={collapse} />}
          {more && (
            <div className="stage-flyout dock" role="group" aria-label="演示工具">
              {!quote && tools && <CanvasTools {...tools} />}
              {push && (
                <button onClick={push}>
                  <Maximize size={16} />
                  单次上屏
                </button>
              )}
              {toggleMic && !recording && (
                <button disabled={micDisabled} onClick={toggleMic}>
                  <Mic size={16} />
                  开始收音
                </button>
              )}
              <button onClick={settings}>
                <SlidersHorizontal size={16} />
                模型设置
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
