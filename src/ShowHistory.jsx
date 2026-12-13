import React, { useState, useEffect, useRef, useMemo, useLayoutEffect } from 'react'
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  X,
  Download,
  History,
  FileText,
  Check,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Projector,
} from 'lucide-react'
import { StageCard } from './StageCard.jsx'
import { cardName, kindName, publishScene } from './composition.js'
import { sourceVersion } from './playbook.js'
import { clock, seek, timelineFor, screenTimes, fadeOpacity, restoreCut, savedCut } from './reel.js'
import { downloadFile } from './sessions.js'
import { renderFilm } from './film.jsx'
import './showHistory.css'

const Still = React.memo(StageCard)
const when = (ms) => new Date(ms).toLocaleTimeString('zh-CN', { hour12: false })
function caption(scene) {
  return scene.label || scene.text || scene.question || kindName[scene.kind]
}
// Read the corrected text in this dialog only. It must never become
// part of the frozen archive, projected frame or downloaded record.
function SourceReview({ shot, records, outline }) {
  const linked = !!shot.ids?.length
  const sources = linked
    ? shot.ids.map((id) => records?.[id]?.text || '此段原文已移除')
    : (outline || []).map((row) => row.points?.join('　')).filter(Boolean)
  return (
    <details className="reel-review">
      <summary>{linked ? '查看当前原文' : '查看当前提纲'} · 仅自己可见</summary>
      <div>{sources.length ? sources.map((text, i) => <p key={i}>{text}</p>) : '当前无可对照的内容'}</div>
    </details>
  )
}
export function ShowHistory({
  initialHideNames = false,
  edit,
  saveEdit,
  saveState,
  project,
  blackout,
  toggleBlackout,
  history = [],
  records,
  outline,
  title,
  close,
  select,
}) {
  const [restored] = useState(() => restoreCut(history, edit, initialHideNames))
  const [order, setOrder] = useState(restored.order)
  const [selection, locate] = useState(restored.selection)
  const [run, start] = useState(null)
  const playing = !!run
  const [seconds, duration] = useState(restored.seconds)
  const [overrides, setOverrides] = useState(restored.overrides)
  const [mask, hide] = useState(restored.hideNames)
  const hideNames = initialHideNames || mask
  const [confirmation, confirmCast] = useState(false)
  const casting = !!run?.casting
  const castFrame = useRef(null)
  const [progress, mark] = useState(null)
  const [message, notify] = useState('')
  const [verified, verify] = useState(() => new Map())
  const [omit, exclude] = useState(restored.omit)
  const dialog = useRef(),
    abort = useRef(),
    list = useRef()
  const busy = progress !== null
  const reel = useMemo(() => timelineFor(order, omit, seconds, overrides), [order, omit, seconds, overrides])
  const scenes = useMemo(
    () => history.map(({ scene }) => publishScene(scene, scene.theme, !hideNames)),
    [history, hideNames],
  )
  const [fade] = useState(
    () =>
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      !document.querySelector('.app.motion-off'),
  )
  const { id: index, offset } = busy ? seek(reel, progress * reel.total) : selection
  const { frames, total } = reel
  const chosen = frames.map((f) => f.id)
  const cursor = order.indexOf(index)
  const shot = history[index]
  const active = frames.find((f) => f.id === index)
  const previous = frames.findLast((f) => f.position < cursor)
  const next = frames.find((f) => f.position > cursor)
  const time = active ? active.start + offset : (next?.start ?? total)
  const mix = fade && previous && (busy || (playing && active?.start > run.from)) ? fadeOpacity(offset) : 1
  const stale = useMemo(() => {
    const changed = new Map()
    history.forEach((s, k) => {
      if (s.version == null) return
      const current = sourceVersion(s.ids, records, outline)
      if (current !== s.version && verified.get(k) !== current) changed.set(k, current)
    })
    return changed
  }, [history, records, outline, verified])
  const pending = chosen.filter((k) => stale.has(k))
  const requiresCheck = !!pending.length
  const flagged = stale.has(index)
  const checkpoint = useRef(null)
  function save() {
    if (!history.length || !saveEdit) return
    const draft = savedCut(history, { order, omit, overrides, seconds, selection, hideNames })
    const key = JSON.stringify(draft)
    if (checkpoint.current !== key) {
      checkpoint.current = key
      saveEdit(draft)
    }
  }
  useEffect(() => {
    if (!checkpoint.current) {
      checkpoint.current = JSON.stringify(
        savedCut(history, { order, omit, overrides, seconds, selection, hideNames }),
      )
      return
    }
    save()
  }, [order, omit, overrides, seconds, hideNames, selection.id, playing ? null : selection.offset])
  function dismiss() {
    save()
    close()
  }
  function switchBlackout() {
    start(null)
    confirmCast(false)
    toggleBlackout()
  }
  function jump(id) {
    if (id == null || busy) return
    start(null)
    locate({ id, offset: 0 })
  }
  function move(d) {
    const result = [...order]
    result.splice(cursor, 1)
    result.splice(cursor + d, 0, index)
    setOrder(result)
    jump(index)
  }
  function toggle(send = false) {
    if (busy || !total) return
    if (run) {
      locate(seek(reel, performance.now() - run.at + run.from))
      start(null)
      return
    }
    const from = time >= total ? 0 : time
    locate(seek(reel, from))
    start({ from, at: performance.now(), casting: send === true })
  }
  // A cast can only begin after explicit approval. Moving the playhead,
  // editing or leaving the dialog keeps the previous approved frame frozen.
  useLayoutEffect(() => {
    if (!casting) {
      castFrame.current = null
      return
    }
    if (blackout || !project || requiresCheck || !active || busy || document.hidden) {
      start(null)
      return
    }
    if (castFrame.current !== index) {
      castFrame.current = index
      project(scenes[index])
    }
  }, [casting, blackout, project, requiresCheck, active, busy, index, scenes])
  useEffect(() => {
    if (!project || blackout || requiresCheck) confirmCast(false)
  }, [project, blackout, requiresCheck])
  useEffect(() => {
    if (!run) return
    let timer
    function tick() {
      const t = performance.now() - run.at + run.from
      const frame = seek(reel, t)
      locate(frame)
      if (t >= total || document.hidden) start(null)
      else {
        timer = setTimeout(
          tick,
          Math.min(frame.offset < 300 ? 20 : 80, frames.find((f) => f.id === frame.id).end - t),
        )
      }
    }
    const suspend = () => {
      if (document.hidden) {
        clearTimeout(timer)
        tick()
      }
    }
    tick()
    document.addEventListener('visibilitychange', suspend)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', suspend)
    }
  }, [run, reel, total, frames])
  useLayoutEffect(() => {
    const el = dialog.current
    el.showModal()
    el.focus()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    // Export swaps the action buttons. Keep shortcuts inside the replay
    // dialog when the previously focused control is removed or disabled.
    const el = dialog.current
    if (!el.contains(document.activeElement) || document.activeElement.disabled || busy)
      el.focus({ preventScroll: true })
  }, [busy, index, omit, confirmation, casting, blackout])
  function shortcuts(e) {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (busy) abort.current?.abort()
      else if (confirmation) confirmCast(false)
      else dismiss()
      return
    }
    if (
      !busy &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      !e.repeat &&
      !e.isComposing &&
      e.key.toLowerCase() === 'b' &&
      toggleBlackout &&
      (project || blackout) &&
      !e.target.closest('select')
    ) {
      e.preventDefault()
      switchBlackout()
      return
    }
    if (
      confirmation ||
      busy ||
      !total ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.isComposing ||
      e.target.closest('select')
    )
      return
    const id = {
      ArrowRight: next?.id,
      PageDown: next?.id,
      ArrowLeft: previous?.id,
      PageUp: previous?.id,
      Home: frames[0].id,
      End: frames.at(-1).id,
    }
    if (Object.hasOwn(id, e.key)) {
      e.preventDefault()
      if (!e.repeat) jump(id[e.key])
    } else if (e.key.toLowerCase() === 'k' || (e.key === ' ' && !e.target.closest('button'))) {
      e.preventDefault()
      if (!e.repeat) toggle()
    }
  }
  useEffect(() => {
    notify('')
  }, [reel, hideNames])
  useEffect(() => {
    if (requiresCheck) {
      abort.current?.abort()
    }
  }, [requiresCheck])
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    const box = list.current
    if (!box) return
    const follow = () => box.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
    const observer = new ResizeObserver(follow)
    observer.observe(box)
    return () => observer.disconnect()
  }, [cursor, index])
  async function exportFilm() {
    if (!chosen.length || busy || requiresCheck || abort.current) return
    start(null)
    notify('')
    mark(0)
    const ctl = new AbortController()
    abort.current = ctl
    try {
      const { blob, ext } = await renderFilm(
        chosen.map((i) => scenes[i]),
        {
          seconds,
          durations: frames.map((f) => f.duration / 1000),
          fade,
          signal: ctl.signal,
          progress: mark,
        },
      )
      if (!ctl.signal.aborted) {
        downloadFile((hideNames ? '织语' : title) + ' · 画面回放.' + ext, blob)
        notify('导出完成 · ' + ext.toUpperCase())
      }
    } catch (e) {
      if (!ctl.signal.aborted) notify(e.message || '导出失败，请重试')
    } finally {
      if (ctl.signal.aborted) notify('已取消导出')
      mark(null)
      abort.current = null
    }
  }
  function download() {
    const output = frames.map(({ id, duration }) => ({
      ...(!hideNames && { at: new Date(history[id].at).toISOString() }),
      seconds: duration / 1000,
      scene: scenes[id],
    }))
    downloadFile(
      '织语 · 演示记录.json',
      new Blob([JSON.stringify({ seconds, scenes: output }, null, 2)], { type: 'application/json' }),
    )
  }
  // Scrubbing changes the playhead frequently. Render list rows only when their data changes.
  const rows = useMemo(
    () =>
      order.map((k, i) => {
        const step = history[k],
          changed = stale.has(k)
        return (
          <div key={k} aria-current={index === k} data-out={omit.has(k)}>
            <button
              role="checkbox"
              aria-label={'回放第 ' + (i + 1) + ' 屏'}
              disabled={busy}
              aria-checked={!omit.has(k)}
              onClick={() => {
                start(null)
                const next = new Set(omit)
                if (next.has(k)) next.delete(k)
                else next.add(k)
                exclude(next)
              }}
            >
              {!omit.has(k) && <Check size={13} />}
            </button>
            <button disabled={busy} onClick={() => jump(k)}>
              <small>
                {when(step.at)}　{changed ? '原文已修改' : cardName(step.scene)}
              </small>
              <span>{caption(scenes[k])}</span>
            </button>
            <select
              aria-label={'第 ' + (i + 1) + ' 屏时长'}
              title="仅调整这一屏的展示时间"
              data-custom={overrides.has(k)}
              value={overrides.get(k) ?? ''}
              disabled={busy || omit.has(k)}
              onChange={(e) => {
                const updated = new Map(overrides)
                if (e.target.value) updated.set(k, Number(e.target.value))
                else updated.delete(k)
                jump(k)
                setOverrides(updated)
              }}
            >
              <option value="">默认 {seconds} 秒</option>
              {screenTimes.map((n) => (
                <option key={n} value={n}>
                  {n} 秒
                </option>
              ))}
            </select>
          </div>
        )
      }),
    [order, history, scenes, stale, index, omit, seconds, overrides, busy],
  )
  const disabled = !chosen.length || busy || requiresCheck
  return (
    <dialog
      className="reel"
      aria-label="演示回放"
      ref={dialog}
      onKeyDown={shortcuts}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (busy) abort.current?.abort()
        else if (confirmation) confirmCast(false)
        else dismiss()
      }}
    >
      <header>
        <strong>
          <History size={19} />
          演示回放
        </strong>
        <span className="reel-state" data-live={casting}>
          {blackout ? '投影已黑屏' : casting ? '投影播放中 · B 黑屏' : '本机预览'}
          {saveState && ' · ' + saveState}
        </span>
        {shot && (
          <button
            className="reel-names"
            aria-label="隐藏署名"
            aria-pressed={hideNames}
            disabled={busy || initialHideNames || confirmation}
            title={initialHideNames ? '已沿用工作台隐藏署名设置' : '隐藏回放与导出中的讲者署名，正文不变'}
            onClick={() => {
              start(null)
              hide(!hideNames)
            }}
          >
            {hideNames ? <EyeOff /> : <Eye />}
            {hideNames ? '已隐藏署名' : '隐藏署名'}
          </button>
        )}
        <button onClick={dismiss} aria-label="关闭回放">
          <X size={18} />
        </button>
      </header>
      {!shot ? (
        <p className="reel-empty">在工作台确认切换第一张画面后，就可以在这里回放并导出。</p>
      ) : (
        <>
          <div className="reel-room" inert={confirmation}>
            <div>
              <div className="reel-stage motion-off">
                {mix < 1 && (
                  <div aria-hidden="true">
                    <Still scene={scenes[previous.id]} />
                  </div>
                )}
                <div style={{ opacity: mix }}>
                  <Still scene={scenes[index]} />
                </div>
              </div>
              <div className="reel-seek">
                <input
                  type="range"
                  aria-label="回放进度"
                  min={0}
                  max={total || 1}
                  step={1}
                  value={time}
                  aria-valuetext={clock(time) + ' / ' + clock(total)}
                  disabled={!total || busy}
                  style={{ '--played': (total ? (100 * time) / total : 0) + '%' }}
                  onChange={(e) => {
                    start(null)
                    locate(seek(reel, Number(e.target.value)))
                  }}
                />
                <time>
                  {clock(time)} / {clock(total)}
                </time>
              </div>
              <div className="reel-transport">
                <button
                  aria-label="上一帧"
                  title="上一屏 · ←"
                  disabled={!previous || busy}
                  onClick={() => jump(previous.id)}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label={playing ? '暂停回放' : '播放回放'}
                  className="reel-play"
                  title="播放或暂停 · K"
                  aria-keyshortcuts="K"
                  disabled={!chosen.length || busy}
                  onClick={toggle}
                >
                  {playing ? <Pause /> : <Play />}
                </button>
                <button
                  aria-label="下一帧"
                  title="下一屏 · →"
                  disabled={!next || busy}
                  onClick={() => jump(next.id)}
                >
                  <ChevronRight />
                </button>
                <b>{active ? frames.indexOf(active) + 1 + ' / ' + frames.length : '已跳过'}</b>
                <select
                  aria-label="每屏时长"
                  disabled={busy}
                  value={seconds}
                  onChange={(e) => {
                    jump(index)
                    duration(Number(e.target.value))
                  }}
                >
                  {screenTimes.map((n) => (
                    <option value={n} key={n}>
                      默认 {n} 秒
                    </option>
                  ))}
                </select>
                <button
                  className="reel-load"
                  disabled={busy || flagged}
                  onClick={() => {
                    save()
                    select({ ...shot, scene: scenes[index] })
                  }}
                >
                  选入预览
                </button>
              </div>
              {flagged && (
                <div className="reel-warning">
                  原文已更改，这里保留当时的画面。
                  <button onClick={() => verify(new Map(verified).set(index, stale.get(index)))}>
                    核对并保留
                  </button>
                  <SourceReview key={index} shot={shot} records={records} outline={outline} />
                </div>
              )}
            </div>
            <aside>
              <div className="reel-tools">
                <b>回放顺序　{chosen.length} 屏</b>
                <button aria-label="画面前移" disabled={!cursor || busy} onClick={() => move(-1)}>
                  <ArrowUp />
                </button>
                <button
                  aria-label="画面后移"
                  disabled={cursor === order.length - 1 || busy}
                  onClick={() => move(1)}
                >
                  <ArrowDown />
                </button>
              </div>
              <div className="reel-list" ref={list}>
                {rows}
              </div>
            </aside>
          </div>
          {confirmation && project && !blackout && !disabled ? (
            <footer className="reel-confirm">
              <span role="alert">
                从第 {frames.indexOf(active) + 1} 屏送至观众窗，按序播放到结尾。
                {hideNames ? '已隐藏署名，正文不变。' : '保留画面署名。'}
              </span>
              <button autoFocus onClick={() => confirmCast(false)}>
                取消
              </button>
              <button
                className="reel-cast"
                onClick={() => {
                  confirmCast(false)
                  toggle(true)
                }}
              >
                确认投影播放
              </button>
            </footer>
          ) : (
            <footer>
              <span role="status">
                {busy ? (
                  '导出中 ' + Math.floor(progress * 100) + '% · 请保持窗口可见'
                ) : requiresCheck ? (
                  <button className="reel-check" onClick={() => jump(pending[0])}>
                    核对已修改的画面 · {pending.length} 屏
                  </button>
                ) : casting ? (
                  '暂停后投影保留当前屏'
                ) : (
                  message || chosen.length + ' 屏 · ' + total / 1000 + ' 秒 · 无声视频'
                )}
              </span>
              {busy ? (
                <button onClick={() => abort.current?.abort()}>取消导出</button>
              ) : (
                <>
                  {blackout && toggleBlackout ? (
                    <button onClick={switchBlackout}>恢复投影</button>
                  ) : (
                    project && (
                      <button
                        className="reel-cast"
                        aria-pressed={casting}
                        disabled={disabled}
                        onClick={() => {
                          if (casting) toggle()
                          else {
                            start(null)
                            // Preview the actual opening screen, even if an omitted
                            // frame or the very end of the reel was selected.
                            locate(seek(reel, time >= total ? 0 : time))
                            confirmCast(true)
                          }
                        }}
                      >
                        <Projector />
                        {casting ? '暂停投影' : '投影播放'}
                      </button>
                    )
                  )}
                  {casting ? (
                    toggleBlackout && (
                      <button className="reel-dark" aria-keyshortcuts="B" onClick={switchBlackout}>
                        <EyeOff />
                        临时黑屏
                      </button>
                    )
                  ) : (
                    <>
                      <button onClick={download} disabled={disabled}>
                        <FileText size={15} />
                        导出记录
                      </button>
                      <button className="reel-video" disabled={disabled} onClick={exportFilm}>
                        <Download size={16} />
                        导出视频
                      </button>
                    </>
                  )}
                </>
              )}
            </footer>
          )}
        </>
      )}
    </dialog>
  )
}
