import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  ArrowDown,
  Check,
  ChevronRight,
  Copy,
  Download,
  FileText,
  ListTree,
  Mic,
  NotebookPen,
  PanelRight,
  Square,
  X,
} from 'lucide-react'
import { clockLabel, transcriptText } from './listen'
import { downloadFile } from './sessions'
import './listening.css'

export function TranscriptHeading({ reading, switchView, close }) {
  const [beside, dock] = useState(false)
  const title = reading ? '实时转写' : '现场记录'
  return (
    <div className="side-title transcript-title">
      <h2>
        {reading ? <AudioLines size={19} /> : <FileText size={18} />}
        {title}
      </h2>
      <button
        className="to-notes"
        aria-label={reading ? '现场记录' : '返回实时转写'}
        title={reading ? '校对原文、补充发言和编辑提纲' : '返回实时转写'}
        onClick={(event) => {
          event.currentTarget.closest('.transcript-window')?.focus({ preventScroll: true })
          switchView()
        }}
      >
        {reading ? '现场记录' : '实时转写'}
        <ChevronRight size={14} />
      </button>
      <button
        className="tool transcript-dock"
        title={beside ? '恢复浮窗' : '并排显示，给画布留出空间'}
        aria-label="并排显示"
        aria-pressed={beside}
        onClick={() => dock(!beside)}
      >
        <PanelRight size={16} />
      </button>
      <button
        className="tool"
        aria-label={'关闭' + title}
        aria-keyshortcuts="Escape"
        title="收起浮窗"
        onClick={close}
      >
        <X />
      </button>
    </div>
  )
}

export function MinutesButton({ open, available, primary }) {
  return (
    <button
      className={primary ? 'confirm' : 'live-minutes'}
      aria-label="会议纪要"
      title={available ? '从已定稿的发言或提纲整理会议纪要' : '有发言或提纲后即可整理会议纪要'}
      disabled={!available}
      onClick={open}
    >
      <NotebookPen size={16} />
      会议纪要
    </button>
  )
}

const names = { original: '逐句原文', outline: '要点速览', reviews: '长段复听' }
const engines = {
  openai: 'OpenAI',
  aliyun: 'Fun-ASR',
  whisper: 'Whisper',
  'whisper-speakers': 'Whisper',
  gemini: 'Gemini',
}

// Incoming syllables only change the draft, not the completed rows.
const Utterance = memo(function Utterance({ row, number, speech }) {
  const { speaker, at, to, text, captionCheck, heard } = row
  return (
    <article>
      <div>
        <time>{at ? (to ? at + ' – ' + to : at) : '第 ' + number + ' 段'}</time>
        {speaker && <span>{speaker}</span>}
        {captionCheck && <span>疑似无关字幕 · 待复核</span>}
      </div>
      <p>{text}</p>
      {heard && heard !== text && (
        <details className="live-corrected">
          <summary>{speech === 'aliyun' ? '整句复听 · 查看实时原稿' : '专名修正 · 查看原识别'}</summary>
          <p>{heard}</p>
        </details>
      )}
    </article>
  )
})

function Draft({ state, long, checking, partial }) {
  const importing = state.startsWith('导入') || state === '读取中'
  const label = long
    ? '复听中'
    : checking
      ? '整句复听中'
      : state === '收尾中'
        ? '正在完成最后一句'
        : importing
          ? '识别录音中'
          : partial
            ? '识别中 · 尚未定稿'
            : state === '连接中'
              ? '正在连接'
              : '正在听'
  return (
    <div className="live-draft" role="status">
      <div>
        <i />
        {label}
      </div>
      <p>
        {long
          ? '下一段完成后会出现在这里。'
          : partial ||
            (state === '收尾中'
              ? '正在核对本段发言…'
              : state === '连接中'
                ? '看到「正在收音」后就可以说话。'
                : importing
                  ? '正在处理录音…'
                  : state === '试跑中'
                    ? '正在听写示例录音…'
                    : '请自然讲话…')}
        <b />
      </p>
    </div>
  )
}

function emptyText({ long, summary, demo, manual }) {
  if (long) return ['暂无复听稿', '收音时会在本机重新识别较长的段落。']
  if (summary) return ['暂无要点', '画布整理好的话题和要点会同步到这里。']
  if (demo) return ['等待播放', '播放试讲时，原文会跟着旁白逐句出现。']
  if (manual) return ['暂无发言', '在现场记录中补充发言，就能在这里查看原文。']
  return ['准备好就开讲', '点击下方「开始收音」，这里会连续显示你的发言。']
}

