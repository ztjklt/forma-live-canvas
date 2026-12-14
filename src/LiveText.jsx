import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AudioLines, ArrowDown, Check, Copy, Download, FileText, Mic, Square, X } from 'lucide-react'
import { clockLabel, transcriptText } from './listen'
import { downloadFile } from './sessions'
import './listening.css'

export function LiveText({
  guide,
  session,
  partial,
  clearDrafts,
  state,
  seconds,
  reviewing,
  checking,
  close,
  records,
  toggle,
  meter,
  say,
  warning,
}) {
  const [long, view] = useState(false),
    [pinned, pin] = useState(true),
    [copied, copiedText] = useState(false),
    [first, showFrom] = useState(0)
  const scroller = useRef(),
    anchor = useRef()
  const rows = long ? session.reviews || [] : session.records
  const from = pinned ? Math.max(0, rows.length - 80) : first
  const drafts = long ? [] : session.interruptedDrafts || []
  const tail = rows.at(-1)?.text
  const recording = state === '正在收音',
    streaming = recording || state === '试跑中',
    importing = state.startsWith('导入') || state === '读取中'
  const finalizing = state === '收尾中'
  const active = !!state
  const engine = {
    openai: 'OpenAI',
    aliyun: 'Fun-ASR',
    whisper: 'Whisper',
    'whisper-speakers': 'Whisper',
    gemini: 'Gemini',
  }[session.speech]
  const pending = active && (long ? reviewing : true)
  const follow = () => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(() => {
    const el = scroller.current
    if (anchor.current != null) {
      el.scrollTop += el.scrollHeight - anchor.current
      anchor.current = null
    } else if (pinned) follow()
  }, [rows.length, tail, partial, pinned, long, first, state])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => copiedText(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])
  function toggleTab(showLong) {
    view(showLong)
    pin(true)
    showFrom(0)
    copiedText(false)
  }
  const name = long ? '长段复听' : '逐句原文'
  return (
    <aside className="transcript live-text" aria-label="实时转写面板">
      <div className="side-title">
        <h2>
          <AudioLines size={19} />
          实时转写
        </h2>
        <button className="to-notes" onClick={records}>
          <FileText size={15} />
          现场记录
        </button>
        <button className="tool" aria-label="关闭实时转写" onClick={close}>
          <X />
        </button>
      </div>
      {guide}
      <div className="live-meta">
        <span className={active ? 'is-listening' : ''}>
          <i />
          {state || (rows.length || session.records.length ? '已停止' : '等待收音')}
        </span>
        <span>{long ? '本机 Whisper' : engine}</span>
        <time>{clockLabel(seconds)}</time>
      </div>
      {recording && (
        <div className="mic-level" ref={meter} aria-label="麦克风输入电平">
          <span />
        </div>
      )}
      <div className="live-switch">
        <button aria-pressed={!long} onClick={() => toggleTab(false)}>
          逐句原文
        </button>
        {(reviewing || !!session.reviews?.length) && (
          <button aria-pressed={long} onClick={() => toggleTab(true)}>
            长段复听
          </button>
        )}
      </div>
      <p className="live-help">
        {long
          ? '本机按约 20 秒一组重新听写，不覆盖原文。'
          : session.speech === 'gemini'
            ? '停顿后分段转写，画布只展示整理后的要点。'
            : session.writer === 'excerpt'
              ? '蓝字是临时识别，画布按你的选择显示定稿摘录。'
              : '蓝字会随语音修正，定稿后再提炼画布要点。'}
      </p>
      {warning && <div className="listen-warning">{warning}</div>}
      <div className="live-viewport">
        <div
          ref={scroller}
          className="live-scroll"
          onScroll={(e) => {
            const el = e.currentTarget
            const next = el.scrollHeight - el.scrollTop - el.clientHeight < 46
            if (next !== pinned) {
              if (!next) showFrom(from)
              pin(next)
            }
          }}
        >
          {from > 0 && (
            <button
              className="earlier-records"
              onClick={() => {
                pin(false)
                anchor.current = scroller.current.scrollHeight
                showFrom(Math.max(0, from - 80))
              }}
            >
              查看之前的发言
            </button>
          )}
          {rows.slice(from).map((r, i) => (
            <article key={i + from}>
              <div>
                <time>
                  {r.at}
                  {r.to ? ' – ' + r.to : ''}
                </time>
                {r.captionCheck && <span>疑似无关字幕 · 待复核</span>}
                {r.speaker && <span>{r.speaker}</span>}
              </div>
              <p>{r.text}</p>
              {r.heard && r.heard !== r.text && (
                <details className="live-corrected">
                  <summary>
                    {session.speech === 'aliyun' ? '整句复听 · 查看实时原稿' : '专名修正 · 查看原识别'}
                  </summary>
                  <p>{r.heard}</p>
                </details>
              )}
            </article>
          ))}
          {!!drafts.length && (
            <details className="interrupted-drafts">
              <summary>中断时的临时稿 · {drafts.length} 段 · 仅本机可见</summary>
              {drafts.map((draft, i) => (
                <p key={i}>
                  <time>{draft.at}</time>　{draft.text}
                </p>
              ))}
              <button
                onClick={() =>
                  downloadFile(
                    session.title + ' · 未定稿.txt',
                    new Blob([transcriptText(drafts)], { type: 'text/plain;charset=utf-8' }),
                  )
                }
              >
                另存临时稿
              </button>
              <button onClick={clearDrafts}>清除临时稿</button>
            </details>
          )}
          {pending && (
            <div className="live-draft" role="status">
              <div>
                <i />
                {long
                  ? '复听中'
                  : checking
                    ? '整句复听中'
                    : finalizing
                      ? '正在完成最后一句'
                      : importing
                        ? '识别录音中'
                        : streaming
                          ? partial
                            ? '识别中 · 尚未定稿'
                            : '正在听'
                          : '正在连接'}
              </div>
              <p>
                {long
                  ? '下一段完成后会出现在这里。'
                  : partial ||
                    (finalizing
                      ? '正在核对本段发言…'
                      : state === '连接中'
                        ? '看到「正在收音」后就可以说话。'
                        : recording
                          ? '请自然讲话…'
                          : importing
                            ? '正在处理录音…'
                            : '正在听写示例录音…')}
                <b />
              </p>
            </div>
          )}
          {!rows.length && !pending && !drafts.length && (
            <div className="text-empty">
              <AudioLines size={26} />
              <strong>{long ? '暂无复听稿' : '准备好就开讲'}</strong>
              <p>
                {long
                  ? '收音时会在本机重新识别较长的段落。'
                  : '点击下方「开始收音」，这里会连续显示你的发言。'}
              </p>
            </div>
          )}
        </div>
        {!pinned && (
          <button
            className="live-follow"
            onClick={() => {
              pin(true)
              follow()
            }}
          >
            <ArrowDown size={14} />
            回到最新
          </button>
        )}
      </div>
      <div className="live-footer">
        <span>{rows.length} 段</span>
        <button
          disabled={!rows.length}
          aria-label={'复制' + name}
          title={'复制' + name}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(transcriptText(rows))
              copiedText(true)
            } catch {
              say('复制失败，请导出文字')
            }
          }}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <button
          disabled={!rows.length}
          aria-label={'导出' + name}
          title={'导出' + name + ' TXT'}
          onClick={() =>
            downloadFile(
              session.title + ' · ' + name + '.txt',
              new Blob([transcriptText(rows)], { type: 'text/plain;charset=utf-8' }),
            )
          }
        >
          <Download size={16} />
        </button>
        <button className={'confirm' + (active ? ' danger' : '')} disabled={finalizing} onClick={toggle}>
          {active ? <Square size={12} fill="currentColor" /> : <Mic size={15} />}
          {finalizing
            ? '收尾中'
            : state === '试跑中'
              ? '停止试跑'
              : importing
                ? '停止导入'
                : active
                  ? '停止收音'
                  : '开始收音'}
        </button>
      </div>
    </aside>
  )
}