export function LiveText({
  heading,
  minutes,
  session,
  partial,
  clearDrafts,
  state,
  seconds,
  reviewing,
  checking,
  toggle,
  recordDisabled,
  meter,
  say,
  warning,
}) {
  const manual = session.speech === 'local'
  const demo = session.voiceDemo && session.showcase
  const onlyOutline = manual && session.writer === 'local' && !session.records.length
  const [mode, setMode] = useState(onlyOutline ? 'outline' : 'original')
  const [pinned, pin] = useState(true)
  const [copied, copiedText] = useState(false)
  const [first, showFrom] = useState(0)
  const scroller = useRef()
  const anchor = useRef()
  const summary = mode === 'outline'
  const long = mode === 'reviews'
  const topics = useMemo(
    () =>
      session.outline.map(({ label, points }) => ({ label, points, text: [label, ...points].join(' · ') })),
    [session.outline],
  )
  const rows = summary ? topics : long ? session.reviews || [] : session.records
  const from = pinned ? Math.max(0, rows.length - 80) : first
  const drafts = mode === 'original' ? session.interruptedDrafts || [] : []
  const tail = rows.at(-1)?.text
  const recording = state === '正在收音'
  const active = !!state
  const pending = !summary && (long ? active && reviewing : active || (demo && !!partial))
  const engine = demo
    ? '模拟转写'
    : manual
      ? onlyOutline
        ? '手写提纲'
        : '文字输入'
      : engines[session.speech]
  const status =
    state || (demo ? '书展试讲' : manual ? session.title : session.records.length ? '已停止' : '等待收音')
  const [emptyTitle, emptyDescription] = emptyText({ long, summary, demo, manual })
  const name = names[mode]
  function follow() {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }
  useLayoutEffect(() => {
    if (!pinned) return
    const resize = new ResizeObserver(follow)
    resize.observe(scroller.current)
    return () => resize.disconnect()
  }, [pinned])
  useLayoutEffect(() => {
    const el = scroller.current
    if (anchor.current != null) {
      el.scrollTop += el.scrollHeight - anchor.current
      anchor.current = null
    } else if (pinned) follow()
  }, [rows.length, tail, partial, pinned, mode, first, state])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => copiedText(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])
  function toggleTab(next) {
    setMode(next)
    pin(true)
    showFrom(0)
    copiedText(false)
  }
  return (
    <aside className="transcript live-text" aria-label="实时转写面板">
      {heading}
      <div className="live-meta">
        <span className={active ? 'is-listening' : ''}>
          {!manual && <i />}
          {status}
        </span>
        <span>{long ? '本机 Whisper' : engine}</span>
        {!manual && <time>{clockLabel(seconds)}</time>}
      </div>
      {recording && (
        <div className="mic-level" ref={meter} aria-label="麦克风输入电平">
          <span />
        </div>
      )}
      {!onlyOutline && (
        <div className="live-switch" role="group" aria-label="阅读方式">
          {Object.entries(names).map(([key, label]) =>
            key !== 'reviews' || reviewing || session.reviews?.length ? (
              <button key={key} aria-pressed={mode === key} onClick={() => toggleTab(key)}>
                {label}
              </button>
            ) : null,
          )}
        </div>
      )}
      {warning && (
        <div className="listen-warning" role="status">
          {warning}
        </div>
      )}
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
          {long && <p className="live-help">本机按约 20 秒一组重新听写，逐句原文会保留。</p>}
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
          {rows.slice(from).map((row, i) =>
            summary ? (
              <section key={row.label} className="live-topic">
                <h3>{row.label}</h3>
                {row.points.length > 0 && (
                  <ul>
                    {row.points.map((text, j) => (
                      <li key={j}>{text}</li>
                    ))}
                  </ul>
                )}
              </section>
            ) : (
              <Utterance key={mode + (i + from)} row={row} number={i + from + 1} speech={session.speech} />
            ),
          )}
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
          {pending && <Draft long={long} state={state} checking={checking} partial={partial} />}
          {!rows.length && !pending && !drafts.length && (
            <div className="text-empty">
              {summary ? <ListTree size={26} /> : <AudioLines size={26} />}
              <strong>{emptyTitle}</strong>
              <p>{emptyDescription}</p>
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
        <span>
          {rows.length} {summary ? '项' : '段'}
        </span>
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
        {minutes}
        {!manual && (
          <button
            className={'confirm' + (active ? ' danger' : '')}
            disabled={recordDisabled}
            onClick={toggle}
          >
            {active ? <Square size={12} fill="currentColor" /> : <Mic size={15} />}
            {state === '收尾中'
              ? '收尾中'
              : state === '试跑中'
                ? '停止试跑'
                : state.startsWith('导入') || state === '读取中'
                  ? '停止导入'
                  : active
                    ? '停止收音'
                    : '开始收音'}
          </button>
        )}
      </div>
    </aside>
  )
}
